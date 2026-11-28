import test from 'node:test';
import assert from 'node:assert/strict';
import { DataverseClient, DataverseStore } from '../server/dataverse.ts';
import { appendEvent } from '../server/domain.ts';
import type { State } from '../shared/model.ts';
import { tables } from '../dataverse/schema.ts';
const credential = { getToken: async () => ({ token: 'mock-token-for-test-only' }) };
const org = 'https://example.crm4.dynamics.com';
test('Dataverse client rejects arbitrary, credentialed and non-HTTPS endpoints', () => {
  for (const url of [
    'http://example.crm4.dynamics.com',
    'https://example.org',
    'https://example.crm4.dynamics.com.evil.org',
    'https://name:secret@example.crm4.dynamics.com',
    'https://example.crm4.dynamics.com/api',
  ])
    assert.throws(() => new DataverseClient(url, credential));
});
test('Dataverse refuses foreign paging URLs before obtaining a token', async () => {
  let calls = 0;
  const client = new DataverseClient(org, {
    getToken: async () => {
      calls++;
      return { token: 'test' };
    },
  });
  await assert.rejects(() => client.request('https://evil.org/api/data/v9.2/accounts'));
  assert.equal(calls, 0);
});
test('Dataverse create is insert-only with no silent upsert', async () => {
  const calls: any[] = [];
  const client = new DataverseClient(org, credential, async (url, opts) => {
    calls.push({ url: String(url), opts });
    return String(url).includes('EntityDefinitions')
      ? Response.json({ EntitySetName: 'aigo_publications' })
      : new Response(null, { status: 204 });
  });
  await client.create('aigo_publication', '00000000-0000-4000-8000-000000000001', {
    aigo_name: 'P',
  });
  assert.equal(calls[1].opts.method, 'PATCH');
  assert.equal(calls[1].opts.headers['If-None-Match'], '*');
  assert.equal(calls[1].opts.headers.Authorization, 'Bearer mock-token-for-test-only');
});
test('atomic changeset uses CRLF and per-operation concurrency headers', async () => {
  let sent: any;
  const client = new DataverseClient(org, credential, async (_url, opts) => {
    sent = opts;
    return new Response('HTTP/1.1 201 Created\r\n\r\nHTTP/1.1 204 No Content\r\n', {
      headers: { 'Content-Type': 'multipart/mixed; boundary=response' },
    });
  });
  await client.transaction([
    {
      method: 'PATCH',
      relative: 'aigo_auditevents(00000000-0000-4000-8000-000000000001)',
      headers: { 'If-None-Match': '*' },
      body: {},
    },
    {
      method: 'PATCH',
      relative: 'aigo_workspaces(00000000-0000-4000-8000-000000000002)',
      headers: { 'If-Match': 'W/"7"' },
      body: { aigo_revision: 2 },
    },
  ]);
  assert.ok(sent.body.includes('If-Match: W/"7"\r\n'));
  assert.ok(!sent.body.replaceAll('\r\n', '').includes('\n'));
  assert.ok(sent.headers['Content-Type'].includes('boundary=batch_'));
});
test('outer batch success cannot hide a failed or missing inner operation', async () => {
  for (const body of [
    'HTTP/1.1 412 Precondition Failed\r\n',
    '--empty--\r\n',
    'HTTP/1.1 500 Internal Server Error\r\n',
  ]) {
    const client = new DataverseClient(
      org,
      credential,
      async () => new Response(body, { headers: { 'Content-Type': 'multipart/mixed' } }),
    );
    await assert.rejects(() =>
      client.transaction([
        {
          method: 'PATCH',
          relative: 'aigo_workspaces(00000000-0000-4000-8000-000000000002)',
          body: {},
        },
      ]),
    );
  }
});
test('staged Dataverse rows cannot publish when workspace CAS fails', async () => {
  const seen: any[] = [];
  const client = new DataverseClient(org, credential, async (url, opts) => {
    const value = String(url);
    seen.push({ url: value, opts });
    if (value.includes('EntityDefinitions')) {
      const name = value.match(/LogicalName='([^']+)'/)![1];
      return Response.json({ EntitySetName: name + 's' });
    }
    if (value.includes('aigo_workspaces('))
      return Response.json({ aigo_revision: 0, aigo_publicationid: null, '@odata.etag': 'W/"3"' });
    if (value.endsWith('$batch'))
      return new Response('HTTP/1.1 412 Precondition Failed\r\n', {
        headers: { 'Content-Type': 'multipart/mixed' },
      });
    return new Response(null, { status: 204 });
  });
  const store = new DataverseStore(client, '00000000-0000-4000-8000-000000000001');
  const s: State = {
    revision: 0,
    schemaRevision: 1,
    fields: [],
    profiles: [],
    audit: [],
    records: [
      {
        id: '00000000-0000-4000-8000-000000000002',
        aiId: 'AI-TEST',
        name: 'Transaction test',
        purpose: 'Verify rollback of a failed publication',
        businessArea: 'Testing',
        recordType: 'AI_SYSTEM',
        phase: 'DEFINE',
        businessOwner: { label: 'Test', objectId: null, resolution: 'UNRESOLVED' },
        productOwner: { label: '', objectId: null, resolution: 'UNRESOLVED' },
        technicalOwner: { label: '', objectId: null, resolution: 'UNRESOLVED' },
        customValues: {},
        revision: 1,
        updatedAt: '2026-11-28T00:00:00Z',
      },
    ],
  };
  await assert.rejects(
    () =>
      store.commit(
        s,
        0,
        appendEvent(
          s,
          { id: 'actor', label: 'Actor', permissions: [] },
          'TEST',
          'Atomicity check',
          [],
          [],
        ),
      ),
    (e: any) => e.code === 'REVISION_CONFLICT',
  );
  assert.equal(seen.filter((x) => x.url.includes('aigo_workspaces(')).length, 1);
  assert.ok(seen.some((x) => x.url.includes('aigo_recordversions(')));
  assert.ok(seen.some((x) => x.url.endsWith('$batch')));
});
test('schema declares concurrency and separate immutable publication tables', () => {
  assert.equal(tables.length, 4);
  for (const t of tables) {
    assert.equal(t.IsOptimisticConcurrencyEnabled, true);
    assert.equal(t.OwnershipType, 'OrganizationOwned');
    assert.ok(t.Attributes.some((a: any) => a.IsPrimaryName));
  }
});
