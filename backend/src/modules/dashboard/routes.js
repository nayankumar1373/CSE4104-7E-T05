'use strict';
const { ok } = require('../../core/http');
const { parse, z } = require('../../core/validate');
const { NON_STUDY } = require('../shared');

module.exports = function dashboardRoutes(router, { db, shared, auth, student }) {
  const weekActivity = async (userId) => {
    const { rows } = await db.query(
      `SELECT activity_type, count(*) AS n FROM activity_logs
        WHERE user_id = $1 AND activity_type <> ALL ($2::text[])
          AND (created_at AT TIME ZONE 'Asia/Dhaka')::date > app_today() - 7
        GROUP BY activity_type ORDER BY activity_type`,
      [userId, NON_STUDY],
    );
    return rows.map((r) => ({ activity_type: r.activity_type, count: r.n }));
  };

  // GET /api/dashboard  (UC-04)
  router.get('/api/dashboard', auth, student, async (ctx) => {
    const id = ctx.user.id;
    const [week, streak, recent, counts, usage, goal] = await Promise.all([
      weekActivity(id),
      shared.getStreak(id),
      db.query(
        `SELECT a.activity_id, a.activity_type, a.ref_id, a.created_at,
                COALESCE(
                  (SELECT fs.title FROM flashcard_sets fs WHERE fs.set_id = a.ref_id AND fs.user_id = a.user_id),
                  (SELECT q.title FROM quizzes q WHERE q.quiz_id = a.ref_id AND q.user_id = a.user_id),
                  (SELECT n.title FROM notes n WHERE n.note_id = a.ref_id AND n.user_id = a.user_id),
                  (SELECT cs.title FROM chat_sessions cs WHERE cs.session_id = a.ref_id AND cs.user_id = a.user_id),
                  (SELECT d.title FROM documents d WHERE d.document_id = a.ref_id AND d.user_id = a.user_id)
                ) AS title
           FROM activity_logs a
          WHERE a.user_id = $1
            AND a.activity_type <> ALL ($2::text[])
          ORDER BY a.created_at DESC
          LIMIT 20`,
        [id, NON_STUDY],
      ),
      db.query(
        `SELECT (SELECT count(*) FROM documents WHERE user_id = $1) AS documents,
                (SELECT count(*) FROM flashcard_sets WHERE user_id = $1) AS flashcard_sets,
                (SELECT count(*) FROM quizzes WHERE user_id = $1) AS quizzes,
                (SELECT count(*) FROM notes WHERE user_id = $1) AS notes,
                (SELECT count(*) FROM projects WHERE user_id = $1) AS projects`, [id]),
      shared.getUsage(id),
      db.query('SELECT weekly_goal FROM users WHERE user_id = $1', [id]),
    ]);
    const done = week.reduce((sum, a) => sum + a.count, 0);
    const target = goal.rows[0].weekly_goal;
    return ok({
      greeting: { name: ctx.user.fullName },
      progress_ring: { done, goal: target, percent: Math.min(100, Math.round((done / target) * 100)) },
      streak_days: streak,
      recent_activity: recent.rows,
      resources: counts.rows[0],
      usage,
    });
  });

  // GET /api/progress?range=week|last-week|month|last-month  (UC-14)
  router.get('/api/progress', auth, student, async (ctx) => {
    const { range = 'week' } = parse(
      z.object({ range: z.enum(['week', 'last-week', 'month', 'last-month']).optional() }),
      ctx.query,
    );
    const userId = ctx.user.id;

    // Compute exact start/end dates in Asia/Dhaka using PostgreSQL's app_today()
    const rangeSql = {
      week: {
        start: `date_trunc('week', app_today()::timestamp)::date`,
        end: `(date_trunc('week', app_today()::timestamp)::date + 6)`,
        prevStart: `(date_trunc('week', app_today()::timestamp)::date - 7)`,
        prevEnd: `(date_trunc('week', app_today()::timestamp)::date - 1)`,
      },
      'last-week': {
        start: `(date_trunc('week', app_today()::timestamp)::date - 7)`,
        end: `(date_trunc('week', app_today()::timestamp)::date - 1)`,
        prevStart: `(date_trunc('week', app_today()::timestamp)::date - 14)`,
        prevEnd: `(date_trunc('week', app_today()::timestamp)::date - 8)`,
      },
      month: {
        start: `date_trunc('month', app_today()::timestamp)::date`,
        end: `(date_trunc('month', app_today()::timestamp) + interval '1 month - 1 day')::date`,
        prevStart: `(date_trunc('month', app_today()::timestamp) - interval '1 month')::date`,
        prevEnd: `(date_trunc('month', app_today()::timestamp) - interval '1 day')::date`,
      },
      'last-month': {
        start: `(date_trunc('month', app_today()::timestamp) - interval '1 month')::date`,
        end: `(date_trunc('month', app_today()::timestamp) - interval '1 day')::date`,
        prevStart: `(date_trunc('month', app_today()::timestamp) - interval '2 months')::date`,
        prevEnd: `(date_trunc('month', app_today()::timestamp) - interval '1 month' - interval '1 day')::date`,
      },
    }[range];

    const [
      boundsRes,
      byTypeRawRes,
      prevTotalRes,
      dailyRes,
      streak,
      bestStreakRes,
      quizRes,
      prevQuizRes,
      weeklyGoalRes,
    ] = await Promise.all([
      db.query(
        `SELECT (${rangeSql.start})::text AS start_date, (${rangeSql.end})::text AS end_date`,
      ),
      db.query(
        `SELECT activity_type, count(*)::int AS n
           FROM activity_logs
          WHERE user_id = $1
            AND activity_type <> ALL ($2::text[])
            AND (created_at AT TIME ZONE 'Asia/Dhaka')::date BETWEEN (${rangeSql.start}) AND (${rangeSql.end})
          GROUP BY activity_type
          ORDER BY activity_type`,
        [userId, NON_STUDY],
      ),
      db.query(
        `SELECT count(*)::int AS n
           FROM activity_logs
          WHERE user_id = $1
            AND activity_type <> ALL ($2::text[])
            AND (created_at AT TIME ZONE 'Asia/Dhaka')::date BETWEEN (${rangeSql.prevStart}) AND (${rangeSql.prevEnd})`,
        [userId, NON_STUDY],
      ),
      db.query(
        `SELECT d::date::text AS day_iso,
                to_char(d, 'Dy') AS dow,
                to_char(d, 'Mon DD') AS full_label,
                EXTRACT(DAY FROM d)::int AS dom,
                COALESCE(a.n, 0)::int AS count
           FROM generate_series((${rangeSql.start})::timestamp, (${rangeSql.end})::timestamp, interval '1 day') AS d
           LEFT JOIN (
             SELECT (created_at AT TIME ZONE 'Asia/Dhaka')::date AS day, count(*)::int AS n
               FROM activity_logs
              WHERE user_id = $1
                AND activity_type <> ALL ($2::text[])
                AND (created_at AT TIME ZONE 'Asia/Dhaka')::date BETWEEN (${rangeSql.start}) AND (${rangeSql.end})
              GROUP BY 1
           ) a ON a.day = d::date
          ORDER BY d ASC`,
        [userId, NON_STUDY],
      ),
      shared.getStreak(userId),
      db.query(
        `WITH study_days AS (
           SELECT DISTINCT (created_at AT TIME ZONE 'Asia/Dhaka')::date AS d
             FROM activity_logs
            WHERE user_id = $1 AND activity_type <> ALL ($2::text[])
         ),
         grouped AS (
           SELECT d, d - (ROW_NUMBER() OVER (ORDER BY d))::int AS grp
             FROM study_days
         )
         SELECT COALESCE(MAX(cnt), 0)::int AS best
           FROM (SELECT count(*) AS cnt FROM grouped GROUP BY grp) s`,
        [userId, NON_STUDY],
      ),
      db.query(
        `SELECT ROUND(AVG(score * 100.0 / NULLIF(total_questions, 0)))::int AS avg_pct
           FROM quiz_attempts
          WHERE user_id = $1
            AND (attempted_at AT TIME ZONE 'Asia/Dhaka')::date BETWEEN (${rangeSql.start}) AND (${rangeSql.end})`,
        [userId],
      ),
      db.query(
        `SELECT ROUND(AVG(score * 100.0 / NULLIF(total_questions, 0)))::int AS avg_pct
           FROM quiz_attempts
          WHERE user_id = $1
            AND (attempted_at AT TIME ZONE 'Asia/Dhaka')::date BETWEEN (${rangeSql.prevStart}) AND (${rangeSql.prevEnd})`,
        [userId],
      ),
      db.query(
        `SELECT u.weekly_goal,
                (SELECT count(*)::int FROM activity_logs
                  WHERE user_id = $1
                    AND activity_type <> ALL ($2::text[])
                    AND (created_at AT TIME ZONE 'Asia/Dhaka')::date
                        BETWEEN date_trunc('week', app_today()::timestamp)::date
                            AND (date_trunc('week', app_today()::timestamp)::date + 6)
                ) AS weekly_done
           FROM users u WHERE u.user_id = $1`,
        [userId, NON_STUDY],
      ),
    ]);

    const activities = byTypeRawRes.rows.map((r) => ({ activity_type: r.activity_type, count: Number(r.n) }));
    const total = activities.reduce((s, a) => s + a.count, 0);
    const prevTotal = Number(prevTotalRes.rows[0]?.n || 0);
    const activitiesDelta = total - prevTotal;

    // Group activity types into clean UI buckets
    const buckets = { Flashcards: 0, Quizzes: 0, 'AI Chat': 0, Notes: 0 };
    for (const a of activities) {
      if (a.activity_type.startsWith('flashcard')) buckets.Flashcards += a.count;
      else if (a.activity_type.startsWith('quiz')) buckets.Quizzes += a.count;
      else if (a.activity_type.startsWith('chat')) buckets['AI Chat'] += a.count;
      else if (a.activity_type.startsWith('note')) buckets.Notes += a.count;
    }
    const byType = Object.entries(buckets).map(([type, count]) => ({ type, count }));

    // Build human-readable range label (e.g. "Dec 15 – 21" or "Dec 2026")
    const days = dailyRes.rows;
    const isMonthRange = range === 'month' || range === 'last-month';
    let rangeLabel = '';
    if (days.length > 0) {
      if (isMonthRange) {
        const dt = new Date(`${boundsRes.rows[0].start_date}T00:00:00Z`);
        rangeLabel = dt.toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' });
      } else {
        const first = days[0];
        const last = days[days.length - 1];
        const sameMonth = first.full_label.slice(0, 3) === last.full_label.slice(0, 3);
        rangeLabel = sameMonth
          ? `${first.full_label} – ${last.dom}`
          : `${first.full_label} – ${last.full_label}`;
      }
    }

    // Build chart per_day series (7 daily bars for week/last-week, weekly buckets for month/last-month)
    let perDay;
    if (!isMonthRange) {
      perDay = days.map((d) => ({ day: d.dow, count: Number(d.count) }));
    } else {
      const weekBuckets = [];
      for (let i = 0; i < days.length; i += 7) {
        const slice = days.slice(i, i + 7);
        weekBuckets.push({
          day: `Wk ${Math.floor(i / 7) + 1}`,
          count: slice.reduce((sum, d) => sum + Number(d.count), 0),
        });
      }
      perDay = weekBuckets;
    }

    // Build study calendar cells with intensity level 0..3
    const toLevel = (c) => (c <= 0 ? 0 : c === 1 ? 1 : c <= 3 ? 2 : 3);
    const calendar = {
      columns: 7,
      cells: days.map((d) => ({
        label: d.full_label,
        shortLabel: isMonthRange ? String(d.dom) : `${d.dow} ${d.dom}`,
        count: Number(d.count),
        level: toLevel(Number(d.count)),
      })),
    };

    const avgQuizScore = quizRes.rows[0]?.avg_pct != null ? Number(quizRes.rows[0].avg_pct) : 0;
    const prevQuizScore = prevQuizRes.rows[0]?.avg_pct != null ? Number(prevQuizRes.rows[0].avg_pct) : 0;
    const quizScoreDelta = prevQuizRes.rows[0]?.avg_pct != null ? avgQuizScore - prevQuizScore : 0;

    return ok({
      range,
      range_label: rangeLabel,
      activities,
      total,
      activities_delta: activitiesDelta,
      streak_days: streak,
      best_streak_days: Math.max(streak, Number(bestStreakRes.rows[0]?.best || 0)),
      avg_quiz_score: avgQuizScore,
      quiz_score_delta: quizScoreDelta,
      weekly_done: Number(weeklyGoalRes.rows[0]?.weekly_done || 0),
      weekly_goal: Number(weeklyGoalRes.rows[0]?.weekly_goal || 12),
      per_day: perDay,
      by_type: byType,
      calendar,
    });
  });

  // GET /api/search?q=   (own notes, flashcard sets and documents)
  router.get('/api/search', auth, student, async (ctx) => {
    const { q } = parse(z.object({ q: z.string().trim().min(2, 'q must be at least 2 characters').max(100) }), ctx.query);
    // escape LIKE wildcards so "50%" is searched literally
    const pattern = `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
    const { rows } = await db.query(
      `SELECT * FROM (
         SELECT 'note' AS type, note_id AS id, title, created_at FROM notes
          WHERE user_id = $1 AND (title ILIKE $2 OR content ILIKE $2)
         UNION ALL
         SELECT 'flashcard_set', set_id, title, created_at FROM flashcard_sets
          WHERE user_id = $1 AND title ILIKE $2
         UNION ALL
         SELECT 'document', document_id, title, uploaded_at FROM documents
          WHERE user_id = $1 AND title ILIKE $2
       ) r ORDER BY created_at DESC LIMIT 30`,
      [ctx.user.id, pattern],
    );
    return ok({ query: q, results: rows });
  });
};
