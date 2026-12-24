'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const zlib = require('node:zlib');
const { computeKnowledgeCacheKey, computeKnowledgeProgress } = require('../src/services/ai/knowledge.service');
const { createAIProvider } = require('../src/services/ai/provider');
const { Router } = require('../src/core/router');
const { z } = require('../src/core/validate');
const registerDocumentRoutes = require('../src/modules/documents/routes');
const envConfig = require('../src/config/env');
const {
  buildTokenWindows,
  unionSourceEvidence,
  mergeWindowResults,
} = require('../src/services/ai/understanding.service');
const {
  chunkYoutubeEntries,
  decodeHtmlEntities,
  extractDocxPages,
  extractPptxSlides,
  extractWebPage,
  assertSafeWebUrl,
  estimateTokens,
} = require('../src/services/extractor');
const {
  createQualityValidationService,
  validateFlashcards,
  validateQuizQuestions,
  validatePdfChatReply,
  validateYoutubeChatReply,
} = require('../src/services/ai/validation.service');
const {
  reciprocalRankFusion,
  expandFollowUpQuery,
  parseQuestionTimestampSec,
} = require('../src/services/ai/retrieval.service');

/** Minimal standard ZIP builder for offline OOXML (.docx / .pptx) unit tests. */
function buildZip(files) {
  const localParts = [];
  const cdParts = [];
  let offset = 0;

  for (const [name, content] of Object.entries(files)) {
    const nameBuf = Buffer.from(name, 'utf8');
    const rawBuf = Buffer.isBuffer(content) ? content : Buffer.from(content, 'utf8');
    const deflated = zlib.deflateRawSync(rawBuf);

    const local = Buffer.alloc(30 + nameBuf.length);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(8, 8); // deflate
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

test('composite cache key changes when any of the 5 version/content inputs changes', () => {
  const base = {
    contentHash: 'abc123',
    extractionVersion: 'ext-v1',
    schemaVersion: 1,
    promptVersion: 'understand-v1',
    modelKey: 'openai/gpt-4o-mini',
  };
  const k0 = computeKnowledgeCacheKey(base);
  assert.equal(k0, computeKnowledgeCacheKey({ ...base }));
  assert.notEqual(k0, computeKnowledgeCacheKey({ ...base, contentHash: 'abc124' }));
  assert.notEqual(k0, computeKnowledgeCacheKey({ ...base, extractionVersion: 'ext-v2' }));
  assert.notEqual(k0, computeKnowledgeCacheKey({ ...base, schemaVersion: 2 }));
  assert.notEqual(k0, computeKnowledgeCacheKey({ ...base, promptVersion: 'understand-v2' }));
  assert.notEqual(k0, computeKnowledgeCacheKey({ ...base, modelKey: 'google/gemini-2.0-flash-001' }));
});

test('dynamic token-budget windowing respects model profile and keeps 1-chunk overlap', () => {
  const chunks = Array.from({ length: 6 }, (_, i) => ({
    chunk_index: i,
    content: `Chunk ${i} content`,
    token_count: 1000,
  }));

  // Small model profile -> splits into overlapping windows
  const smallWindows = buildTokenWindows(chunks, { contextTokens: 16_000, singlePassMaxInput: 3_000, windowTokens: 2_200 });
  assert.equal(smallWindows.length > 1, true);
  assert.equal(smallWindows[0].isSinglePass, false);
  // Check 1-chunk overlap between window 0 and window 1
  const lastOfW0 = smallWindows[0].chunks[smallWindows[0].chunks.length - 1].chunk_index;
  const firstOfW1 = smallWindows[1].chunks[0].chunk_index;
  assert.equal(lastOfW0, firstOfW1, 'adjacent windows must share 1 overlapping chunk');

  // Large model profile -> fits in single pass
  const largeWindows = buildTokenWindows(chunks, { contextTokens: 128_000, singlePassMaxInput: 8_000, windowTokens: 5_000 });
  assert.equal(largeWindows.length, 1);
  assert.equal(largeWindows[0].isSinglePass, true);
});

test('lossless multi-source evidence union preserves both Page 5 and Page 20 on merged Inheritance concept', () => {
  const doc = { document_id: 'doc-123', title: 'OOP Handbook' };
  const chunkMap = new Map([
    [3, { chunk_id: 'chunk-12', chunk_index: 3, page_number: 5, section_title: '1.2 Core OOP' }],
    [14, { chunk_id: 'chunk-45', chunk_index: 14, page_number: 20, section_title: '4.1 Polymorphism' }],
  ]);

  const win1 = {
    overview: 'Introduces OOP principles.',
    outline: [{ topicId: 't1', title: 'Object-Oriented Programming', subtopics: ['Inheritance'], chunkIndices: [3] }],
    concepts: [
      {
        topic_id: 't1',
        topic_path: 'OOP > Inheritance',
        title: 'Inheritance',
        kind: 'concept',
        importance: 4,
        difficulty: 'easy',
        definition: 'A mechanism allowing a derived class to reuse properties of a base class.',
        details: { facts: ['Promotes code reuse.'], examples: ['Dog extends Animal'] },
        source_evidence: [{ document_id: 'doc-123', chunk_id: 'chunk-12', chunk_index: 3, page: 5, quote: 'Derived class inherits base properties.' }],
      },
    ],
    terminology: [],
    comparisons: [],
    formulas: [],
    keyPoints: [],
  };

  const win2 = {
    overview: 'Explains runtime polymorphism with inheritance.',
    outline: [{ topicId: 't1', title: 'Object-Oriented Programming', subtopics: ['Polymorphism'], chunkIndices: [14] }],
    concepts: [
      {
        topic_id: 't1',
        topic_path: 'OOP > Polymorphism',
        title: 'Inheritance',
        kind: 'concept',
        importance: 5,
        difficulty: 'medium',
        definition: 'A mechanism in OOP allowing subclasses to inherit and override superclass methods for dynamic dispatch.',
        details: { facts: ['Enables runtime polymorphism via virtual methods.'], examples: ['override speak()'] },
        source_evidence: [{ document_id: 'doc-123', chunk_id: 'chunk-45', chunk_index: 14, page: 20, quote: 'Subclass overrides inherited virtual method.' }],
      },
    ],
    terminology: [],
    comparisons: [],
    formulas: [],
    keyPoints: [],
  };

  const merged = mergeWindowResults(doc, [win1, win2], chunkMap);
  assert.equal(merged.concepts.length, 1);
  assert.equal(merged.concepts[0].source_evidence.length, 2);
  assert.deepEqual(merged.concepts[0].source_evidence.map((e) => e.page), [5, 20]);
  assert.deepEqual(merged.concepts[0].source_evidence.map((e) => e.chunk_id), ['chunk-12', 'chunk-45']);
  assert.equal(merged.concepts[0].details.facts.length, 2);
  assert.deepEqual(merged.outline[0].pageRange, [5, 20]);

  // Direct union deduplication check
  const unioned = unionSourceEvidence(win1.concepts[0].source_evidence, win1.concepts[0].source_evidence, win2.concepts[0].source_evidence);
  assert.equal(unioned.length, 2);
});

test('real OOXML DOCX and PPTX extraction + path traversal & SSRF security guards', async () => {
  const docxBuf = buildZip({
    'word/document.xml': `<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>
      <w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Operating Systems</w:t></w:r></w:p>
      <w:p><w:r><w:t>Virtual memory separates logical memory from physical memory.</w:t></w:r></w:p>
    </w:body></w:document>`,
  });
  const docx = await extractDocxPages(docxBuf);
  assert.equal(docx.pageCount, 1);
  assert.equal(docx.pages[0].sectionTitle, 'Operating Systems');
  assert.match(docx.pages[0].text, /Virtual memory/);

  const pptxBuf = buildZip({
    'ppt/slides/slide1.xml': `<p:sld><a:p><a:r><a:t>TCP Congestion Control</a:t></a:r></a:p><a:p><a:r><a:t>Slow start doubles cwnd each RTT.</a:t></a:r></a:p></p:sld>`,
    'ppt/slides/slide2.xml': `<p:sld><a:p><a:r><a:t>AIMD Phase</a:t></a:r></a:p><a:p><a:r><a:t>Additive increase and multiplicative decrease.</a:t></a:r></a:p></p:sld>`,
  });
  const pptx = await extractPptxSlides(pptxBuf);
  assert.equal(pptx.pageCount, 2);
  assert.equal(pptx.pages[0].pageNumber, 1);
  assert.equal(pptx.pages[0].sectionTitle, 'TCP Congestion Control');
  assert.equal(pptx.pages[1].pageNumber, 2);
  assert.match(pptx.pages[1].text, /Additive increase/);

  // Path traversal rejected
  const evilZip = buildZip({ '../etc/passwd': 'root:x:0:0' });
  await assert.rejects(() => extractDocxPages(evilZip), /Unsafe path/i);

  // SSRF guard
  assert.throws(() => assertSafeWebUrl('http://127.0.0.1/admin'), /Private or loopback/i);
  assert.throws(() => assertSafeWebUrl('http://169.254.169.254/latest/meta-data'), /Private or loopback/i);
  assert.throws(() => assertSafeWebUrl('http://localhost:4000/api'), /Private or loopback/i);
  assert.doesNotThrow(() => assertSafeWebUrl('https://en.wikipedia.org/wiki/Deadlock'));
  assert.ok(estimateTokens('Hello world this is a test.') >= 5);
});

test('Tier 1 quality validation: dedup, prefix cleanup, citation page/timestamp bounds, and RRF helpers', () => {
  const fc = validateFlashcards(
    [
      { question: '(MEDIUM) What is mutual exclusion?', answer: 'Only one process can hold a resource at a time.' },
      { question: 'What is mutual exclusion?', answer: 'Duplicate card that must be rejected.' },
      { question: 'What is circular wait?', answer: 'A closed chain of processes each waiting for a resource held by the next.' },
    ],
    { requestedCount: 3, existingStems: ['What is hold and wait?'] },
  );
  assert.equal(fc.valid.length, 2);
  assert.equal(fc.valid[0].question, 'What is mutual exclusion?');
  assert.equal(fc.shortfall, 1);

  const qz = validateQuizQuestions(
    [
      { question_text: 'Valid Q?', options: ['A', 'B', 'C', 'D'], correct_option: 1, explanation: 'Because B.' },
      { question_text: 'Bad dup options?', options: ['A', 'a', 'C', 'D'], correct_option: 0, explanation: 'Invalid.' },
    ],
    { requestedCount: 2, difficulty: 'medium' },
  );
  assert.equal(qz.valid.length, 1);
  assert.equal(qz.shortfall, 1);

  const pdfValidated = validatePdfChatReply(
    {
      content: 'UDP header is 8 bytes.',
      citations: [
        { page: 4, quote: 'UDP header is 8 bytes' },
        { page: 99, quote: 'Hallucinated page citation' },
      ],
      notFound: false,
    },
    { retrievedChunks: [{ page_number: 4, content: 'UDP header is 8 bytes.' }] },
  );
  assert.equal(pdfValidated.citations.length, 1);
  assert.equal(pdfValidated.citations[0].page, 4);

  const ytValidated = validateYoutubeChatReply(
    {
      content: 'Explained early.',
      timestamps: [
        { time: '01:30', text: 'Valid' },
        { time: '99:59', text: 'Out of video duration' },
      ],
      notFound: false,
    },
    { durationSeconds: 300 },
  );
  assert.equal(ytValidated.timestamps.length, 1);
  assert.equal(ytValidated.timestamps[0].time, '01:30');

  // Retrieval helpers
  assert.equal(parseQuestionTimestampSec('What happens at 12:30 in the lecture?'), 750);
  const expanded = expandFollowUpQuery('give an example of it', [{ sender: 'assistant', content: 'Banker algorithm checks safe sequences in operating systems.' }]);
  assert.match(expanded, /banker/i);
  const scores = reciprocalRankFusion([[{ id: 'a' }, { id: 'b' }], [{ id: 'b' }, { id: 'c' }]]);
  assert.ok(scores.get('b') > scores.get('c'));
});

test('extractor security: HTML entity bounds, IPv6 false positives, SSRF redirect blocking, and bounded stream size', async () => {
  // 1. Out-of-range numeric/hex & surrogate entities do not throw RangeError
  assert.equal(decodeHtmlEntities('A=&#65; ok=&#x42; bad=&#99999999; hex=&#x110000; sur=&#xD800;'), 'A=A ok=B bad= hex= sur=');

  // 2. Legitimate domains starting with fc/fd allowed; IPv6 ULA/link-local/mapped-v4 blocked
  assert.doesNotThrow(() => assertSafeWebUrl('https://fdic.gov/resources'));
  assert.doesNotThrow(() => assertSafeWebUrl('https://fcdn.net/article'));
  assert.doesNotThrow(() => assertSafeWebUrl('https://fcbarcelona.com'));
  assert.throws(() => assertSafeWebUrl('http://[fd00::1]/secret'), /Private or loopback/i);
  assert.throws(() => assertSafeWebUrl('http://[fc00::1]/secret'), /Private or loopback/i);
  assert.throws(() => assertSafeWebUrl('http://[fe80::1]/secret'), /Private or loopback/i);
  assert.throws(() => assertSafeWebUrl('http://[::ffff:127.0.0.1]/admin'), /Private or loopback/i);

  // 3. Redirect to private IP blocked
  const redirectToPrivate = async (url) => {
    if (String(url).startsWith('https://example.edu/start')) {
      return {
        ok: false,
        status: 302,
        headers: new Headers({ location: 'http://169.254.169.254/latest/meta-data' }),
      };
    }
    throw new Error('Should never fetch private redirected target');
  };
  await assert.rejects(() => extractWebPage('https://example.edu/start', redirectToPrivate), /Private or loopback/i);

  // Too many redirects (>5 hops) rejected
  let hopCount = 0;
  const infiniteRedirect = async () => {
    hopCount += 1;
    return {
      ok: false,
      status: 302,
      headers: new Headers({ location: `https://example.edu/hop/${hopCount}` }),
    };
  };
  await assert.rejects(() => extractWebPage('https://example.edu/hop/0', infiniteRedirect), /Too many redirects/i);

  // Safe 1-hop redirect succeeds
  const safeRedirect = async (url) => {
    if (String(url) === 'https://example.edu/old') {
      return { ok: false, status: 301, headers: new Headers({ location: '/new' }) };
    }
    return {
      ok: true,
      status: 200,
      headers: new Headers({ 'content-type': 'text/plain' }),
      text: async () => 'Redirected content OK',
    };
  };
  const okPage = await extractWebPage('https://example.edu/old', safeRedirect);
  assert.equal(okPage.text, 'Redirected content OK');

  // 4. Oversized Content-Length rejected immediately
  const bigHeaderFetch = async () => ({
    ok: true,
    status: 200,
    headers: new Headers({ 'content-length': String(4 * 1024 * 1024), 'content-type': 'text/html' }),
    text: async () => 'should not be called',
  });
  await assert.rejects(() => extractWebPage('https://example.edu/huge', bigHeaderFetch), /maximum allowed size/i);

  // Oversized streamed body cancelled & rejected mid-stream
  let cancelled = false;
  const bigStream = new ReadableStream({
    pull(controller) {
      controller.enqueue(new Uint8Array(1024 * 1024)); // 1 MB per pull
    },
    cancel() {
      cancelled = true;
    },
  });
  const bigStreamFetch = async () => ({
    ok: true,
    status: 200,
    headers: new Headers({ 'content-type': 'text/plain' }),
    body: bigStream,
  });
  await assert.rejects(() => extractWebPage('https://example.edu/stream', bigStreamFetch), /maximum allowed size/i);
  assert.equal(cancelled, true, 'oversized stream must be cancelled');
});

test('computeKnowledgeProgress maps document_knowledge status and window checkpoints accurately', () => {
  assert.deepEqual(computeKnowledgeProgress(null), { knowledge_status: 'none', knowledge_progress: 0 });
  assert.deepEqual(computeKnowledgeProgress({ knowledge_status: 'pending' }), { knowledge_status: 'pending', knowledge_progress: 15 });
  assert.deepEqual(computeKnowledgeProgress({ knowledge_status: 'processing', knowledge_stats: {}, window_checkpoints: {} }), {
    knowledge_status: 'processing',
    knowledge_progress: 15,
  });
  assert.deepEqual(
    computeKnowledgeProgress({
      knowledge_status: 'processing',
      knowledge_stats: { total_windows: 4 },
      window_checkpoints: {
        w0: { status: 'done' },
        w1: { status: 'done' },
      },
    }),
    { knowledge_status: 'processing', knowledge_progress: 55 },
  );
  assert.deepEqual(computeKnowledgeProgress({ knowledge_status: 'ready' }), { knowledge_status: 'ready', knowledge_progress: 100 });
  assert.deepEqual(computeKnowledgeProgress({ knowledge_status: 'failed' }), { knowledge_status: 'failed', knowledge_progress: 0 });
});

test('AI_ENABLE_VALIDATION_REPAIR defaults to false and skips hidden LLM repair calls', async () => {
  let aiCalls = 0;
  const mockAi = {
    completeJson: async () => {
      aiCalls += 1;
      return { data: { cards: [{ question: 'Q', answer: 'A' }] } };
    },
  };
  const disabledValidator = createQualityValidationService({ ai: mockAi, config: { aiEnableValidationRepair: false } });
  const repairedCards = await disabledValidator.repairFlashcardShortfall({
    userId: 'u1',
    shortfall: 3,
    materialContext: 'context',
    difficulty: 'medium',
    existingQuestions: [],
  });
  const repairedQuiz = await disabledValidator.repairQuizShortfall({
    userId: 'u1',
    shortfall: 2,
    materialContext: 'context',
    difficulty: 'medium',
    existingQuestions: [],
  });
  assert.deepEqual(repairedCards, []);
  assert.deepEqual(repairedQuiz, []);
  assert.equal(aiCalls, 0);
});

test('provider.js waits backoff delay before falling back on 429/503 responses', async () => {
  let calls = 0;
  const fetchImpl = async () => {
    calls += 1;
    if (calls === 1) {
      return {
        ok: false,
        status: 429,
        text: async () => 'Rate limited',
      };
    }
    return {
      ok: true,
      status: 200,
      text: async () => JSON.stringify({
        model: 'fallback-model',
        choices: [{ message: { content: JSON.stringify({ ok: true }) } }],
        usage: { total_tokens: 12 },
      }),
    };
  };
  const mockDb = { query: async () => ({ rows: [] }) };
  const ai = createAIProvider({
    config: {
      openrouterApiKey: 'test-key',
      openrouterModel: 'primary-model',
      openrouterFallbackModel: 'fallback-model',
      openrouterSiteUrl: 'http://localhost:3000',
      openrouterAppName: 'EduNexa AI',
      openrouterTimeoutMs: 5000,
    },
    db: mockDb,
    fetchImpl,
    fallbackBackoffMs: 40,
  });

  const started = Date.now();
  const res = await ai.completeJson({
    userId: 'u1',
    feature: 'flashcard',
    systemPrompt: 'sys',
    userPrompt: 'usr',
    schema: z.object({ ok: z.boolean() }),
  });
  const elapsed = Date.now() - started;
  assert.equal(calls, 2);
  assert.equal(res.data.ok, true);
  assert.ok(elapsed >= 30, `expected backoff delay >= 30ms, got ${elapsed}ms`);
});

test('AUTO_EXTRACT_KNOWLEDGE env defaults and documents routes (/upload, /prepare, GET)', async () => {
  const saved = {
    NODE_ENV: process.env.NODE_ENV,
    AUTO_EXTRACT_KNOWLEDGE: process.env.AUTO_EXTRACT_KNOWLEDGE,
    AI_ENABLE_VALIDATION_REPAIR: process.env.AI_ENABLE_VALIDATION_REPAIR,
    DATABASE_URL: process.env.DATABASE_URL,
    JWT_SECRET: process.env.JWT_SECRET,
    PAYMENT_WEBHOOK_SECRET: process.env.PAYMENT_WEBHOOK_SECRET,
  };
  try {
    process.env.DATABASE_URL = 'postgresql://postgres:postgres@localhost:5432/edunexa_test';
    process.env.JWT_SECRET = 'x'.repeat(40);
    process.env.PAYMENT_WEBHOOK_SECRET = 'secret-12345';
    delete process.env.AUTO_EXTRACT_KNOWLEDGE;
    delete process.env.AI_ENABLE_VALIDATION_REPAIR;

    process.env.NODE_ENV = 'test';
    const testCfg = envConfig.load();
    assert.equal(testCfg.autoExtractKnowledge, false);
    assert.equal(testCfg.aiEnableValidationRepair, false);

    process.env.NODE_ENV = 'development';
    const devCfg = envConfig.load();
    assert.equal(devCfg.autoExtractKnowledge, true);
    assert.equal(devCfg.aiEnableValidationRepair, false);
  } finally {
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }

  // Test documents routes with AUTO_EXTRACT_KNOWLEDGE = true
  const docId = '11111111-1111-4111-8111-111111111111';
  const userId = '22222222-2222-4222-8222-222222222222';
  let backgroundRuns = 0;
  let resetCalls = 0;

  const mockDb = {
    async transaction(fn) {
      return fn(async (sql) => {
        if (sql.includes('INSERT INTO documents')) {
          return {
            rows: [{
              document_id: docId,
              title: 'Notes.txt',
              source_type: 'text',
              storage_url: 'upload://Notes.txt',
              source_url: null,
              file_size_kb: 2,
              content_hash: 'hash1',
              extraction_version: 2,
              page_count: null,
              duration_seconds: null,
              original_format: 'txt',
              status: 'ready',
              uploaded_at: new Date().toISOString(),
            }],
          };
        }
        return { rows: [] };
      });
    },
    async query(sql) {
      if (sql.includes('SELECT count(*) AS n FROM documents')) {
        return { rows: [{ n: 1 }] };
      }
      if (sql.includes('LEFT JOIN document_knowledge dk')) {
        return {
          rows: [{
            document_id: docId,
            title: 'Notes.txt',
            source_type: 'text',
            status: 'ready',
            uploaded_at: new Date().toISOString(),
            used_in: [],
            knowledge_status: 'processing',
            knowledge_stats: { total_windows: 2 },
            window_checkpoints: { w0: { status: 'done' } },
          }],
        };
      }
      if (sql.includes('chunk_count') && sql.includes('FROM documents d')) {
        return { rows: [{ document_id: docId, status: 'ready', chunk_count: 2 }] };
      }
      return { rows: [] };
    },
  };

  const router = new Router();
  registerDocumentRoutes(router, {
    db: mockDb,
    config: { autoExtractKnowledge: true },
    shared: {
      getPlan: async () => ({ plan_name: 'Free', max_file_mb: 10 }),
      logActivity: async () => {},
    },
    extractor: {
      chunkText: (t) => [{ content: t, page_number: null }],
    },
    material: {
      loadDocumentsWithChunks: async () => [{ document_id: docId, chunks: [{ chunk_index: 0, content: 'hello' }] }],
    },
    knowledge: {
      resetFailedForRetry: async () => { resetCalls += 1; },
      ensureKnowledgeForDocuments: async () => { backgroundRuns += 1; return []; },
    },
    autoExtractLinks: true,
    auth: async () => {},
  });

  // 1. POST /api/documents/upload triggers background prep and returns processing/15
  const uploadRes = await router.dispatch({
    method: 'POST',
    path: '/api/documents/upload',
    user: { id: userId },
    body: {
      title: 'Notes.txt',
      source_type: 'text',
      file_size_kb: 2,
      text_content: 'Operating systems manage CPU scheduling and memory.',
    },
  });
  assert.equal(uploadRes.status, 201);
  assert.equal(uploadRes.body.knowledge_status, 'processing');
  assert.equal(uploadRes.body.knowledge_progress, 15);

  // 2. GET /api/documents returns computed knowledge_status & proportional progress (15 + 40 = 55)
  const listRes = await router.dispatch({
    method: 'GET',
    path: '/api/documents',
    user: { id: userId },
    query: {},
  });
  assert.equal(listRes.status, 200);
  assert.equal(listRes.body.data[0].knowledge_status, 'processing');
  assert.equal(listRes.body.data[0].knowledge_progress, 55);

  // 3. POST /api/documents/:id/prepare resets failed state and triggers background preparation
  const prepRes = await router.dispatch({
    method: 'POST',
    path: `/api/documents/${docId}/prepare`,
    user: { id: userId },
  });
  assert.equal(prepRes.status, 200);
  assert.equal(prepRes.body.knowledge_status, 'processing');
  assert.equal(prepRes.body.knowledge_progress, 15);

  // Allow microtasks from async background IIFEs to settle
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(resetCalls, 1);
  assert.equal(backgroundRuns, 2);
});

test('chunkYoutubeEntries prepends Video Description & Links chunk when description is provided', () => {
  const chunks = chunkYoutubeEntries(
    [{ startSec: 10, durSec: 5, text: 'Welcome to the database tutorial.' }],
    { description: 'Repo link: https://github.com/hiteshchoudhary/docker-databases' },
  );
  assert.equal(chunks.length, 2);
  assert.equal(chunks[0].chunk_index, 0);
  assert.equal(chunks[0].section_title, 'Video Description & Links');
  assert.match(chunks[0].content, /https:\/\/github\.com\/hiteshchoudhary\/docker-databases/);
  assert.equal(chunks[1].chunk_index, 1);
  assert.equal(chunks[1].start_seconds, 10);
});
