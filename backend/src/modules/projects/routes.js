'use strict';
const { ok, created, noContent } = require('../../core/http');
const { E } = require('../../core/errors');
const { parse, parseId, parsePagination, paged, buildSet, z } = require('../../core/validate');

const title = z.string({ required_error: 'Title is required' }).trim().min(1, 'Title is required').max(200);
const schemas = {
  create: z.object({ title, course_name: z.string().trim().max(120).optional() }),
  update: z.object({
    title: title.optional(),
    course_name: z.string().trim().max(120).nullable().optional(),
    outline: z.union([z.record(z.any()), z.array(z.any())]).nullable().optional(),
    report_draft: z.string().max(100_000).nullable().optional(),
  }).refine((v) => Object.keys(v).length > 0, 'Send at least one field to update'),
};
const COLUMNS = 'project_id, title, course_name, ideas, outline, report_draft, created_at';

module.exports = function projectRoutes(router, { db, shared, auth }) {
  // POST /api/projects : create a project record (ideas / outline / draft by AI: Week 08)
  router.post('/api/projects', auth, async (ctx) => {
    const input = parse(schemas.create, ctx.body);
    const project = await db.transaction(async (q) => {
      const row = (await q(
        `INSERT INTO projects (user_id, title, course_name) VALUES ($1, $2, $3) RETURNING ${COLUMNS}`,
        [ctx.user.id, input.title, input.course_name ?? null])).rows[0];
      await shared.logActivity(q, ctx.user.id, 'project_created', row.project_id);
      return row;
    });
    return created(project);
  });

  router.get('/api/projects', auth, async (ctx) => {
    const pg = parsePagination(ctx.query);
    const [rows, total] = await Promise.all([
      db.query(`SELECT project_id, title, course_name, created_at FROM projects WHERE user_id = $1
                 ORDER BY created_at DESC LIMIT $2 OFFSET $3`, [ctx.user.id, pg.limit, pg.offset]),
      db.query('SELECT count(*) AS n FROM projects WHERE user_id = $1', [ctx.user.id]),
    ]);
    return ok(paged(rows.rows, total.rows[0].n, pg));
  });

  router.get('/api/projects/:id', auth, async (ctx) => {
    const { rows } = await db.query(`SELECT ${COLUMNS} FROM projects WHERE project_id = $1 AND user_id = $2`,
      [parseId(ctx.params.id), ctx.user.id]);
    if (!rows[0]) throw E.notFound('Project');
    return ok(rows[0]);
  });

  router.put('/api/projects/:id', auth, async (ctx) => {
    const fields = parse(schemas.update, ctx.body);
    if (fields.outline !== undefined && fields.outline !== null) fields.outline = JSON.stringify(fields.outline);
    const set = buildSet(fields, 3);
    const { rows } = await db.query(
      `UPDATE projects SET ${set.clause} WHERE project_id = $1 AND user_id = $2 RETURNING ${COLUMNS}`,
      [parseId(ctx.params.id), ctx.user.id, ...set.values]);
    if (!rows[0]) throw E.notFound('Project');
    return ok(rows[0]);
  });

  router.delete('/api/projects/:id', auth, async (ctx) => {
    const { rowCount } = await db.query('DELETE FROM projects WHERE project_id = $1 AND user_id = $2',
      [parseId(ctx.params.id), ctx.user.id]);
    if (!rowCount) throw E.notFound('Project');
    return noContent();
  });
};
