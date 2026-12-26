'use strict';
const { E } = require('../core/errors');

// Study activities count for the progress ring and the streak.
// login / register / plan_upgraded are logged too, but they are not studying.
const NON_STUDY = ['register', 'login', 'plan_upgraded'];

const USER_COLUMNS = `user_id, email, full_name, avatar_url, auth_provider, role, status,
  theme_pref, weekly_goal, created_at`;

function createShared({ db }) {
  /** Writes one row to ACTIVITY_LOG. `q` is db.query or a transaction query. */
  async function logActivity(q, userId, type, refId = null) {
    await q('INSERT INTO activity_logs (user_id, activity_type, ref_id) VALUES ($1, $2, $3)', [userId, type, refId]);
  }

  /**
   * The plan valid for the user today. Ended Pro subscriptions are expired
   * automatically (FR-58) and the user returns to the Free plan.
   */
  async function getPlan(userId) {
    const roleRow = (await db.query('SELECT role FROM users WHERE user_id = $1', [userId])).rows[0];
    if (roleRow && roleRow.role === 'admin') {
      return {
        plan_id: null,
        plan_name: 'Admin',
        daily_ai_limit: 0,
        max_file_mb: 0,
        subscription_id: null,
        start_date: null,
        end_date: null,
      };
    }
    await db.query(
      `UPDATE subscriptions SET status = 'expired'
        WHERE user_id = $1 AND status = 'active' AND end_date IS NOT NULL AND end_date < app_today()`,
      [userId],
    );
    await db.query(
      `INSERT INTO subscriptions (user_id, plan_id)
       SELECT $1::uuid, plan_id FROM plans WHERE name = 'Free'
       ON CONFLICT (user_id) WHERE status = 'active' DO NOTHING`,
      [userId],
    );
    const { rows } = await db.query(
      `SELECT plan_id, plan_name, daily_ai_limit, max_file_mb, subscription_id,
              start_date::text AS start_date, end_date::text AS end_date
         FROM v_user_current_plan WHERE user_id = $1`,
      [userId],
    );
    return rows[0];
  }

  /** Today's AI usage of a user (all features together) and the plan limit. */
  async function getUsage(userId) {
    const plan = await getPlan(userId);
    const { rows } = await db.query(
      `SELECT feature, request_count FROM usage_counters
        WHERE user_id = $1 AND usage_date = app_today() ORDER BY feature`,
      [userId],
    );
    const used = rows.reduce((sum, r) => sum + r.request_count, 0);
    const isUnlimited = plan.plan_name === 'Tester' || plan.daily_ai_limit >= 999_999;
    return {
      plan: plan.plan_name,
      daily_limit: plan.daily_ai_limit,
      unlimited: isUnlimited,
      used,
      remaining: isUnlimited ? 999_999 : Math.max(0, plan.daily_ai_limit - used),
      by_feature: rows.map((r) => ({ feature: r.feature, used: r.request_count })),
    };
  }

  /** UC-20: blocks the request with 429 when the daily limit is reached (bypassed for unlimited Tester plan). */
  async function assertWithinDailyLimit(userId) {
    const usage = await getUsage(userId);
    if (usage.unlimited) return usage;
    if (usage.remaining <= 0) {
      const err = E.tooMany('DAILY_LIMIT_REACHED', 'Daily limit reached. Upgrade to Pro.');
      err.details = { plan: usage.plan, limit: usage.daily_limit, used: usage.used };
      throw err;
    }
    return usage;
  }

  /** Called after a successful AI response (failed requests are not charged). */
  async function recordUsage(userId, feature) {
    await db.query(
      `INSERT INTO usage_counters (user_id, feature, request_count) VALUES ($1, $2, 1)
       ON CONFLICT (user_id, feature, usage_date)
       DO UPDATE SET request_count = usage_counters.request_count + 1`,
      [userId, feature],
    );
  }

  /** Number of consecutive study days that ends today (or yesterday). */
  async function getStreak(userId) {
    const { rows } = await db.query(
      `SELECT DISTINCT (created_at AT TIME ZONE 'Asia/Dhaka')::date::text AS day
         FROM activity_logs
        WHERE user_id = $1 AND activity_type <> ALL ($2::text[])
        ORDER BY day DESC LIMIT 400`,
      [userId, NON_STUDY],
    );
    const today = (await db.query('SELECT app_today()::text AS d')).rows[0].d;
    const days = new Set(rows.map((r) => r.day));
    const shift = (iso, n) => new Date(Date.parse(iso + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);
    let cursor = days.has(today) ? today : shift(today, -1);
    let streak = 0;
    while (days.has(cursor)) {
      streak += 1;
      cursor = shift(cursor, -1);
    }
    return streak;
  }

  return { logActivity, getPlan, getUsage, assertWithinDailyLimit, recordUsage, getStreak, NON_STUDY };
}

const publicUser = (row) => ({
  user_id: row.user_id,
  email: row.email,
  full_name: row.full_name,
  avatar_url: row.avatar_url,
  auth_provider: row.auth_provider,
  role: row.role,
  status: row.status,
  theme_pref: row.theme_pref,
  weekly_goal: row.weekly_goal,
  created_at: row.created_at,
});

module.exports = { createShared, publicUser, USER_COLUMNS, NON_STUDY };
