'use strict';
const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { startApp } = require('./helpers');

let t, student, mockHandler;
const calls = [];

function okCompletion(content, { model = 'openai/gpt-4o-mini', tokens = 320 } = {}) {
  const payload = {
    model,
    choices: [{ message: { content: typeof content === 'string' ? content : JSON.stringify(content) } }],
    usage: { total_tokens: tokens },
  };
  return {
    ok: true,
    status: 200,
    text: async () => JSON.stringify(payload),
  };
}

function errCompletion(status = 502, message = 'Upstream error') {
  return {
    ok: false,
    status,
    text: async () => JSON.stringify({ error: { message } }),
  };
}

async function mockFetch(url, init) {
  const body = JSON.parse(init.body);
  calls.push({ url, headers: init.headers, body });
  return mockHandler(body, calls.length);
}

before(async () => {
  t = await startApp({
    fetchImpl: mockFetch,
    configOverrides: {
      openrouterApiKey: 'sk-or-test-offline-key',
      openrouterModel: 'openai/gpt-4o-mini',
      openrouterFallbackModel: 'google/gemini-2.0-flash-001',
      openrouterSiteUrl: 'http://localhost:3000',
      openrouterAppName: 'EduNexa AI',
    },
  });
  await t.reset();
  student = await t.makeUser({ name: 'AI Tester' });
});

after(async () => {
  await t.close();
});

beforeEach(async () => {
  calls.length = 0;
  mockHandler = () => okCompletion({});
  await t.db.query('DELETE FROM usage_counters WHERE user_id = $1', [student.id]);
  await t.db.query('DELETE FROM ai_request_logs WHERE user_id = $1', [student.id]);
});

test('flashcards/generate: generates from document chunks, persists set/cards, logs AI request and charges usage', async () => {
  const doc = (await t.api('POST', '/api/documents/upload', {
    token: student.token,
    body: { title: 'OS_Deadlocks.pdf', source_type: 'pdf', storage_url: 's3://deadlocks.pdf', file_size_kb: 400 },
  })).body;
  await t.db.query(
    `INSERT INTO document_chunks (document_id, chunk_index, content, page_number) VALUES
     ($1, 0, 'A deadlock occurs when mutual exclusion, hold and wait, no preemption, and circular wait all hold simultaneously.', 12),
     ($1, 1, 'Banker algorithm checks safe state before granting a resource request.', 15)`,
    [doc.document_id],
  );

  mockHandler = (body) => {
    if (body.messages[0].content.includes('curriculum knowledge architect')) {
      return okCompletion({
        overview: 'Covers deadlock conditions and Banker algorithm safe state checks.',
        outline: [{ topicId: 't1', title: 'Deadlocks', subtopics: ['Coffman Conditions', 'Banker Algorithm'], chunkIndices: [0, 1] }],
        concepts: [
          {
            topic_id: 't1',
            topic_path: 'Deadlocks > Coffman Conditions',
            title: 'Four Coffman Conditions',
            kind: 'concept',
            importance: 5,
            difficulty: 'hard',
            definition: 'Mutual exclusion, hold and wait, no preemption, and circular wait must all hold simultaneously.',
            evidence: [{ chunk_index: 0, quote: 'mutual exclusion, hold and wait, no preemption, and circular wait' }],
          },
          {
            topic_id: 't1',
            topic_path: 'Deadlocks > Avoidance',
            title: 'Banker Algorithm',
            kind: 'process',
            importance: 5,
            difficulty: 'hard',
            definition: 'Checks safe state before granting a resource request.',
            evidence: [{ chunk_index: 1, quote: 'Banker algorithm checks safe state' }],
          },
        ],
        terminology: [],
        comparisons: [],
        formulas: [],
        keyPoints: [{ topicId: 't1', text: 'Deadlock requires four Coffman conditions.', chunk_index: 0 }],
      }, { tokens: 200 });
    }
    return okCompletion({
      title: 'Deadlocks & Safe State',
      cards: [
        { concept_idx: 0, question: 'What are the four Coffman conditions?', answer: 'Mutual exclusion, hold and wait, no preemption, and circular wait.' },
        { concept_idx: 1, question: 'What does Banker’s algorithm check?', answer: 'Whether granting a request leaves the system in a safe state.' },
      ],
    }, { tokens: 410 });
  };

  const res = await t.api('POST', '/api/flashcards/generate', {
    token: student.token,
    body: {
      title: 'Deadlocks Deck',
      source: 'document',
      document_id: doc.document_id,
      difficulty: 'hard',
      count: 2,
    },
  });

  assert.equal(res.status, 201);
  assert.equal(res.body.title, 'Deadlocks Deck');
  assert.equal(res.body.source, 'document');
  assert.equal(res.body.sourceName, 'OS_Deadlocks.pdf');
  assert.equal(res.body.difficulty, 'hard');
  assert.equal(res.body.cards.length, 2);
  assert.equal(res.body.cards[0].status, 'new');
  assert.ok(calls.some((c) => c.body.messages[1].content.includes('Coffman') || c.body.messages[1].content.includes('mutual exclusion')));
  assert.equal(calls[0].headers['X-Title'], 'EduNexa AI');

  const usage = await t.api('GET', '/api/usage', { token: student.token });
  assert.equal(usage.body.used, 1);

  const logs = (await t.db.query('SELECT feature, provider, model, tokens_used, status FROM ai_request_logs WHERE user_id = $1 ORDER BY created_at ASC', [student.id])).rows;
  const fcLog = logs.find((l) => l.feature === 'flashcard');
  assert.ok(fcLog, 'flashcard AI log recorded');
  assert.equal(fcLog.provider, 'openrouter');
  assert.equal(fcLog.tokens_used, 410);
  assert.equal(fcLog.status, 'success');
});

