import { randomUUID } from 'node:crypto';
import { DefaultAzureCredential } from '@azure/identity';
import type { Store } from './store.ts';
import type { State, AuditEvent, RecordRow } from '../shared/model.ts';
import { clone, hash, Problem, validateChain } from './domain.ts';
export interface TokenSource {
  getToken(scope: string): Promise<{ token: string } | null>;
}
export class DataverseClient {
  readonly root: string;
  private sets = new Map<string, string>();
  constructor(
    url: string,
    private credential: TokenSource = new DefaultAzureCredential(),
    private fetcher: typeof fetch = fetch,
  ) {
    const u = new URL(url);
    if (
      u.protocol !== 'https:' ||
      u.username ||
      u.password ||
      u.port ||
      u.search ||
      u.hash ||
      !/^([a-z0-9-]+)\.crm[0-9]*\.dynamics\.com$/.test(u.hostname) ||
      !['', '/'].includes(u.pathname)
    )
      throw new Error(
        'DATAVERSE_URL must be an approved commercial Dataverse HTTPS organization URL.',
      );
    this.root = u.origin;
  }
  async request(relative: string, options: RequestInit = {}): Promise<any> {
    const url = new URL(relative, this.root + '/api/data/v9.2/');
    if (url.origin !== this.root || !url.pathname.startsWith('/api/data/v9.2/'))
      throw new Problem(
        502,
        'UNSAFE_DATAVERSE_URL',
        'Dataverse returned an unexpected paging location.',
      );
    const credential = await this.credential.getToken(this.root + '/.default');
    if (!credential)
      throw new Problem(503, 'DATAVERSE_AUTH', 'Dataverse identity is not configured.');
    const response = await this.fetcher(url, {
      ...options,
      redirect: 'error',
      signal: AbortSignal.timeout(60000),
      headers: {
        'OData-Version': '4.0',
        'OData-MaxVersion': '4.0',
        Accept: 'application/json',
        'Content-Type': 'application/json',
        Authorization: 'Bearer ' + credential.token,
        ...options.headers,
      },
    });
    if (!response.ok) {
      if (response.status === 412)
        throw new Problem(
          409,
          'REVISION_CONFLICT',
          'The Dataverse registry changed. Reload before saving.',
        );
      if (response.status === 404)
        throw new Problem(
          503,
          'DATAVERSE_SETUP_REQUIRED',
          'Dataverse registry tables or workspace are not provisioned.',
        );
      if (response.status === 429)
        throw new Problem(
          503,
          'DATAVERSE_THROTTLED',
          'Dataverse is throttling requests. Retry later.',
        );
      throw new Problem(
        503,
        'DATAVERSE_REQUEST_FAILED',
        'Dataverse request failed (' +
          response.status +
          '). Check identity, role and schema configuration.',
      );
    }
    if (response.status === 204) return null;
    const contentType = response.headers.get('content-type') ?? '';
    return contentType.includes('application/json') ? response.json() : response.text();
  }
  async entitySet(logical: string): Promise<string> {
    if (!this.sets.has(logical)) {
      const result = await this.request(
        `EntityDefinitions(LogicalName='${logical}')?$select=EntitySetName`,
      );
      if (!/^[a-z0-9_]+$/.test(result.EntitySetName))
        throw new Problem(503, 'DATAVERSE_METADATA', 'Unexpected table metadata.');
      this.sets.set(logical, result.EntitySetName);
    }
    return this.sets.get(logical)!;
  }
  async rows(relative: string): Promise<any[]> {
    const all: any[] = [];
    let next: string | undefined = relative;
    let pages = 0;
    while (next) {
      if (++pages > 1000)
        throw new Problem(
          503,
          'DATAVERSE_PAGE_LIMIT',
          'Dataverse pagination exceeded the qualified limit.',
        );
      const page = await this.request(next);
      if (!Array.isArray(page.value))
        throw new Problem(503, 'DATAVERSE_RESPONSE', 'Invalid Dataverse collection response.');
      all.push(...page.value);
      next = page['@odata.nextLink'];
    }
    return all;
  }
  async create(logical: string, id: string, body: Record<string, unknown>): Promise<void> {
    const set = await this.entitySet(logical);
    await this.request(`${set}(${id})`, {
      method: 'PATCH',
      headers: { 'If-None-Match': '*' },
      body: JSON.stringify(body),
    });
  }
  async transaction(
    operations: {
      method: string;
      relative: string;
      headers?: Record<string, string>;
      body: unknown;
    }[],
  ): Promise<void> {
    if (!operations.length || operations.length > 1000)
      throw new Problem(422, 'BATCH_LIMIT', 'A Dataverse changeset requires 1–1000 operations.');
    const boundary = 'batch_' + randomUUID(),
      change = 'changeset_' + randomUUID();
    const lines = [`--${boundary}`, `Content-Type: multipart/mixed; boundary=${change}`, ''];
    operations.forEach((op, index) => {
      if (!/^[a-z0-9_]+\([a-f0-9-]+\)$/.test(op.relative)) throw new Error('Unsafe changeset path');
      lines.push(
        `--${change}`,
        'Content-Type: application/http',
        'Content-Transfer-Encoding: binary',
        `Content-ID: ${index + 1}`,
        '',
        `${op.method} /api/data/v9.2/${op.relative} HTTP/1.1`,
        'Content-Type: application/json',
        ...Object.entries(op.headers ?? {}).map(([k, v]) => `${k}: ${v}`),
        '',
        JSON.stringify(op.body),
      );
    });
    lines.push(`--${change}--`, `--${boundary}--`, '');
    const response = await this.request('$batch', {
      method: 'POST',
      headers: { 'Content-Type': `multipart/mixed; boundary=${boundary}` },
      body: lines.join('\r\n'),
    });
    if (typeof response !== 'string')
      throw new Problem(503, 'DATAVERSE_BATCH', 'Invalid Dataverse batch response.');
    const statuses = [...response.matchAll(/HTTP\/1\.[01] (\d{3})/g)].map((m) => Number(m[1]));
    if (statuses.includes(412))
      throw new Problem(
        409,
        'REVISION_CONFLICT',
        'The Dataverse registry changed. Create a fresh preview.',
      );
    if (statuses.length !== operations.length || statuses.some((s) => s < 200 || s >= 300))
      throw new Problem(
        503,
        'DATAVERSE_BATCH',
        'Dataverse did not confirm every atomic publication operation.',
      );
  }
}
interface Manifest {
  revision: number;
  schemaRevision: number;
  fields: State['fields'];
  profiles: State['profiles'];
  recordVersions: Record<string, string>;
  recordHashes: Record<string, string>;
}
const payload = (value: unknown) => {
  const result = JSON.stringify(value);
  if (result.length > 1000000)
    throw new Problem(
      413,
      'DATAVERSE_PAYLOAD_LIMIT',
      'This publication exceeds the current Dataverse document limit. No changes were published.',
    );
  return result;
};
export class DataverseStore implements Store {
  constructor(
    private client: DataverseClient,
    private workspaceId: string,
  ) {
    if (!/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(workspaceId))
      throw new Error('AIGO_WORKSPACE_ID must be a UUID.');
  }
  private async head() {
    const set = await this.client.entitySet('aigo_workspace');
    const head = await this.client.request(
      `${set}(${this.workspaceId})?$select=aigo_revision,aigo_publicationid`,
    );
    if (!/^W\/"\d+"$/.test(head['@odata.etag'] ?? ''))
      throw new Problem(503, 'DATAVERSE_ETAG', 'Workspace concurrency token is missing.');
    return { set, head };
  }
  private async manifest(head: any): Promise<Manifest | null> {
    if (!head.aigo_publicationid) return null;
    const set = await this.client.entitySet('aigo_publication');
    const row = await this.client.request(
      `${set}(${head.aigo_publicationid})?$select=aigo_payload`,
    );
    return JSON.parse(row.aigo_payload);
  }
  async load(): Promise<State> {
    const { head } = await this.head();
    const manifest = await this.manifest(head);
    if (!manifest) {
      throw new Problem(
        503,
        'DATAVERSE_INITIALIZATION_REQUIRED',
        'Initialize an approved Dataverse registry publication before reading governance data.',
      );
    }
    if (manifest.revision !== head.aigo_revision)
      throw new Problem(
        503,
        'DATAVERSE_INTEGRITY',
        'Publication and workspace revisions disagree.',
      );
    const set = await this.client.entitySet('aigo_recordversion');
    const ids = Object.values(manifest.recordVersions);
    const records: RecordRow[] = [];
    for (let i = 0; i < ids.length; i += 100) {
      const filter = ids
        .slice(i, i + 100)
        .map((id) => `aigo_recordversionid eq ${id}`)
        .join(' or ');
      const rows = await this.client.rows(
        `${set}?$select=aigo_recordversionid,aigo_payload&$filter=${encodeURIComponent(filter)}`,
      );
      records.push(...rows.map((r) => JSON.parse(r.aigo_payload)));
    }
    if (records.length !== ids.length)
      throw new Problem(503, 'DATAVERSE_INTEGRITY', 'A committed record version is missing.');
    const auditSet = await this.client.entitySet('aigo_auditevent');
    const auditRows = await this.client.rows(
      `${auditSet}?$select=aigo_payload&$filter=${encodeURIComponent(`aigo_workspace eq '${this.workspaceId}' and aigo_revision le ${manifest.revision}`)}&$orderby=aigo_revision asc`,
    );
    const audit = auditRows.map((r) => JSON.parse(r.aigo_payload));
    if (!validateChain(audit))
      throw new Problem(503, 'AUDIT_INTEGRITY', 'Dataverse audit chain is inconsistent.');
    return {
      revision: manifest.revision,
      schemaRevision: manifest.schemaRevision,
      fields: manifest.fields,
      profiles: manifest.profiles,
      records,
      audit,
    };
  }
  async commit(next: State, expected: number, event: AuditEvent): Promise<State> {
    const { set, head } = await this.head();
    if (head.aigo_revision !== expected)
      throw new Problem(
        409,
        'REVISION_CONFLICT',
        'The Dataverse registry changed. Reload before saving.',
      );
    if (
      event.revision !== expected + 1 ||
      event.previousHash !== (next.audit.at(-1)?.entryHash ?? 'GENESIS') ||
      !validateChain([...next.audit, event])
    )
      throw new Problem(409, 'AUDIT_CONFLICT', 'Audit event does not match the publication.');
    const old = await this.manifest(head);
    const recordVersions = { ...(old?.recordVersions ?? {}) };
    const recordHashes = { ...(old?.recordHashes ?? {}) };
    for (const record of next.records) {
      // Immutable record ID + revision makes retries/staging reproducible; unchanged versions are reused.
      const key = record.aiId;
      const digest = hash(record);
      const unchanged = recordHashes[key] === digest;
      if (!unchanged) {
        const id = randomUUID();
        await this.client.create('aigo_recordversion', id, {
          aigo_name: key,
          aigo_workspace: this.workspaceId,
          aigo_payload: payload(record),
        });
        recordVersions[key] = id;
        recordHashes[key] = digest;
      }
    }
    const manifest: Manifest = {
      revision: expected + 1,
      schemaRevision: next.schemaRevision,
      fields: next.fields,
      profiles: next.profiles,
      recordVersions,
      recordHashes,
    };
    const publicationId = randomUUID();
    await this.client.create('aigo_publication', publicationId, {
      aigo_name: 'Registry publication ' + (expected + 1),
      aigo_workspace: this.workspaceId,
      aigo_payload: payload(manifest),
    });
    const auditSet = await this.client.entitySet('aigo_auditevent');
    await this.client.transaction([
      {
        method: 'PATCH',
        relative: `${auditSet}(${event.id})`,
        headers: { 'If-None-Match': '*' },
        body: {
          aigo_name: event.eventType,
          aigo_workspace: this.workspaceId,
          aigo_revision: expected + 1,
          aigo_payload: payload(event),
        },
      },
      {
        method: 'PATCH',
        relative: `${set}(${this.workspaceId})`,
        headers: { 'If-Match': head['@odata.etag'] },
        body: { aigo_revision: expected + 1, aigo_publicationid: publicationId },
      },
    ]);
    return { ...clone(next), revision: expected + 1, audit: [...next.audit, event] };
  }
}
