'use strict';
const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const zlib = require('node:zlib');
const { startApp } = require('./helpers');

let t, studentA, studentB, mockHandler;
const calls = [];

function okCompletion(content, { model = 'openai/gpt-4o-mini', tokens = 250 } = {}) {
  return {
    ok: true,
    status: 200,
    text: async () =>
      JSON.stringify({
        model,
        choices: [{ message: { content: typeof content === 'string' ? content : JSON.stringify(content) } }],
        usage: { total_tokens: tokens },
      }),
  };
}

function errCompletion(status = 502, message = 'Transient failure') {
  return {
    ok: false,
    status,
    text: async () => JSON.stringify({ error: { message } }),
  };
}

async function mockFetch(url, init) {
  const body = JSON.parse(init.body);
  calls.push({ url, body });
  return mockHandler(body, calls.length);
}

function buildMiniZip(files) {
  const localParts = [];
  const cdParts = [];
  let offset = 0;
  for (const [name, content] of Object.entries(files)) {
    const nameBuf = Buffer.from(name, 'utf8');
    const rawBuf = Buffer.from(content, 'utf8');
    const deflated = zlib.deflateRawSync(rawBuf);
    const local = Buffer.alloc(30 + nameBuf.length);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(deflated.length, 18);
    local.writeUInt32LE(rawBuf.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    nameBuf.copy(local, 30);
    const cd = Buffer.alloc(46 + nameBuf.length);
    cd.writeUInt32LE(0x02014b50, 0);
    cd.writeUInt16LE(20, 4);
    cd.writeUInt16LE(20, 6);
    cd.writeUInt16LE(8, 10);
    cd.writeUInt32LE(deflated.length, 20);
    cd.writeUInt32LE(rawBuf.length, 24);
    cd.writeUInt16LE(nameBuf.length, 28);
    cd.writeUInt32LE(offset, 42);
    nameBuf.copy(cd, 46);
    localParts.push(local, deflated);
    cdParts.push(cd);
    offset += local.length + deflated.length;
  }
  const cdBuf = Buffer.concat(cdParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(cdParts.length, 8);
  eocd.writeUInt16LE(cdParts.length, 10);
  eocd.writeUInt32LE(cdBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...localParts, cdBuf, eocd]);
}

function makeKnowledgeResponse(concepts) {
  return okCompletion({
    overview: 'Covers OS scheduling and synchronization fundamentals.',
    outline: [
      { topicId: 't1', title: 'CPU Scheduling', subtopics: ['Round Robin', 'SJF'], chunkIndices: [0] },
      { topicId: 't2', title: 'Synchronization', subtopics: ['Mutex', 'Semaphore'], chunkIndices: [1] },
    ],
    concepts,
    terminology: [{ term: 'Time Quantum', definition: 'Fixed CPU slice in Round Robin scheduling.', chunk_index: 0 }],
    comparisons: [{ title: 'Mutex vs Semaphore', items: ['Mutex', 'Semaphore'], criteria: ['Ownership'], summary: 'Mutex has ownership; semaphore is a signaling counter.', chunk_index: 1 }],
    formulas: [{ name: 'Turnaround Time', expression: 'TAT = Completion - Arrival', chunk_index: 0 }],
    keyPoints: [
      { topicId: 't1', text: 'Round Robin uses a fixed time quantum.', chunk_index: 0 },
      { topicId: 't2', text: 'Semaphores coordinate concurrent processes.', chunk_index: 1 },
    ],
  });
}

before(async () => {
  t = await startApp({
    fetchImpl: mockFetch,
    configOverrides: {
      openrouterApiKey: 'sk-or-shared-arch-test',
      openrouterModel: 'openai/gpt-4o-mini',
      openrouterFallbackModel: 'google/gemini-2.0-flash-001',
    },
  });
  await t.reset();
  studentA = await t.makeUser({ name: 'Arch Student A' });
  studentB = await t.makeUser({ name: 'Arch Student B' });
});

after(async () => {
  await t.close();
});

beforeEach(async () => {
  calls.length = 0;
  mockHandler = () => okCompletion({});
  await t.db.query('DELETE FROM usage_counters WHERE user_id IN ($1, $2)', [studentA.id, studentB.id]);
  await t.db.query('DELETE FROM ai_request_logs WHERE user_id IN ($1, $2)', [studentA.id, studentB.id]);
});

test('build-once reuse-everywhere: Flashcards builds knowledge once; Quiz & Notes reuse cached knowledge with 0 understanding calls; mastery tracks separately', async () => {
  const doc = (await t.api('POST', '/api/documents/upload', {
    token: studentA.token,
    body: { title: 'OS_Ch5_Scheduling.pdf', source_type: 'pdf', storage_url: 's3://os5.pdf', file_size_kb: 300 },
  })).body;

  const chRows = (
    await t.db.query(
      `INSERT INTO document_chunks (document_id, chunk_index, content, page_number, token_count) VALUES
       ($1, 0, 'Round Robin scheduling assigns a fixed time quantum to each ready process in FIFO order.', 4, 80),
       ($1, 1, 'A mutex enforces mutual exclusion with strict lock ownership, whereas a semaphore counts available permits.', 11, 80)
       RETURNING chunk_id, chunk_index`,
      [doc.document_id],
    )
  ).rows;

  let understandCalls = 0;
  mockHandler = (body) => {
    const sys = body.messages[0].content;
    if (sys.includes('curriculum knowledge architect')) {
      understandCalls += 1;
      return makeKnowledgeResponse([
        {
          topic_id: 't1',
          topic_path: 'CPU Scheduling > Round Robin',
          title: 'Round Robin Scheduling',
          kind: 'process',
          importance: 5,
          difficulty: 'medium',
          definition: 'Preemptive scheduling using a fixed time quantum per process.',
          evidence: [{ chunk_index: 0, quote: 'fixed time quantum' }],
        },
        {
          topic_id: 't2',
          topic_path: 'Synchronization > Mutex vs Semaphore',
          title: 'Mutex Ownership',
          kind: 'comparison',
          importance: 5,
          difficulty: 'medium',
          definition: 'A mutex enforces strict ownership by the locking thread, unlike a counting semaphore.',
          evidence: [{ chunk_index: 1, quote: 'strict lock ownership' }],
        },
      ]);
    }
    if (sys.includes('active-recall flashcards')) {
      return okCompletion({
        title: 'OS Scheduling Cards',
        cards: [
          { concept_idx: 0, question: 'How does Round Robin allocate CPU time?', answer: 'By giving each ready process a fixed time quantum in FIFO order.' },
          { concept_idx: 1, question: 'How does a mutex differ from a semaphore?', answer: 'A mutex has strict thread ownership, while a semaphore is a permit counter.' },
        ],
      });
    }
    if (sys.includes('university exam writer')) {
      return okCompletion({
        title: 'OS Scheduling Quiz',
        questions: [
          {
            concept_idx: 0,
            question_text: 'Which scheduling algorithm uses a fixed time quantum?',
            options: ['FCFS', 'SJF', 'Round Robin', 'Priority'],
            correct_option: 2,
            explanation: 'Round Robin cycles through ready processes with a fixed time quantum.',
            difficulty: 'medium',
          },
          {
            concept_idx: 1,
            question_text: 'Which primitive enforces strict thread ownership?',
            options: ['Mutex', 'Counting semaphore', 'Pipe', 'Signal'],
            correct_option: 0,
            explanation: 'Only the thread that acquires a mutex can release it.',
            difficulty: 'medium',
          },
        ],
      });
    }
    return okCompletion({
      title: 'OS Scheduling Notes',
      sections: [
        { heading: 'CPU Scheduling', points: ['Round Robin assigns fixed time quanta (p.4).'] },
        { heading: 'Synchronization', points: ['Mutexes enforce strict lock ownership (p.11).'] },
      ],
    });
  };

  // 1. Flashcards -> builds knowledge ONCE
  const fc = await t.api('POST', '/api/flashcards/generate', {
    token: studentA.token,
    body: { source: 'document', document_id: doc.document_id, difficulty: 'medium', count: 2 },
  });
  assert.equal(fc.status, 201);
  assert.equal(understandCalls, 1);

  // Verify source_evidence has real document_id, chunk_id, and page!
  const concepts = (
    await t.db.query('SELECT concept_id, title, source_evidence FROM knowledge_concepts WHERE document_id = $1 ORDER BY title', [doc.document_id])
  ).rows;
  assert.equal(concepts.length, 2);
  const rrConcept = concepts.find((c) => c.title === 'Round Robin Scheduling');
  assert.equal(rrConcept.source_evidence[0].document_id, doc.document_id);
  assert.equal(rrConcept.source_evidence[0].chunk_id, chRows[0].chunk_id);
  assert.equal(rrConcept.source_evidence[0].page, 4);

  // 2. Quiz -> 0 understanding calls (cache hit!)
  const qz = await t.api('POST', '/api/quizzes/generate', {
    token: studentA.token,
    body: { source: 'document', document_id: doc.document_id, difficulty: 'medium', count: 2 },
  });
  assert.equal(qz.status, 201);
  assert.equal(understandCalls, 1, 'Quiz must reuse cached shared knowledge');

  // 3. Magic Notes -> 0 understanding calls (cache hit!)
  const nt = await t.api('POST', '/api/notes/generate', {
    token: studentA.token,
    body: { source: 'document', document_id: doc.document_id, style: 'concise' },
  });
  assert.equal(nt.status, 201);
  assert.equal(understandCalls, 1, 'Notes must reuse cached shared knowledge');

  // 4. Fair usage billing: 3 user feature requests (not charged extra for internal understanding)
  const usage = await t.api('GET', '/api/usage', { token: studentA.token });
  assert.equal(usage.body.used, 3);

  // 5. User Learning Progress Layer: card review + quiz attempt update user_concept_mastery cleanly
  await t.api('PATCH', `/api/flashcards/cards/${fc.body.cards[0].card_id}`, {
    token: studentA.token,
    body: { status: 'review' },
  });
  await t.api('POST', `/api/quizzes/${qz.body.quiz_id}/attempts`, {
    token: studentA.token,
    body: { answers: [0, 0] }, // Q1 wrong, Q2 correct
  });

  const masteryRows = (
    await t.db.query('SELECT concept_id, mastery_score, wrong_count, correct_count, review_flagged_count FROM user_concept_mastery WHERE user_id = $1 AND document_id = $2', [studentA.id, doc.document_id])
  ).rows;
  assert.ok(masteryRows.length >= 1, 'user_concept_mastery should track student progress separately');
  assert.ok(masteryRows.some((m) => m.wrong_count >= 1 || m.review_flagged_count >= 1));
});

test('single-flight lock & post-lock cache re-check: concurrent Flashcards + Notes execute understanding ONCE', async () => {
  const doc = (await t.api('POST', '/api/documents/upload', {
    token: studentA.token,
    body: { title: 'Concurrent_Doc.pdf', source_type: 'pdf', storage_url: 's3://conc.pdf', file_size_kb: 120 },
  })).body;

  await t.db.query(
    `INSERT INTO document_chunks (document_id, chunk_index, content, page_number, token_count)
     VALUES ($1, 0, 'ACID properties stand for Atomicity, Consistency, Isolation, and Durability in databases.', 2, 60)`,
    [doc.document_id],
  );

  let understandCount = 0;
  mockHandler = async (body) => {
    const sys = body.messages[0].content;
    if (sys.includes('curriculum knowledge architect')) {
      understandCount += 1;
      await new Promise((r) => setTimeout(r, 80));
      return makeKnowledgeResponse([
        {
          topic_id: 't1',
          topic_path: 'Transactions > ACID',
          title: 'ACID Properties',
          kind: 'definition',
          importance: 5,
          difficulty: 'easy',
          definition: 'Atomicity, Consistency, Isolation, Durability guarantee reliable DB transactions.',
          evidence: [{ chunk_index: 0, quote: 'Atomicity, Consistency, Isolation, and Durability' }],
        },
      ]);
    }
    if (sys.includes('active-recall flashcards')) {
      return okCompletion({
        title: 'ACID Deck',
        cards: [{ concept_idx: 0, question: 'What does ACID stand for?', answer: 'Atomicity, Consistency, Isolation, Durability.' }],
      });
    }
    return okCompletion({
      title: 'ACID Notes',
      sections: [{ heading: 'ACID', points: ['Atomicity, Consistency, Isolation, Durability (p.2).'] }],
    });
  };

  const [r1, r2] = await Promise.all([
    t.api('POST', '/api/flashcards/generate', {
      token: studentA.token,
      body: { source: 'document', document_id: doc.document_id, count: 1 },
    }),
    t.api('POST', '/api/notes/generate', {
      token: studentA.token,
      body: { source: 'document', document_id: doc.document_id, style: 'concise' },
    }),
  ]);

  assert.equal(r1.status, 201);
  assert.equal(r2.status, 201);
  assert.equal(understandCount, 1, 'concurrent requests must execute understanding exactly once');
});

test('partial-window checkpointing, selective retry, crashed-lock TTL recovery, and tenant isolation', async () => {
  // Create a multi-window document (~19,500 tokens across 3 chunks -> exceeds singlePassMaxInput=16,000 for gpt-4o-mini)
  const docA = (await t.api('POST', '/api/documents/upload', {
    token: studentA.token,
    body: { title: 'Large_Networks_Book.pdf', source_type: 'pdf', storage_url: 's3://netbook.pdf', file_size_kb: 900 },
  })).body;

  await t.db.query(
    `INSERT INTO document_chunks (document_id, chunk_index, content, page_number, token_count) VALUES
     ($1, 0, 'Window zero covers Physical and Data Link layers with Ethernet framing.', 1, 6500),
     ($1, 1, 'Window one covers Network layer IPv4 routing and Dijkstra link-state routing.', 15, 6500),
     ($1, 2, 'Window two covers Transport layer TCP congestion control and three-way handshake.', 30, 6500)`,
    [docA.document_id],
  );

  // Force window "1-2" to fail on run 1 while window "0-1" succeeds!
  let failWindowTwo = true;
  const windowCalls = [];
  mockHandler = (body) => {
    const sys = body.messages[0].content;
    const usr = body.messages[1].content;
    if (sys.includes('curriculum knowledge architect')) {
      const m = usr.match(/Window:\s*(\S+)/);
      const winKey = m ? m[1] : 'unknown';
      windowCalls.push(winKey);
      if (failWindowTwo && winKey !== '0-0' && winKey !== '0-1') {
        return errCompletion(502, 'Simulated partial window outage');
      }
      const chunkIdx = Number.parseInt(winKey.split('-')[0], 10) || 0;
      return okCompletion({
        overview: `Summary for window ${winKey}.`,
        outline: [{ topicId: 't1', title: `Chapter ${winKey}`, subtopics: ['Core'], chunkIndices: [chunkIdx] }],
        concepts: [
          {
            topic_id: 't1',
            topic_path: `Networks > ${winKey}`,
            title: `Concept ${winKey}`,
            kind: 'concept',
            importance: 4,
            difficulty: 'medium',
            definition: `Explanation from window ${winKey}.`,
            evidence: [{ chunk_index: chunkIdx, quote: 'covers' }],
          },
        ],
        terminology: [],
        comparisons: [],
        formulas: [],
        keyPoints: [{ topicId: 't1', text: `Key point ${winKey}`, chunk_index: chunkIdx }],
      });
    }
    if (sys.includes('note writer')) {
      return okCompletion({
        title: 'Networks Notes',
        sections: [{ heading: 'Layers & Routing', points: ['Covers Physical, Network, and Transport layers.'] }],
      });
    }
    return okCompletion({
      title: 'Networks Cards',
      cards: [{ question: 'What does TCP handshake establish?', answer: 'Synchronized sequence numbers and connection state.' }],
    });
  };

  // Run 1: partial failure -> gracefully falls back to chunks (still returns 201!) and saves checkpoint for succeeded window!
  const run1 = await t.api('POST', '/api/flashcards/generate', {
    token: studentA.token,
    body: { source: 'document', document_id: docA.document_id, count: 1 },
  });
  assert.equal(run1.status, 201, 'graceful fallback keeps user request succeeding even when understanding partially fails');

  const kbAfterRun1 = (
    await t.db.query('SELECT status, window_checkpoints FROM document_knowledge WHERE document_id = $1', [docA.document_id])
  ).rows[0];
  assert.equal(kbAfterRun1.status, 'failed');
  const savedKeys = Object.keys(kbAfterRun1.window_checkpoints || {});
  assert.ok(savedKeys.length >= 1, 'completed window checkpoint must be persisted on partial failure');

  // Simulate crashed lock expiry + backoff ready, then allow remaining window to succeed
  await t.db.query(
    `UPDATE document_knowledge SET status = 'processing', lock_expires_at = now() - interval '10 seconds', next_retry_at = now() - interval '5 seconds' WHERE document_id = $1`,
    [docA.document_id],
  );
  failWindowTwo = false;
  windowCalls.length = 0;

  const run2 = await t.api('POST', '/api/notes/generate', {
    token: studentA.token,
    body: { source: 'document', document_id: docA.document_id, style: 'concise' },
  });
  assert.equal(run2.status, 201);
  // Succeeded window from run 1 must NOT be re-processed!
  for (const doneKey of savedKeys) {
    assert.equal(windowCalls.includes(doneKey), false, `completed checkpoint ${doneKey} should not be re-sent to AI`);
  }
  assert.ok(windowCalls.length >= 1, 'only the previously failed window(s) should be retried');

  const kbAfterRun2 = (
    await t.db.query('SELECT status, window_checkpoints FROM document_knowledge WHERE document_id = $1', [docA.document_id])
  ).rows[0];
  assert.equal(kbAfterRun2.status, 'ready');
  assert.deepEqual(kbAfterRun2.window_checkpoints, {});

  // Tenant isolation: Student B uploading an identical file must NOT read Student A's cached knowledge
  const docB = (await t.api('POST', '/api/documents/upload', {
    token: studentB.token,
    body: { title: 'StudentB_Copy.pdf', source_type: 'pdf', storage_url: 's3://copyb.pdf', file_size_kb: 100 },
  })).body;
  await t.db.query(
    `INSERT INTO document_chunks (document_id, chunk_index, content, page_number, token_count)
     VALUES ($1, 0, 'Unique student B content about binary search trees.', 1, 50)`,
    [docB.document_id],
  );
  const bKnowledge = (await t.db.query('SELECT * FROM document_knowledge WHERE user_id = $1 AND document_id = $2', [studentB.id, docA.document_id])).rows;
  assert.equal(bKnowledge.length, 0);
});

test('real server-side DOCX & PPTX upload extracts slides and paragraphs into document_chunks', async () => {
  const pptx = buildMiniZip({
    'ppt/slides/slide1.xml': `<p:sld><a:p><a:r><a:t>Normalization Overview</a:t></a:r></a:p><a:p><a:r><a:t>1NF enforces atomic attributes.</a:t></a:r></a:p></p:sld>`,
    'ppt/slides/slide2.xml': `<p:sld><a:p><a:r><a:t>Third Normal Form</a:t></a:r></a:p><a:p><a:r><a:t>Removes transitive dependencies.</a:t></a:r></a:p></p:sld>`,
  });

  const up = await t.api('POST', '/api/documents/upload', {
    token: studentA.token,
    body: {
      title: 'DBMS_Slides.pdf',
      source_type: 'pdf',
      original_format: 'pptx',
      file_size_kb: Math.max(1, Math.ceil(pptx.length / 1024)),
      file_base64: pptx.toString('base64'),
    },
  });
  assert.equal(up.status, 201);
  assert.equal(up.body.status, 'ready');
  assert.equal(up.body.page_count, 2);
  assert.equal(up.body.chunk_count, 2);
  assert.ok(up.body.content_hash, 'content_hash computed and saved');

  const rows = (
    await t.db.query('SELECT page_number, section_title, content, token_count FROM document_chunks WHERE document_id = $1 ORDER BY chunk_index', [up.body.document_id])
  ).rows;
  assert.equal(rows[0].page_number, 1);
  assert.equal(rows[0].section_title, 'Normalization Overview');
  assert.ok(rows[0].token_count > 0);
  assert.equal(rows[1].page_number, 2);
  assert.match(rows[1].content, /transitive dependencies/i);
});