test('quizzes/generate: creates MCQs with hidden answers and reveals explanations on attempt', async () => {
  mockHandler = () =>
    okCompletion({
      title: 'SQL Normalization',
      questions: [
        {
          question_text: 'Which normal form eliminates partial dependencies?',
          options: ['1NF', '2NF', '3NF', 'BCNF'],
          correct_option: 1,
          explanation: '2NF removes partial dependencies on a composite primary key.',
          difficulty: 'medium',
        },
        {
          question_text: 'Which normal form removes transitive dependencies?',
          options: ['1NF', '2NF', '3NF', '4NF'],
          correct_option: 2,
          explanation: '3NF ensures non-key attributes depend only on the key.',
          difficulty: 'medium',
        },
      ],
    });

  const gen = await t.api('POST', '/api/quizzes/generate', {
    token: student.token,
    body: { source: 'topic', topic: 'Database Normalization', difficulty: 'medium', count: 2 },
  });

  assert.equal(gen.status, 201);
  assert.equal(gen.body.questions.length, 2);
  assert.equal(gen.body.questions[0].correct_option, undefined);
  assert.equal(gen.body.questions[0].correctIndex, undefined);
  assert.equal(gen.body.questions[0].explanation, undefined);
  assert.equal(gen.body.questions[0].difficulty, 'medium');

  const fetched = await t.api('GET', `/api/quizzes/${gen.body.quiz_id}`, { token: student.token });
  assert.equal(fetched.status, 200);
  assert.equal(JSON.stringify(fetched.body).includes('correct_option'), false);

  const attempt = await t.api('POST', `/api/quizzes/${gen.body.quiz_id}/attempts`, {
    token: student.token,
    body: { answers: [1, 0] },
  });
  assert.equal(attempt.status, 200);
  assert.equal(attempt.body.score, 1);
  assert.equal(attempt.body.total, 2);
  assert.deepEqual(attempt.body.answers, [1, 0]);
  assert.equal(attempt.body.review[0].correctIndex, 1);
  assert.match(attempt.body.review[0].explanation, /2NF/);
  assert.equal(attempt.body.review[1].is_correct, false);
});

