'use strict';
const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { startApp } = require('./helpers');

/** Builds a real, valid multi-page PDF 1.4 Buffer in memory for offline pdf-parse testing. */
function buildTestPdf(pageTexts) {
  const esc = (s) => s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
  const objects = [];
  const addObj = (body) => {
    objects.push(body);
    return objects.length;
  };

  const fontId = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  const pageIds = [];
  const pagesObjPlaceholderIdx = objects.length;
  objects.push(''); // placeholder for /Pages

  const pagesObjId = pagesObjPlaceholderIdx + 1;

  for (const text of pageTexts) {
    const stream = `BT /F1 12 Tf 72 720 Td (${esc(text)}) Tj ET`;
    const contentId = addObj(`<< /Length ${Buffer.byteLength(stream, 'latin1')} >>\nstream\n${stream}\nendstream`);
    const pageId = addObj(
      `<< /Type /Page /Parent ${pagesObjId} 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 ${fontId} 0 R >> >> /Contents ${contentId} 0 R >>`,
    );
    pageIds.push(pageId);
  }

  objects[pagesObjPlaceholderIdx] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`;
  const catalogId = addObj(`<< /Type /Catalog /Pages ${pagesObjId} 0 R >>`);

  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  for (let i = 0; i < objects.length; i += 1) {
    offsets.push(Buffer.byteLength(pdf, 'latin1'));
    pdf += `${i + 1} 0 obj\n${objects[i]}\nendobj\n`;
  }
  const xrefOffset = Buffer.byteLength(pdf, 'latin1');
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f\r\n`;
  for (let i = 1; i <= objects.length; i += 1) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n\r\n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
  return Buffer.from(pdf, 'latin1');
}

let t, student, routeMock;

async function mockFetch(url, init) {
  return routeMock(String(url), init);
}

before(async () => {
  t = await startApp({
    fetchImpl: mockFetch,
    configOverrides: {
      openrouterApiKey: 'sk-or-offline-extraction-test',
      openrouterModel: 'openai/gpt-4o-mini',
      openrouterFallbackModel: 'google/gemini-2.0-flash-001',
    },
  });
  await t.reset();
  student = await t.makeUser({ name: 'Extractor Tester' });
});

after(async () => {
  await t.close();
});

beforeEach(async () => {
  await t.db.query('DELETE FROM usage_counters WHERE user_id = $1', [student.id]);
});

test('PDF upload: extracts page-by-page text into document_chunks, marks ready, and powers Chat with PDF', async () => {
  const pdfBuf = buildTestPdf([
    'Page one covers mutual exclusion and hold and wait conditions in operating systems.',
    'Page two explains Banker algorithm safe state check and circular wait prevention.',
  ]);

  const up = await t.api('POST', '/api/documents/upload', {
    token: student.token,
    body: {
      title: 'OS_Lecture_Deadlocks.pdf',
      source_type: 'pdf',
      file_size_kb: Math.max(1, Math.ceil(pdfBuf.length / 1024)),
      file_base64: pdfBuf.toString('base64'),
    },
  });

  assert.equal(up.status, 201);
  assert.equal(up.body.status, 'ready');
  assert.equal(up.body.page_count, 2);
  assert.equal(up.body.chunk_count, 2);

  const chunks = (await t.db.query(
    'SELECT chunk_index, page_number, content FROM document_chunks WHERE document_id = $1 ORDER BY chunk_index',
    [up.body.document_id],
  )).rows;
  assert.equal(chunks.length, 2);
  assert.equal(chunks[0].page_number, 1);
  assert.match(chunks[0].content, /mutual exclusion/i);
  assert.equal(chunks[1].page_number, 2);
  assert.match(chunks[1].content, /Banker algorithm/i);

  // Chat with PDF works immediately against the extracted chunks
  const session = (await t.api('POST', '/api/chat/sessions', {
    token: student.token,
    body: { mode: 'pdf', document_ids: [up.body.document_id], title: 'Deadlock Chat' },
  })).body;

  routeMock = async (url) => {
    assert.match(url, /openrouter\.ai/);
    return {
      ok: true,
      status: 200,
      text: async () => JSON.stringify({
        model: 'openai/gpt-4o-mini',
        choices: [{
          message: {
            content: JSON.stringify({
              content: 'Banker algorithm checks for a safe state to prevent deadlock.',
              citations: [{ page: 2, quote: 'Banker algorithm safe state check' }],
              notFound: false,
            }),
          },
        }],
        usage: { total_tokens: 180 },
      }),
    };
  };

  const chat = await t.api('POST', '/api/chat/pdf', {
    token: student.token,
    body: { session_id: session.session_id, content: 'What does Banker algorithm do?' },
  });
  assert.equal(chat.status, 200);
  assert.equal(chat.body.message.citations[0].page, 2);
  assert.equal(chat.body.message.notFound, false);

  // Invalid PDF content sets status = failed with error message
  const bad = await t.api('POST', '/api/documents/upload', {
    token: student.token,
    body: {
      title: 'corrupt.pdf',
      source_type: 'pdf',
      file_size_kb: 1,
      file_base64: Buffer.from('not a pdf file').toString('base64'),
    },
  });
  assert.equal(bad.status, 201);
  assert.equal(bad.body.status, 'failed');
  assert.equal(bad.body.chunk_count, 0);
  assert.match(bad.body.error, /valid PDF/i);
});

