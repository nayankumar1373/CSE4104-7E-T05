'use strict';
const { ok, created, noContent } = require('../../core/http');
const { E } = require('../../core/errors');
const { parse, parseId, parsePagination, paged, z } = require('../../core/validate');

const question = z.object({
  question_text: z.string({ required_error: 'question_text is required' }).trim().min(1, 'question_text is required').max(1000),
  options: z.array(z.string().trim().min(1, 'An option cannot be empty').max(500))
    .length(4, 'Each question needs exactly 4 options'),
  correct_option: z.number({ required_error: 'correct_option is required' }).int().min(0).max(3, 'correct_option must be 0 to 3'),
  explanation: z.string().trim().max(2000).optional(),
  difficulty: z.enum(['easy', 'medium', 'hard']).optional(),
}).refine((q) => new Set(q.options.map((o) => o.toLowerCase())).size === 4, { message: 'The 4 options must be different', path: ['options'] });

const schemas = {
  create: z.object({
    title: z.string({ required_error: 'Title is required' }).trim().min(1, 'Title is required').max(200),
    source: z.string().trim().min(1).max(200).optional(),
    difficulty: z.enum(['easy', 'medium', 'hard']).default('medium'),
    document_id: z.string().uuid().nullable().optional(),
    questions: z.array(question).min(1, 'Add at least one question').max(50, 'A quiz can have at most 50 questions'),
  }),
  rename: z.object({
    title: z.string({ required_error: 'Title is required' }).trim().min(1, 'Title is required').max(200),
  }),
  attempt: z.object({
    answers: z.array(z.number().int().min(0).max(3).nullable(), { required_error: 'answers is required' }).min(1).max(50),
  }),
};

const QUIZ_COLUMNS = 'quiz_id, document_id, title, source, difficulty, question_count, created_at';

function formatPublicQuestion(row) {
  return {
    id: row.question_id,
    question_id: row.question_id,
    prompt: row.question_text,
    question_text: row.question_text,
    options: row.options,
    difficulty: row.difficulty || 'medium',
    position: row.position,
  };
}

function formatAttempt(row) {
  return {
    id: row.attempt_id,
    attempt_id: row.attempt_id,
    quizId: row.quiz_id,
    quiz_id: row.quiz_id,
    takenAt: row.attempted_at,
    attempted_at: row.attempted_at,
    answers: Array.isArray(row.answers) ? row.answers : [],
    score: row.score,
    total: row.total,
  };
}

function formatQuiz(row, questions, attempts) {
  const out = {
    id: row.quiz_id,
    quiz_id: row.quiz_id,
    document_id: row.document_id,
    title: row.title,
    source: row.source || 'Topic',
    difficulty: row.difficulty || 'medium',
    question_count: row.question_count,
    created_at: row.created_at,
  };
  if (row.attempt_count !== undefined) out.attempt_count = Number(row.attempt_count);
  if (row.best_score !== undefined) out.best_score = row.best_score === null ? null : Number(row.best_score);
  if (questions) out.questions = questions.map(formatPublicQuestion);
  if (attempts) out.attempts = attempts.map(formatAttempt);
  return out;
}