test('chat/pdf: retrieves chunks across multiple attached PDFs, persists structured citations and notFound', async () => {
  const d1 = (await t.api('POST', '/api/documents/upload', {
    token: student.token,
    body: { title: 'OS_Lecture_05.pdf', source_type: 'pdf', storage_url: 's3://os5.pdf', file_size_kb: 300 },
  })).body;
  const d2 = (await t.api('POST', '/api/documents/upload', {
    token: student.token,
    body: { title: 'Networks_Ch3.pdf', source_type: 'pdf', storage_url: 's3://net3.pdf', file_size_kb: 300 },
  })).body;

  await t.db.query(
    `INSERT INTO document_chunks (document_id, chunk_index, content, page_number) VALUES
     ($1, 0, 'A deadlock requires mutual exclusion, hold and wait, no preemption, and circular wait.', 12),
     ($2, 0, 'UDP header size is fixed at 8 bytes containing source port, destination port, length, and checksum.', 4)`,
    [d1.document_id, d2.document_id],
  );

  const session = (await t.api('POST', '/api/chat/sessions', {
    token: student.token,
    body: { mode: 'pdf', document_ids: [d1.document_id, d2.document_id], title: 'OS + Networks' },
  })).body;

  mockHandler = () =>
    okCompletion({
      content: 'The UDP header is fixed at 8 bytes.',
      bullets: [{ text: 'UDP header contains source port, destination port, length, and checksum.', page: 4 }],
      citations: [{ page: 4, quote: 'UDP header size is fixed at 8 bytes' }],
      notFound: false,
    });

  const q1 = await t.api('POST', '/api/chat/pdf', {
    token: student.token,
    body: { session_id: session.session_id, content: 'How big is the UDP header?' },
  });
  assert.equal(q1.status, 200);
  assert.equal(q1.body.message.role, 'assistant');
  assert.equal(q1.body.message.notFound, false);
  assert.equal(q1.body.message.citations[0].page, 4);
  assert.equal(q1.body.message.bullets[0].page, 4);
  assert.ok(calls[0].body.messages[1].content.includes('UDP header size is fixed at 8 bytes'));

  // Test notFound reply
  mockHandler = () =>
    okCompletion({
      content: 'This topic is not mentioned in the attached PDFs.',
      citations: [],
      notFound: true,
    });

  const q2 = await t.api('POST', '/api/chat/pdf', {
    token: student.token,
    body: { session_id: session.session_id, question: 'What is the recipe for biryani?' },
  });
  assert.equal(q2.status, 200);
  assert.equal(q2.body.message.notFound, true);
  assert.equal(q2.body.message.citations, undefined);

  const thread = await t.api('GET', `/api/chat/sessions/${session.session_id}`, { token: student.token });
  assert.equal(thread.body.messages.length, 4);
  assert.equal(thread.body.messages[1].citations[0].page, 4);
  assert.equal(thread.body.messages[3].notFound, true);
});

test('openrouter: falls back to fallback model on primary failure, retries malformed JSON once, and does not charge on failure', async () => {
  // 1. Primary 502 -> fallback succeeds
  mockHandler = (body) => {
    if (body.model === 'openai/gpt-4o-mini') return errCompletion(502, 'Primary overloaded');
    return okCompletion({
      title: 'Fallback Set',
      cards: [{ question: 'What is HTTP?', answer: 'Hypertext Transfer Protocol.' }],
    }, { model: 'google/gemini-2.0-flash-001', tokens: 200 });
  };

  const r1 = await t.api('POST', '/api/flashcards/generate', {
    token: student.token,
    body: { source: 'topic', topic: 'HTTP', count: 1 },
  });
  assert.equal(r1.status, 201);
  assert.equal(calls.length, 2);
  assert.equal(calls[0].body.model, 'openai/gpt-4o-mini');
  assert.equal(calls[1].body.model, 'google/gemini-2.0-flash-001');

  // 2. Malformed JSON -> single repair retry succeeds
  calls.length = 0;
  let attemptNum = 0;
  mockHandler = () => {
    attemptNum += 1;
    if (attemptNum === 1) return okCompletion('not valid json at all');
    return okCompletion({
      title: 'Repaired Set',
      cards: [{ question: 'What is TCP?', answer: 'Transmission Control Protocol.' }],
    });
  };

  const r2 = await t.api('POST', '/api/flashcards/generate', {
    token: student.token,
    body: { source: 'topic', topic: 'TCP', count: 1 },
  });
  assert.equal(r2.status, 201);
  assert.equal(calls.length, 2);
  assert.equal(calls[0].body.model, 'openai/gpt-4o-mini');
  assert.equal(calls[1].body.model, 'openai/gpt-4o-mini');

  // 3. Both models fail -> 502 and usage counter is NOT incremented
  const usageBefore = (await t.api('GET', '/api/usage', { token: student.token })).body.used;
  mockHandler = () => errCompletion(503, 'Down');
  const r3 = await t.api('POST', '/api/flashcards/generate', {
    token: student.token,
    body: { source: 'topic', topic: 'Fail test', count: 1 },
  });
  assert.equal(r3.status, 502);
  const usageAfter = (await t.api('GET', '/api/usage', { token: student.token })).body.used;
  assert.equal(usageAfter, usageBefore);
});