test('YouTube upload: extracts transcript & title into document_chunks, handles disabled captions, and powers Flashcards', async () => {
  const playerResponse = {
    videoDetails: { title: 'Deadlocks in OS Explained' },
    captions: {
      playerCaptionsTracklistRenderer: {
        captionTracks: [{ languageCode: 'en', baseUrl: 'https://www.youtube.com/api/timedtext?v=abc12345678&lang=en' }],
      },
    },
  };
  const watchHtml = `<html><head><title>Deadlocks - YouTube</title></head><body><script>var ytInitialPlayerResponse = ${JSON.stringify(playerResponse)};</script></body></html>`;
  const captionXml = `<transcript><text start="0" dur="4">Welcome to operating systems.</text><text start="4" dur="5">Deadlock requires four Coffman conditions.</text></transcript>`;

  routeMock = async (url) => {
    if (url.includes('youtube.com/watch')) return { ok: true, status: 200, text: async () => watchHtml };
    if (url.includes('timedtext')) return { ok: true, status: 200, text: async () => captionXml };
    return {
      ok: true,
      status: 200,
      text: async () => JSON.stringify({
        model: 'openai/gpt-4o-mini',
        choices: [{
          message: {
            content: JSON.stringify({
              title: 'YouTube Deadlocks Deck',
              cards: [{ question: 'How many Coffman conditions cause deadlock?', answer: 'Four conditions.' }],
            }),
          },
        }],
      }),
    };
  };

  const yt = await t.api('POST', '/api/documents/youtube', {
    token: student.token,
    body: { url: 'https://www.youtube.com/watch?v=abc12345678' },
  });
  assert.equal(yt.status, 201);
  assert.equal(yt.body.status, 'ready');
  assert.equal(yt.body.title, 'Deadlocks in OS Explained');
  assert.equal(yt.body.chunk_count, 1);

  // Generate flashcards directly from the extracted YouTube document
  const fc = await t.api('POST', '/api/flashcards/generate', {
    token: student.token,
    body: { source: 'document', document_id: yt.body.document_id, difficulty: 'easy', count: 1 },
  });
  assert.equal(fc.status, 201);
  assert.equal(fc.body.cards.length, 1);

  // Captions disabled -> status = failed with clear error
  routeMock = async () => ({
    ok: true,
    status: 200,
    text: async () => '<html><body><script>var ytInitialPlayerResponse = {"videoDetails":{"title":"No Captions"}};</script></body></html>',
  });
  const noCap = await t.api('POST', '/api/documents/youtube', {
    token: student.token,
    body: { url: 'https://youtu.be/xyz98765432' },
  });
  assert.equal(noCap.status, 201);
  assert.equal(noCap.body.status, 'failed');
  assert.match(noCap.body.error, /captions|transcript/i);
});

test('Web upload: strips HTML noise into document_chunks, marks ready, and powers Quizzes', async () => {
  const html = `<!doctype html><html><head><title>Database Normalization Guide</title><style>.x{color:red}</style><script>console.log("ignore")</script></head><body><article><h1>Normalization</h1><p>First normal form requires atomic column values without repeating groups.</p><p>Second normal form eliminates partial functional dependencies.</p></article></body></html>`;

  routeMock = async (url) => {
    if (url.includes('example.edu')) {
      return {
        ok: true,
        status: 200,
        headers: { get: () => 'text/html; charset=utf-8' },
        text: async () => html,
      };
    }
    return {
      ok: true,
      status: 200,
      text: async () => JSON.stringify({
        model: 'openai/gpt-4o-mini',
        choices: [{
          message: {
            content: JSON.stringify({
              title: 'Normalization Quiz',
              questions: [{
                question_text: 'What does 1NF require?',
                options: ['Atomic values', 'No foreign keys', 'No indexes', 'Denormalized tables'],
                correct_option: 0,
                explanation: '1NF requires atomic column values.',
                difficulty: 'easy',
              }],
            }),
          },
        }],
      }),
    };
  };

  const web = await t.api('POST', '/api/documents/web', {
    token: student.token,
    body: { url: 'https://example.edu/dbms-normalization' },
  });
  assert.equal(web.status, 201);
  assert.equal(web.body.status, 'ready');
  assert.equal(web.body.title, 'Database Normalization Guide');
  assert.equal(web.body.chunk_count, 1);

  const chunks = (await t.db.query('SELECT content FROM document_chunks WHERE document_id = $1', [web.body.document_id])).rows;
  assert.match(chunks[0].content, /First normal form requires atomic/i);
  assert.equal(chunks[0].content.includes('console.log'), false);
  assert.equal(chunks[0].content.includes('color:red'), false);

  // Generate quiz directly from the extracted web document
  const quiz = await t.api('POST', '/api/quizzes/generate', {
    token: student.token,
    body: { source: 'document', document_id: web.body.document_id, difficulty: 'easy', count: 1 },
  });
  assert.equal(quiz.status, 201);
  assert.equal(quiz.body.questions.length, 1);
});