module.exports = function quizRoutes(router, { db, shared, mastery, auth }) {
  const ownedQuiz = async (id, userId) => {
    const { rows } = await db.query(`SELECT ${QUIZ_COLUMNS} FROM quizzes WHERE quiz_id = $1 AND user_id = $2`, [id, userId]);
    if (!rows[0]) throw E.notFound('Quiz');
    return rows[0];
  };

  // POST /api/quizzes : create a quiz manually
  router.post('/api/quizzes', auth, async (ctx) => {
    const input = parse(schemas.create, ctx.body);
    let docTitle = null;
    if (input.document_id) {
      const doc = await db.query('SELECT title FROM documents WHERE document_id = $1 AND user_id = $2', [input.document_id, ctx.user.id]);
      if (!doc.rowCount) throw E.notFound('Document');
      docTitle = doc.rows[0].title;
    }
    const sourceLabel = input.source || docTitle || 'Topic';
    const result = await db.transaction(async (q) => {
      const quiz = (await q(
        `INSERT INTO quizzes (user_id, document_id, title, source, difficulty, question_count)
         VALUES ($1, $2, $3, $4, $5, $6) RETURNING ${QUIZ_COLUMNS}`,
        [ctx.user.id, input.document_id ?? null, input.title, sourceLabel, input.difficulty, input.questions.length],
      )).rows[0];
      const rows = input.questions.map((qn, i) => ({
        question_text: qn.question_text,
        options: qn.options,
        correct_option: qn.correct_option,
        explanation: qn.explanation ?? null,
        difficulty: qn.difficulty || input.difficulty,
        position: i,
      }));
      const questions = (await q(
        `INSERT INTO quiz_questions (quiz_id, question_text, options, correct_option, explanation, difficulty, position)
         SELECT $1::uuid, x.question_text, x.options, x.correct_option, x.explanation, x.difficulty, x.position
           FROM jsonb_to_recordset($2::jsonb)
                AS x(question_text text, options jsonb, correct_option int, explanation text, difficulty text, position int)
         RETURNING question_id, question_text, options, difficulty, position`,
        [quiz.quiz_id, JSON.stringify(rows)],
      )).rows.sort((a, b) => a.position - b.position);
      await shared.logActivity(q, ctx.user.id, 'quiz_created', quiz.quiz_id);
      return formatQuiz(quiz, questions, []);
    });
    return created(result); // correct answers stay hidden
  });

  // GET /api/quizzes
  router.get('/api/quizzes', auth, async (ctx) => {
    const pg = parsePagination(ctx.query);
    const [rows, total] = await Promise.all([
      db.query(
        `SELECT q.quiz_id, q.document_id, q.title, q.source, q.difficulty, q.question_count, q.created_at,
                (SELECT count(*) FROM quiz_attempts a WHERE a.quiz_id = q.quiz_id) AS attempt_count,
                (SELECT max(score) FROM quiz_attempts a WHERE a.quiz_id = q.quiz_id) AS best_score
           FROM quizzes q WHERE q.user_id = $1 ORDER BY q.created_at DESC LIMIT $2 OFFSET $3`,
        [ctx.user.id, pg.limit, pg.offset]),
      db.query('SELECT count(*) AS n FROM quizzes WHERE user_id = $1', [ctx.user.id]),
    ]);
    return ok(paged(rows.rows.map((r) => formatQuiz(r)), total.rows[0].n, pg));
  });

  // GET /api/quizzes/:id : questions without the correct answers
  router.get('/api/quizzes/:id', auth, async (ctx) => {
    const quiz = await ownedQuiz(parseId(ctx.params.id), ctx.user.id);
    const [questions, attempts] = await Promise.all([
      db.query(
        'SELECT question_id, question_text, options, difficulty, position FROM quiz_questions WHERE quiz_id = $1 ORDER BY position',
        [quiz.quiz_id],
      ),
      db.query(
        `SELECT attempt_id, quiz_id, answers, score, total_questions AS total, attempted_at
           FROM quiz_attempts WHERE quiz_id = $1 AND user_id = $2 ORDER BY attempted_at DESC LIMIT 50`,
        [quiz.quiz_id, ctx.user.id],
      ),
    ]);
    return ok(formatQuiz(quiz, questions.rows, attempts.rows));
  });

  // PATCH /api/quizzes/:id : rename quiz
  router.patch('/api/quizzes/:id', auth, async (ctx) => {
    const { title } = parse(schemas.rename, ctx.body);
    const { rows } = await db.query(
      `UPDATE quizzes SET title = $1 WHERE quiz_id = $2 AND user_id = $3 RETURNING ${QUIZ_COLUMNS}`,
      [title, parseId(ctx.params.id), ctx.user.id],
    );
    if (!rows[0]) throw E.notFound('Quiz');
    return ok(formatQuiz(rows[0]));
  });

  // POST /api/quizzes/:id/attempts : score the answers and reveal explanations
  router.post('/api/quizzes/:id/attempts', auth, async (ctx) => {
    const { answers } = parse(schemas.attempt, ctx.body);
    const quiz = await ownedQuiz(parseId(ctx.params.id), ctx.user.id);
    const questions = (await db.query(
      'SELECT question_id, question_text, options, correct_option, explanation, difficulty FROM quiz_questions WHERE quiz_id = $1 ORDER BY position',
      [quiz.quiz_id])).rows;
    if (answers.length !== questions.length) {
      throw E.validation([{ field: 'answers', message: `Send exactly ${questions.length} answers (use null for unanswered)` }]);
    }
    const review = questions.map((qn, i) => ({
      id: qn.question_id,
      question_id: qn.question_id,
      prompt: qn.question_text,
      options: qn.options,
      difficulty: qn.difficulty || quiz.difficulty || 'medium',
      your_answer: answers[i],
      correctIndex: qn.correct_option,
      correct_option: qn.correct_option,
      is_correct: answers[i] === qn.correct_option,
      explanation: qn.explanation || '',
    }));
    const score = review.filter((r) => r.is_correct).length;
    const attempt = await db.transaction(async (q) => {
      const row = (await q(
        `INSERT INTO quiz_attempts (quiz_id, user_id, answers, score, total_questions)
         VALUES ($1, $2, $3::jsonb, $4, $5)
         RETURNING attempt_id, quiz_id, answers, score, total_questions AS total, attempted_at`,
        [quiz.quiz_id, ctx.user.id, JSON.stringify(answers), score, questions.length])).rows[0];
      await shared.logActivity(q, ctx.user.id, 'quiz_completed', quiz.quiz_id);
      return row;
    });
    if (mastery) await mastery.recordQuizAttemptMastery(ctx.user.id, review);
    return ok({ ...formatAttempt(attempt), review });
  });

  // GET /api/quizzes/:id/attempts
  router.get('/api/quizzes/:id/attempts', auth, async (ctx) => {
    const quiz = await ownedQuiz(parseId(ctx.params.id), ctx.user.id);
    const { rows } = await db.query(
      `SELECT attempt_id, quiz_id, answers, score, total_questions AS total, attempted_at FROM quiz_attempts
        WHERE quiz_id = $1 AND user_id = $2 ORDER BY attempted_at DESC LIMIT 100`,
      [quiz.quiz_id, ctx.user.id]);
    return ok({ data: rows.map(formatAttempt) });
  });

  // DELETE /api/quizzes/:id
  router.delete('/api/quizzes/:id', auth, async (ctx) => {
    const { rowCount } = await db.query('DELETE FROM quizzes WHERE quiz_id = $1 AND user_id = $2',
      [parseId(ctx.params.id), ctx.user.id]);
    if (!rowCount) throw E.notFound('Quiz');
    return noContent();
  });
};
module.exports.formatQuiz = formatQuiz;
module.exports.formatPublicQuestion = formatPublicQuestion;
module.exports.formatAttempt = formatAttempt;
module.exports.QUIZ_COLUMNS = QUIZ_COLUMNS;
