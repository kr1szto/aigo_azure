import express, { type Request, type Response, type NextFunction } from 'express';
import { randomUUID } from 'node:crypto';
import type { Actor, State, Preview, Mapping, Value } from '../shared/model.ts';
import type { Store } from './store.ts';
import type { AppConfig } from './auth.ts';
import { authenticator, authorize } from './auth.ts';
import {
  Problem,
  clone,
  newField,
  editRecord,
  inspectCsv,
  previewImport,
  applyPreview,
  appendEvent,
  saveProfile,
  hash,
  validateChain,
} from './domain.ts';
export function createApp(store: Store, c: AppConfig) {
  const app = express();
  const authenticate = authenticator(c);
  const actors = new WeakMap<Request, Actor>();
  const previews = new Map<string, Preview>();
  const replays = new Map<
    string,
    {
      fingerprint: string;
      response?: unknown;
      status?: number;
      revision?: number;
      expiresAt: number;
    }
  >();
  const jobs = new Map<
    string,
    {
      id: string;
      actorId: string;
      status: string;
      result?: unknown;
      error?: { code: string; message: string };
      createdAt: string;
    }
  >();
  app.disable('x-powered-by');
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Frame-Options', 'DENY');
    next();
  });
  app.use('/api', (req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    if (
      c.mode === 'demo' &&
      !['127.0.0.1:' + c.port, 'localhost:' + c.port].includes(req.headers.host ?? '')
    )
      return next(new Problem(403, 'HOST_REFUSED', 'Demo requests must use the loopback origin.'));
    const origin = req.headers.origin;
    if (origin && origin !== (c.mode === 'demo' ? `http://${req.headers.host}` : c.appOrigin))
      return next(new Problem(403, 'ORIGIN_REFUSED', 'Cross-origin API requests are refused.'));
    if (req.headers['sec-fetch-site'] === 'cross-site')
      return next(new Problem(403, 'ORIGIN_REFUSED', 'Cross-site requests are refused.'));
    next();
  });
  app.use('/api', express.json({ limit: '12mb' }));
  app.get('/health/live', (_req, res) => res.json({ status: 'alive' }));
  app.get('/api/v1/runtime', (_req, res) =>
    res.json({
      mode: c.mode,
      storage: c.mode === 'demo' ? 'Local demonstration file' : 'Microsoft Dataverse',
      workspaceId: c.workspaceId,
      authentication: c.mode === 'demo' ? 'DEMONSTRATION_ONLY' : 'ENTRA',
      tenantId: c.tenantId,
      browserClientId: c.browserClientId,
      apiScope: c.apiScope,
      notice:
        c.mode === 'demo'
          ? 'Demonstration data only. No Dataverse environment or live providers connected.'
          : 'Dataverse configuration present. Production qualification remains pending.',
    }),
  );
  app.use('/api', async (req, _res, next) => {
    try {
      actors.set(req, await authenticate(req.headers));
      next();
    } catch (e) {
      next(e);
    }
  });
  const actor = (req: Request) => actors.get(req)!;
  const guard = (permission: string) => (req: Request, _res: Response, next: NextFunction) => {
    try {
      authorize(actor(req), permission);
      next();
    } catch (e) {
      next(e);
    }
  };
  const response = (res: Response, data: unknown, state?: State, status = 200) => {
    if (state) res.setHeader('ETag', `"r${state.revision}"`);
    res
      .status(status)
      .json({
        data,
        meta: {
          mode: c.mode,
          registryRevision: state?.revision,
          generatedAt: new Date().toISOString(),
          coverage: 'REGISTRY_ONLY',
          warnings: c.mode === 'demo' ? ['DEMONSTRATION_DATA'] : [],
        },
      });
  };
  const revision = (req: Request) => {
    const match = req.headers['if-match']?.match(/^"r(\d+)"$/);
    if (!match)
      throw new Problem(
        428,
        'PRECONDITION_REQUIRED',
        'Reload the registry and submit its If-Match revision.',
      );
    return Number(match[1]);
  };
  const check = (req: Request, state: State) => {
    if (revision(req) !== state.revision)
      throw new Problem(409, 'REVISION_CONFLICT', 'The registry changed. Reload before saving.');
  };
  const replay = async (
    req: Request,
    res: Response,
    fn: () => Promise<{ data: unknown; state?: State; status?: number }>,
  ) => {
    for (const [key, item] of replays) if (item.expiresAt < Date.now()) replays.delete(key);
    if (replays.size > 10000)
      throw new Problem(429, 'REPLAY_CAPACITY', 'Too many pending operations. Retry later.');
    const key = req.headers['idempotency-key'];
    if (typeof key !== 'string' || key.length < 8 || key.length > 80)
      throw new Problem(
        422,
        'IDEMPOTENCY_REQUIRED',
        'Supply an Idempotency-Key of 8–80 characters.',
      );
    const scope = actor(req).id + '|' + req.method + '|' + req.path + '|' + key;
    const fingerprint = hash(req.body);
    const previous = replays.get(scope);
    if (previous) {
      if (previous.fingerprint !== fingerprint)
        throw new Problem(
          409,
          'IDEMPOTENCY_CONFLICT',
          'This replay key was used with a different request.',
        );
      if (previous.response) {
        if (previous.revision !== undefined) res.setHeader('ETag', `"r${previous.revision}"`);
        return res.status(previous.status ?? 200).json(previous.response);
      }
      throw new Problem(409, 'REQUEST_IN_PROGRESS', 'This operation is already in progress.');
    }
    const entry = { fingerprint, expiresAt: Date.now() + 86400000 } as {
      fingerprint: string;
      response?: unknown;
      status?: number;
      revision?: number;
      expiresAt: number;
    };
    replays.set(scope, entry);
    try {
      const result = await fn();
      const body = {
        data: result.data,
        meta: {
          mode: c.mode,
          registryRevision: result.state?.revision,
          generatedAt: new Date().toISOString(),
        },
      };
      entry.response = body;
      entry.status = result.status ?? 200;
      entry.revision = result.state?.revision;
      if (result.state) res.setHeader('ETag', `"r${result.state.revision}"`);
      res.status(result.status ?? 200).json(body);
    } catch (e) {
      replays.delete(scope);
      throw e;
    }
  };
  app.get('/api/v1/me', (req, res) => response(res, actor(req)));
  app.get('/api/v1/registry/records', guard('registry.read'), async (req, res) => {
    const state = await store.load();
    const search = String(req.query.search ?? '').toLowerCase();
    const include = req.query.includeRetired === 'true';
    const rows = state.records.filter(
      (r) =>
        (include || r.phase !== 'RETIRED') &&
        (!search ||
          [r.aiId, r.name, r.purpose, r.businessArea, r.businessOwner.label].some((v) =>
            v.toLowerCase().includes(search),
          )),
    );
    response(
      res,
      {
        records: rows,
        fields: state.fields,
        profiles: state.profiles,
        schemaRevision: state.schemaRevision,
        counts: {
          all: state.records.length,
          retired: state.records.filter((r) => r.phase === 'RETIRED').length,
        },
      },
      state,
    );
  });
  app.get('/api/v1/registry/records/:aiId', guard('registry.read'), async (req, res) => {
    const state = await store.load();
    const row = state.records.find((r) => r.aiId === req.params.aiId);
    if (!row) throw new Problem(404, 'NOT_FOUND', 'Record not found.');
    response(res, row, state);
  });
  app.post('/api/v1/registry/records', guard('registry.write'), async (req, res) =>
    replay(req, res, async () => {
      const state = await store.load();
      check(req, state);
      const { record, changes } = editRecord(state, null, req.body.values ?? {});
      const next = clone(state);
      next.records.push(record);
      const event = appendEvent(
        state,
        actor(req),
        'REGISTERED',
        req.body.reason,
        [record.aiId],
        changes,
      );
      return { data: record, state: await store.commit(next, state.revision, event), status: 201 };
    }),
  );
  app.patch('/api/v1/registry/records/:aiId', guard('registry.write'), async (req, res) =>
    replay(req, res, async () => {
      const state = await store.load();
      check(req, state);
      const { record, changes } = editRecord(
        state,
        String(req.params.aiId),
        req.body.values ?? {},
        req.body.recordRevision,
      );
      const next = clone(state);
      next.records[next.records.findIndex((r) => r.aiId === record.aiId)] = record;
      const event = appendEvent(
        state,
        actor(req),
        'REGISTRY_CHANGED',
        req.body.reason,
        [record.aiId],
        changes,
      );
      return { data: record, state: await store.commit(next, state.revision, event) };
    }),
  );
  app.post('/api/v1/registry/records/:aiId/retirement', guard('registry.write'), async (req, res) =>
    replay(req, res, async () => {
      const state = await store.load();
      check(req, state);
      const next = clone(state);
      const record = next.records.find((r) => r.aiId === req.params.aiId);
      if (!record) throw new Problem(404, 'NOT_FOUND', 'Record not found.');
      if (c.mode !== 'demo')
        throw new Problem(
          409,
          'RETIREMENT_EVIDENCE_REQUIRED',
          'Live retirement is unavailable until technical disposition and governance gates are implemented.',
        );
      const before = record.phase;
      record.phase = req.body.restore ? 'DEFINE' : 'RETIRED';
      record.revision++;
      record.updatedAt = new Date().toISOString();
      return {
        data: record,
        state: await store.commit(
          next,
          state.revision,
          appendEvent(
            state,
            actor(req),
            req.body.restore ? 'RESTORED' : 'RETIRED',
            req.body.reason,
            [record.aiId],
            [{ aiId: record.aiId, field: 'phase', before, after: record.phase }],
          ),
        ),
      };
    }),
  );
  app.post('/api/v1/fields', guard('schema.manage'), async (req, res) =>
    replay(req, res, async () => {
      const state = await store.load();
      check(req, state);
      const field = newField(state.fields, req.body);
      const next = clone(state);
      next.fields.push(field);
      next.schemaRevision++;
      return {
        data: field,
        state: await store.commit(
          next,
          state.revision,
          appendEvent(
            state,
            actor(req),
            'COLUMN_CREATED',
            req.body.reason,
            [],
            [{ field: field.id, before: null, after: field }],
          ),
        ),
      };
    }),
  );
  app.patch('/api/v1/fields/:id', guard('schema.manage'), async (req, res) =>
    replay(req, res, async () => {
      const state = await store.load();
      check(req, state);
      const next = clone(state);
      const field = next.fields.find((f) => f.id === req.params.id);
      if (!field) throw new Problem(404, 'NOT_FOUND', 'Column not found.');
      const before = clone(field);
      if (req.body.type && req.body.type !== field.type)
        throw new Problem(
          422,
          'CONVERSION_REQUIRED',
          'Column type changes require a separate validated conversion workflow.',
        );
      if (req.body.archived && field.system)
        throw new Problem(422, 'SYSTEM_COLUMN', 'System columns cannot be archived.');
      if (typeof req.body.label === 'string') {
        const label = req.body.label.trim();
        if (
          !label ||
          label.length > 120 ||
          next.fields.some(
            (f) =>
              f.id !== field.id && !f.archived && f.label.toLowerCase() === label.toLowerCase(),
          )
        )
          throw new Problem(
            422,
            'INVALID_LABEL',
            'Enter a unique column label of 1–120 characters.',
          );
        field.label = label;
      }
      if (typeof req.body.visible === 'boolean') field.visible = req.body.visible;
      if (typeof req.body.archived === 'boolean') field.archived = req.body.archived;
      if (req.body.move) {
        const i = next.fields.indexOf(field),
          j = i + (req.body.move === 'UP' ? -1 : 1);
        if (j >= 0 && j < next.fields.length)
          [next.fields[i], next.fields[j]] = [next.fields[j], next.fields[i]];
      }
      next.schemaRevision++;
      return {
        data: field,
        state: await store.commit(
          next,
          state.revision,
          appendEvent(
            state,
            actor(req),
            'COLUMN_CHANGED',
            req.body.reason,
            [],
            [{ field: field.id, before, after: field }],
          ),
        ),
      };
    }),
  );
  app.post('/api/v1/imports/inspect', guard('registry.import'), (req, res) => {
    const csv = inspectCsv(req.body.csvText, req.body.delimiter);
    response(res, {
      headers: csv.headers,
      delimiter: csv.delimiter,
      rowCount: csv.rows.length,
      sample: csv.rows.slice(0, 3),
      distinctValues: Object.fromEntries(
        csv.headers.map((h) => [h, [...new Set(csv.rows.map((r) => r[h]))].slice(0, 50)]),
      ),
    });
  });
  app.post('/api/v1/imports/preview', guard('registry.import'), async (req, res) => {
    const state = await store.load();
    const mappings = req.body.mappings as Mapping[];
    if (mappings?.some((m) => m.action === 'CREATE')) authorize(actor(req), 'schema.manage');
    const preview = previewImport(
      state,
      actor(req).id,
      req.body.csvText,
      mappings,
      req.body.delimiter,
    );
    for (const [id, p] of previews)
      if (p.actorId === actor(req).id || Date.parse(p.expiresAt) < Date.now()) previews.delete(id);
    if (previews.size >= 10)
      throw new Problem(429, 'PREVIEW_CAPACITY', 'Import preview capacity reached. Retry later.');
    previews.set(preview.id, preview);
    const { nextRecords, nextFields, ...safe } = preview;
    response(res, safe, state);
  });
  app.post('/api/v1/imports/commit', guard('registry.import'), async (req, res) =>
    replay(req, res, async () => {
      if (c.mode === 'dataverse')
        throw new Problem(
          503,
          'DURABLE_IMPORT_WORKER_PENDING',
          'Live import publication requires the durable worker, which is not implemented in this foundation. Preview is available; no live registry changes were made.',
        );
      const state = await store.load();
      check(req, state);
      const preview = previews.get(req.body.previewId);
      if (!preview)
        throw new Problem(404, 'NOT_FOUND', 'Preview is unavailable. Create a fresh preview.');
      if (preview.counts.newFields) authorize(actor(req), 'schema.manage');
      const next = applyPreview(state, preview, actor(req).id);
      const event = appendEvent(
        state,
        actor(req),
        'CSV_IMPORTED',
        req.body.reason,
        preview.changes.filter((c) => c.operation !== 'UNCHANGED').map((c) => c.aiId),
        [
          {
            field: 'csvPublication',
            before: { revision: state.revision },
            after: {
              previewId: preview.id,
              counts: preview.counts,
              changesHash: hash(preview.changes),
            },
          },
        ],
      );
      const jobId = randomUUID();
      jobs.set(jobId, {
        id: jobId,
        actorId: actor(req).id,
        status: 'QUEUED',
        createdAt: new Date().toISOString(),
      });
      setImmediate(async () => {
        const job = jobs.get(jobId)!;
        job.status = 'RUNNING';
        try {
          authorize(actor(req), 'registry.import');
          const committed = await store.commit(next, state.revision, event);
          job.status = 'SUCCEEDED';
          job.result = { revision: committed.revision, counts: preview.counts };
          previews.delete(preview.id);
        } catch (e) {
          job.status = 'FAILED';
          job.error = {
            code: e instanceof Problem ? e.code : 'IMPORT_FAILED',
            message:
              e instanceof Problem ? e.message : 'Import failed. No publication was confirmed.',
          };
        }
      });
      return { data: { jobId, statusUri: '/api/v1/jobs/' + jobId }, status: 202 };
    }),
  );
  app.get('/api/v1/jobs/:id', guard('registry.read'), (req, res) => {
    const job = jobs.get(String(req.params.id));
    if (!job || job.actorId !== actor(req).id)
      throw new Problem(404, 'NOT_FOUND', 'Job not found.');
    authorize(actor(req), 'registry.import');
    response(res, job);
  });
  app.post('/api/v1/imports/profiles', guard('registry.import'), async (req, res) =>
    replay(req, res, async () => {
      const state = await store.load();
      check(req, state);
      const preview = previews.get(req.body.previewId);
      if (!preview || preview.actorId !== actor(req).id)
        throw new Problem(404, 'NOT_FOUND', 'Preview unavailable.');
      const next = clone(state);
      const profile = saveProfile(state, req.body.name, preview.mappings, preview.delimiter);
      const i = next.profiles.findIndex((p) => p.id === profile.id);
      if (i < 0) next.profiles.push(profile);
      else next.profiles[i] = profile;
      return {
        data: profile,
        state: await store.commit(
          next,
          state.revision,
          appendEvent(
            state,
            actor(req),
            'IMPORT_PROFILE_SAVED',
            req.body.reason,
            [],
            [{ field: 'profile', before: null, after: profile }],
          ),
        ),
      };
    }),
  );
  app.get('/api/v1/audit', guard('registry.read'), async (req, res) => {
    const state = await store.load();
    const aiId = String(req.query.aiId ?? '');
    response(
      res,
      {
        events: [...state.audit].reverse().filter((e) => !aiId || e.aiIds.includes(aiId)),
        integrity: validateChain(state.audit) ? 'VALID' : 'INVALID',
      },
      state,
    );
  });
  app.get('/api/v1/exports/registry', guard('registry.read'), async (_req, res) => {
    const state = await store.load();
    res.setHeader('Content-Disposition', 'attachment; filename="aigo-registry.json"');
    response(res, { format: 'AIGO_REGISTRY_FOUNDATION', ...state }, state);
  });
  app.use('/api', (_req, _res, next) =>
    next(new Problem(404, 'NOT_FOUND', 'API route not implemented.')),
  );
  app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const traceId = randomUUID();
    const problem =
      error instanceof Problem
        ? error
        : (error as any)?.type === 'entity.parse.failed'
          ? new Problem(400, 'INVALID_JSON', 'Request body is not valid JSON.')
          : new Problem(
              (error as any)?.status === 413 ? 413 : 500,
              (error as any)?.status === 413 ? 'BODY_LIMIT' : 'INTERNAL_ERROR',
              (error as any)?.status === 413
                ? 'Request exceeds the upload limit.'
                : 'Request failed. Check server diagnostics using the trace ID.',
            );
    if (problem.status >= 500) console.error(JSON.stringify({ traceId, code: problem.code }));
    res
      .status(problem.status)
      .type('application/problem+json')
      .json({
        type: 'https://aigo.example.org/problems/' + problem.code,
        title: problem.code,
        status: problem.status,
        code: problem.code,
        detail: problem.message,
        traceId,
      });
  });
  return app;
}
