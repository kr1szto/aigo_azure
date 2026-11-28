import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { createApp } from '../server/app.ts';
import { MemoryStore } from '../server/store.ts';
import { seed } from '../server/seed.ts';
import type { AppConfig } from '../server/auth.ts';
async function harness(fn: (url: string, store: MemoryStore) => Promise<void>) {
  const store = new MemoryStore(await seed());
  const c: AppConfig = { mode: 'demo', host: '127.0.0.1', port: 0, workspaceId: 'test' };
  const server = createServer(createApp(store, c));
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  c.port = (server.address() as any).port;
  try {
    await fn('http://127.0.0.1:' + c.port, store);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((e) => (e ? reject(e) : resolve())));
  }
}
async function send(
  url: string,
  route: string,
  body?: any,
  options: {
    role?: string;
    revision?: number;
    key?: string;
    method?: string;
    origin?: string;
  } = {},
) {
  return fetch(url + '/api/v1/' + route, {
    method: options.method ?? (body === undefined ? 'GET' : 'POST'),
    headers: {
      'Content-Type': 'application/json',
      'X-Demo-Role': options.role ?? 'editor',
      'If-Match': `"r${options.revision ?? 0}"`,
      'Idempotency-Key': options.key ?? randomUUID(),
      ...(options.origin ? { Origin: options.origin } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}
test('auditor can read but cannot edit, configure columns or replay an editor mutation', async () =>
  harness(async (url, store) => {
    assert.equal((await send(url, 'registry/records', undefined, { role: 'auditor' })).status, 200);
    const body = { label: 'Test', type: 'TEXT', reason: 'Add field' };
    const key = randomUUID();
    assert.equal((await send(url, 'fields', body, { key })).status, 200);
    assert.equal(
      (await send(url, 'fields', body, { role: 'auditor', key, revision: 1 })).status,
      403,
    );
    assert.equal((await store.load()).fields.length, 10);
  }));
test('write rejects missing or stale revisions without changing history', async () =>
  harness(async (url, store) => {
    const missing = await fetch(url + '/api/v1/fields', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': randomUUID() },
      body: JSON.stringify({ label: 'X', type: 'TEXT', reason: 'Test' }),
    });
    assert.equal(missing.status, 428);
    const stale = await send(
      url,
      'fields',
      { label: 'X', type: 'TEXT', reason: 'Test' },
      { revision: 99 },
    );
    assert.equal(stale.status, 409);
    assert.equal(store.state.audit.length, 0);
  }));
test('cross-origin loopback writes are refused', async () =>
  harness(async (url, store) => {
    const r = await send(
      url,
      'fields',
      { label: 'X', type: 'TEXT', reason: 'Test' },
      { origin: 'https://untrusted.example.org' },
    );
    assert.equal(r.status, 403);
    assert.equal(store.state.revision, 0);
  }));
test('malformed JSON returns a safe 400 envelope', async () =>
  harness(async (url) => {
    const r = await fetch(url + '/api/v1/fields', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{not json',
    });
    assert.equal(r.status, 400);
    const p = await r.json();
    assert.equal(p.code, 'INVALID_JSON');
    assert.equal(p.stack, undefined);
  }));
test('idempotent replay preserves result and conflicting body is rejected', async () =>
  harness(async (url, store) => {
    const key = randomUUID(),
      body = { label: 'Added', type: 'TEXT', reason: 'Test' };
    const first = await send(url, 'fields', body, { key });
    const a = await first.json();
    const repeat = await send(url, 'fields', body, { key });
    assert.deepEqual(await repeat.json(), a);
    assert.equal((await send(url, 'fields', { ...body, label: 'Different' }, { key })).status, 409);
    assert.equal(store.state.revision, 1);
    assert.equal(store.state.audit.length, 1);
  }));
test('record editing, column rename/archive/restore and export preserve identities', async () =>
  harness(async (url, store) => {
    const s = store.state,
      r = s.records[0],
      field = s.fields.find((f) => !f.system)!;
    const edited = await send(
      url,
      'registry/records/' + r.aiId,
      { values: { [field.id]: 0 }, recordRevision: 1, reason: 'Test zero' },
      { method: 'PATCH' },
    );
    assert.equal(edited.status, 200);
    assert.equal((await edited.json()).data.customValues[field.id], 0);
    for (const patch of [{ label: 'Renamed impact' }, { archived: true }, { archived: false }]) {
      const response = await send(
        url,
        'fields/' + field.id,
        { ...patch, reason: 'Column maintenance' },
        { method: 'PATCH', revision: store.state.revision },
      );
      assert.equal(response.status, 200);
    }
    assert.equal(store.state.fields.find((f) => f.id === field.id)!.label, 'Renamed impact');
    const exported = await send(url, 'exports/registry');
    assert.equal(exported.status, 200);
    const data = (await exported.json()).data;
    assert.equal(data.records[0].customValues[field.id], 0);
    assert.equal(data.audit.length, 4);
  }));
test('preview, asynchronous commit, replay and job authorization work end to end', async () =>
  harness(async (url, store) => {
    const mappings = [
      {
        sourceHeader: 'ID',
        action: 'EXISTING',
        fieldId: store.state.fields[0].id,
        blankPolicy: 'KEEP_EXISTING',
      },
      {
        sourceHeader: 'Name',
        action: 'EXISTING',
        fieldId: store.state.fields[1].id,
        blankPolicy: 'KEEP_EXISTING',
      },
    ];
    const inspected = await send(url, 'imports/inspect', {
      csvText: 'ID;Name\nAI-042;Updated from CSV',
    });
    assert.equal((await inspected.json()).data.delimiter, ';');
    const p = await send(url, 'imports/preview', {
      csvText: 'ID;Name\nAI-042;Updated from CSV',
      mappings,
    });
    const preview = (await p.json()).data;
    assert.equal(preview.errors.length, 0);
    const key = randomUUID(),
      body = { previewId: preview.id, reason: 'Import test' };
    const commit = await send(url, 'imports/commit', body, { key });
    assert.equal(commit.status, 202);
    const job = (await commit.json()).data;
    const replay = await send(url, 'imports/commit', body, { key });
    assert.equal(replay.status, 202);
    assert.equal((await replay.json()).data.jobId, job.jobId);
    for (let i = 0; i < 30; i++) {
      const poll = await send(url, 'jobs/' + job.jobId);
      if ((await poll.json()).data.status === 'SUCCEEDED') break;
      await new Promise((r) => setTimeout(r, 10));
    }
    assert.equal(store.state.records[0].name, 'Updated from CSV');
    assert.equal(store.state.revision, 1);
    assert.equal(
      (await send(url, 'jobs/' + job.jobId, undefined, { role: 'auditor' })).status,
      404,
    );
  }));
test('new entries reserve a generated permanent AI ID and cannot change type silently', async () =>
  harness(async (url, store) => {
    const s = store.state;
    const values = Object.fromEntries(
      [
        ['name', 'New fictional assistant'],
        ['purpose', 'Exercise the registry creation workflow'],
        ['businessArea', 'Test'],
        ['businessOwner', 'test-owner@example.org'],
        ['recordType', 'AI_SYSTEM'],
      ].map(([key, value]) => [s.fields.find((f) => f.semanticKey === key)!.id, value]),
    );
    const created = await send(url, 'registry/records', {
      values,
      reason: 'Create a fictional test entry',
    });
    assert.equal(created.status, 201);
    const r = (await created.json()).data;
    assert.match(r.aiId, /^AI-[A-F0-9]{12}$/);
    const changed = await send(
      url,
      'registry/records/' + r.aiId,
      {
        values: { [s.fields.find((f) => f.semanticKey === 'recordType')!.id]: 'AI_TOOL' },
        recordRevision: 1,
        reason: 'Attempt type conversion',
      },
      { method: 'PATCH', revision: 1 },
    );
    assert.equal(changed.status, 422);
    assert.equal(store.state.records.at(-1)!.recordType, 'AI_SYSTEM');
  }));