test('daily limit blocks before calling OpenRouter and legacy unused AI endpoints are removed', async () => {
  for (let i = 0; i < 10; i += 1) await t.shared.recordUsage(student.id, 'flashcard');
  const blocked = await t.api('POST', '/api/flashcards/generate', {
    token: student.token,
    body: { source: 'topic', topic: 'Over limit', count: 2 },
  });
  assert.equal(blocked.status, 429);
  assert.equal(calls.length, 0, 'OpenRouter must not be called when daily limit is reached');

  for (const legacy of ['/api/tutor/chat', '/api/answers', '/api/projects/ideas', '/api/projects/outline', '/api/projects/draft']) {
    const res = await t.api('POST', legacy, { token: student.token, body: {} });
    assert.ok(res.status === 404 || res.status === 405, `legacy endpoint ${legacy} should be removed (got ${res.status})`);
  }
});

test('notes/generate: generates structured Magic Notes from document chunks, persists to DB, and charges usage', async () => {
  const doc = (await t.api('POST', '/api/documents/upload', {
    token: student.token,
    body: { title: 'OS_Memory_Paging.pdf', source_type: 'pdf', storage_url: 's3://paging.pdf', file_size_kb: 250 },
  })).body;
  await t.db.query(
    `INSERT INTO document_chunks (document_id, chunk_index, content, page_number) VALUES
     ($1, 0, 'Paging divides physical memory into fixed-size frames and logical memory into same-size pages, eliminating external fragmentation.', 1)`,
    [doc.document_id],
  );

  mockHandler = (body) => {
    if (body.messages[0].content.includes('curriculum knowledge architect')) {
      return okCompletion({
        overview: 'Memory paging eliminates external fragmentation using fixed-size pages and frames.',
        outline: [{ topicId: 't1', title: 'Memory Paging', subtopics: ['Frames & Pages'], chunkIndices: [0] }],
        concepts: [
          {
            topic_id: 't1',
            topic_path: 'Memory Paging > Core Concept',
            title: 'Paging',
            kind: 'definition',
            importance: 5,
            difficulty: 'medium',
            definition: 'Divides physical memory into frames and logical memory into same-size pages.',
            evidence: [{ chunk_index: 0, quote: 'fixed-size frames and logical memory into same-size pages' }],
          },
        ],
        terminology: [],
        comparisons: [],
        formulas: [],
        keyPoints: [{ topicId: 't1', text: 'Paging eliminates external fragmentation.', chunk_index: 0 }],
      });
    }
    return okCompletion({
      title: 'Memory Paging Notes',
      sections: [
        {
          heading: '1. Core Concept',
          points: ['Divides physical memory into frames and logical memory into pages.', 'Eliminates external fragmentation.'],
        },
        {
          heading: '2. Address Translation',
          points: ['Page table maps logical page numbers to physical frame numbers.'],
        },
      ],
    }, { tokens: 290 });
  };

  const gen = await t.api('POST', '/api/notes/generate', {
    token: student.token,
    body: {
      source: 'document',
      document_ids: [doc.document_id],
      style: 'detailed',
    },
  });

  assert.equal(gen.status, 201);
  assert.equal(gen.body.title, 'Memory Paging Notes');
  assert.equal(gen.body.source, 'OS_Memory_Paging.pdf');
  assert.equal(gen.body.style, 'detailed');
  assert.equal(gen.body.sections.length, 2);
  assert.match(gen.body.content, /## 1\. Core Concept/);

  const fetched = await t.api('GET', `/api/notes/${gen.body.note_id}`, { token: student.token });
  assert.equal(fetched.status, 200);
  assert.equal(fetched.body.document_title, 'OS_Memory_Paging.pdf');

  const usage = await t.api('GET', '/api/usage', { token: student.token });
  assert.equal(usage.body.used, 1);
  const logs = (await t.db.query('SELECT feature, status FROM ai_request_logs WHERE user_id = $1', [student.id])).rows;
  assert.ok(logs.some((l) => l.feature === 'notes' && l.status === 'success'));
});

test('chat/youtube & chat/youtube/summary: answers transcript Q&A with timestamps and persists summary & metadata', async () => {
  const ytDoc = (await t.db.query(
    `INSERT INTO documents (user_id, title, source_type, source_url, status)
     VALUES ($1, 'Graphs & BFS Explained', 'youtube', 'https://www.youtube.com/watch?v=abc12345678', 'ready')
     RETURNING document_id, title`,
    [student.id],
  )).rows[0];

  await t.db.query(
    `INSERT INTO document_chunks (document_id, chunk_index, content) VALUES
     ($1, 0, '[00:00] Today we cover Breadth-First Search using a FIFO queue. [01:30] BFS finds shortest paths in unweighted graphs in O(V + E) time.')`,
    [ytDoc.document_id],
  );

  const session = (await t.api('POST', '/api/chat/sessions', {
    token: student.token,
    body: { mode: 'youtube', document_ids: [ytDoc.document_id], title: 'BFS Lecture' },
  })).body;
  assert.equal(session.documents[0].source_url, 'https://www.youtube.com/watch?v=abc12345678');

  mockHandler = () =>
    okCompletion({
      content: 'BFS uses a FIFO queue and finds shortest paths in unweighted graphs in O(V + E) time (around 01:30).',
      timestamps: [{ time: '01:30', text: 'Shortest paths & O(V + E)' }],
      notFound: false,
    });

  const ask = await t.api('POST', '/api/chat/youtube', {
    token: student.token,
    body: { session_id: session.session_id, content: 'What is the time complexity of BFS?' },
  });
  assert.equal(ask.status, 200);
  assert.equal(ask.body.message.role, 'assistant');
  assert.equal(ask.body.message.timestamps[0].time, '01:30');
  assert.match(ask.body.message.content, /O\(V \+ E\)/);

  mockHandler = (body) => {
    if (body.messages[0].content.includes('curriculum knowledge architect')) {
      return okCompletion({
        overview: 'This lecture introduces Breadth-First Search (BFS) with a FIFO queue and proves it finds shortest paths in unweighted graphs.',
        outline: [{ topicId: 't1', title: 'Breadth-First Search', subtopics: ['FIFO Queue', 'Shortest Paths'], chunkIndices: [0] }],
        concepts: [
          {
            topic_id: 't1',
            topic_path: 'Graph Traversal > BFS',
            title: 'BFS Shortest Path',
            kind: 'concept',
            importance: 5,
            difficulty: 'medium',
            definition: 'BFS uses a FIFO queue and finds shortest paths in unweighted graphs in O(V + E).',
            evidence: [{ chunk_index: 0, quote: 'BFS finds shortest paths in unweighted graphs in O(V + E) time' }],
          },
        ],
        terminology: [],
        comparisons: [],
        formulas: [],
        keyPoints: [
          { topicId: 't1', time: '00:00', text: 'Introduction to BFS and FIFO queues', chunk_index: 0 },
          { topicId: 't1', time: '01:30', text: 'Shortest paths in unweighted graphs in O(V + E)', chunk_index: 0 },
        ],
      });
    }
    return okCompletion({
      summary: 'This lecture introduces Breadth-First Search (BFS) with a FIFO queue and proves it finds shortest paths in unweighted graphs.',
      keyPoints: [
        { time: '00:00', text: 'Introduction to BFS and FIFO queues' },
        { time: '01:30', text: 'Shortest paths in unweighted graphs in O(V + E)' },
      ],
    });
  };

  const sum = await t.api('POST', '/api/chat/youtube/summary', {
    token: student.token,
    body: { session_id: session.session_id },
  });
  assert.equal(sum.status, 200);
  assert.equal(sum.body.keyPoints.length, 2);
  assert.ok(sum.body.wordCount > 10);

  // Merge artifact metadata via PATCH
  const patched = await t.api('PATCH', `/api/chat/sessions/${session.session_id}`, {
    token: student.token,
    body: { metadata: { noteId: 'note-123' } },
  });
  assert.equal(patched.status, 200);
  assert.equal(patched.body.metadata.noteId, 'note-123');
  assert.equal(patched.body.metadata.summaryLoaded, true);

  const thread = await t.api('GET', `/api/chat/sessions/${session.session_id}`, { token: student.token });
  assert.equal(thread.body.messages.length, 2);
  assert.equal(thread.body.messages[1].timestamps[0].time, '01:30');
  assert.equal(thread.body.metadata.keyPoints.length, 2);
});
