import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, mkdtemp, rm } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { seed } from '../server/seed.ts';
import {
  inspectCsv,
  previewImport,
  applyPreview,
  newField,
  validateValue,
  editRecord,
  appendEvent,
  validateChain,
  clone,
} from '../server/domain.ts';
import { DemoStore } from '../server/store.ts';
import { config } from '../server/auth.ts';
import type { Actor, Mapping, State, Field } from '../shared/model.ts';
const actor: Actor = { id: 'test-editor', label: 'Test editor', permissions: ['registry.write'] };
const sample = () => readFile('docs/aigo/core-spec/fixtures/initial-registry.csv', 'utf8');
function mappings(state: State): Mapping[] {
  const headers = [
    'AI Identifier',
    'Title',
    'Business purpose',
    'Process owner',
    'Product owner',
    'Technical owner',
    'Business area',
    'Type',
    'Impact score',
    'Unused note',
  ];
  return headers.map((h, i) => ({
    sourceHeader: h,
    action: i === 9 ? 'IGNORE' : 'EXISTING',
    ...(i === 9 ? {} : { fieldId: state.fields[i].id }),
    blankPolicy: 'KEEP_EXISTING',
    ...(i === 7
      ? {
          valueMappings: {
            'Use case': 'AI_SYSTEM',
            Tool: 'AI_TOOL',
            'Shared service': 'SHARED_AI_SERVICE',
          },
        }
      : {}),
  }));
}
test('CSV handles BOM, semicolon, quoted delimiters and multiline values', () => {
  const c = inspectCsv('\uFEFFID;Name\r\nA;"Hello;\nworld"\r\n');
  assert.deepEqual(c.headers, ['ID', 'Name']);
  assert.equal(c.rows[0].Name, 'Hello;\nworld');
  assert.equal(c.delimiter, ';');
});
test('duplicate headers and malformed CSV are rejected', () => {
  assert.throws(() => inspectCsv('ID,id\nA,B'));
  assert.throws(() => inspectCsv('ID,Name\nA,"unterminated'));
  assert.throws(() => inspectCsv('ID,Name\nA,B,C'));
});
test('sample registry preview is idempotent and never changes active state', async () => {
  const s = await seed();
  const original = clone(s);
  const p = previewImport(s, actor.id, await sample(), mappings(s));
  assert.equal(p.errors.length, 0);
  assert.equal(p.counts.unchanged, 4);
  assert.deepEqual(s, original);
  assert.equal(applyPreview(s, p, actor.id).records.length, 4);
});
test('case-normalized duplicate AI IDs block the whole publication', async () => {
  const s = await seed(),
    p = previewImport(
      s,
      actor.id,
      'AI Identifier;Title\nAI-042;First\nai-042;Second',
      mappings(s).slice(0, 2),
    );
  assert.ok(p.errors.some((e) => e.message.includes('Duplicate AI ID')));
  assert.throws(() => applyPreview(s, p, actor.id));
  assert.equal(s.records[0].name, 'Claims assistant');
});
test('new incomplete records fail validation and absent records survive', async () => {
  const s = await seed(),
    p = previewImport(
      s,
      actor.id,
      'AI Identifier;Title\nAI-999;Incomplete',
      mappings(s).slice(0, 2),
    );
  assert.ok(p.errors.length);
  assert.equal(p.counts.retained, 4);
  assert.throws(() => applyPreview(s, p, actor.id));
});
test('blank KEEP and explicit CLEAR policies differ', async () => {
  const s = await seed();
  let m = mappings(s).slice(0, 2);
  let p = previewImport(s, actor.id, 'AI Identifier;Title\nAI-042;', m);
  assert.equal(p.errors.length, 0);
  assert.equal(p.nextRecords[0].name, s.records[0].name);
  m = clone(m);
  m[1].blankPolicy = 'CLEAR_EXISTING';
  p = previewImport(s, actor.id, 'AI Identifier;Title\nAI-042;', m);
  assert.ok(p.errors.length);
  assert.throws(() => applyPreview(s, p, actor.id));
});
test('field and record revisions invalidate staged previews', async () => {
  const s = await seed(),
    p = previewImport(s, actor.id, await sample(), mappings(s));
  assert.throws(() => applyPreview({ ...s, revision: 1 }, p, actor.id));
  assert.throws(() => applyPreview({ ...s, schemaRevision: 2 }, p, actor.id));
  assert.throws(() => applyPreview(s, p, 'another-actor'));
  assert.throws(() => applyPreview(s, { ...p, expiresAt: '2000-01-01T00:00:00Z' }, actor.id));
});
test('new CSV column is staged and binds saved profiles to its stable field ID', async () => {
  const s = await seed();
  const m = mappings(s).slice(0, 2);
  m.push({
    sourceHeader: 'Business impact',
    action: 'CREATE',
    newField: { label: 'Business impact', type: 'INTEGER' },
    blankPolicy: 'KEEP_EXISTING',
  });
  const csv = 'AI Identifier;Title;Business impact\nAI-042;Claims assistant;0';
  s.profiles = [{ id: 'p', name: 'Reusable', revision: 1, mappings: clone(m), delimiter: ';' }];
  const p = previewImport(s, actor.id, csv, m);
  assert.equal(s.fields.length, 9);
  assert.equal(p.counts.newFields, 1);
  const next = applyPreview(s, p, actor.id);
  const field = next.fields.at(-1)!;
  assert.equal(next.records[0].customValues[field.id], 0);
  assert.equal(next.profiles[0].mappings[2].action, 'EXISTING');
  assert.equal(next.profiles[0].mappings[2].fieldId, field.id);
  assert.equal(next.profiles[0].revision, 2);
  assert.equal(previewImport(next, actor.id, csv, next.profiles[0].mappings).errors.length, 0);
});
test('zero, false and exact decimals survive typed validation', () => {
  const fields: Field[] = [];
  const integer = newField(fields, { label: 'N', type: 'INTEGER' }),
    boolean = newField(fields, { label: 'B', type: 'BOOLEAN' }),
    decimal = newField(fields, { label: 'D', type: 'DECIMAL' });
  assert.equal(validateValue('0', integer), 0);
  assert.equal(validateValue(false, boolean), false);
  assert.equal(validateValue('0.000000000001', decimal), '0.000000000001');
  assert.throws(() => validateValue('9007199254740992', integer));
  assert.throws(() => validateValue('1e6', decimal));
  assert.throws(() => validateValue('0.0000000000001', decimal));
});
test('invalid dates, unsafe URLs and inactive choices are rejected', () => {
  const date = newField([], { label: 'D', type: 'DATE' });
  assert.throws(() => validateValue('2026-02-30', date));
  assert.equal(validateValue('2028-02-29', date), '2028-02-29');
  const url = newField([], { label: 'U', type: 'URL' });
  assert.throws(() => validateValue('javascript:alert(1)', url));
  assert.throws(() => validateValue('https://name:secret@example.org', url));
  const choice = newField([], {
    label: 'C',
    type: 'SINGLE_CHOICE',
    options: [{ id: 'ignored', label: 'One', archived: false }],
  });
  assert.throws(() => validateValue('One', choice));
  assert.equal(validateValue(choice.options![0].id, choice), choice.options![0].id);
});
test('duplicate mapped targets and archived fields are refused', async () => {
  const s = await seed(),
    m = mappings(s).slice(0, 2);
  m[1].fieldId = m[0].fieldId;
  assert.throws(() => previewImport(s, actor.id, 'AI Identifier;Title\nAI-042;A', m));
  const s2 = await seed();
  s2.fields[1].archived = true;
  assert.throws(() =>
    previewImport(s2, actor.id, 'AI Identifier;Title\nAI-042;A', mappings(s2).slice(0, 2)),
  );
});
test('AI ID stays immutable while edits retain record identity', async () => {
  const s = await seed(),
    r = s.records[0];
  const f = s.fields.find((f) => f.semanticKey === 'name')!;
  const result = editRecord(s, r.aiId, { [f.id]: 'Renamed' }, r.revision);
  assert.equal(result.record.id, r.id);
  assert.equal(result.record.aiId, r.aiId);
  assert.equal(result.record.revision, 2);
  assert.equal(s.records[0].name, 'Claims assistant');
  assert.throws(() => editRecord(s, r.aiId, { [s.fields[0].id]: 'AI-999' }, r.revision));
  assert.throws(() => editRecord(s, r.aiId, { [f.id]: 'Oops' }, 99));
});
test('audit chain detects tampering', async () => {
  const s = await seed();
  const first = appendEvent(s, actor, 'CHANGED', 'Test change', ['AI-042'], []);
  s.audit.push(first);
  s.revision = 1;
  const second = appendEvent(s, actor, 'CHANGED', 'Another change', ['AI-042'], []);
  assert.ok(validateChain([first, second]));
  second.reason = 'Tampered';
  assert.equal(validateChain([first, second]), false);
});
test('file store publishes once under concurrent writes and survives reopening', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'aigo-store-'));
  try {
    const file = path.join(dir, 'registry.json'),
      store = new DemoStore(file),
      s = await store.load();
    const event = appendEvent(s, actor, 'TEST', 'Concurrency test', [], []);
    const results = await Promise.allSettled([
      store.commit(s, 0, event),
      store.commit(s, 0, event),
    ]);
    assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
    const reopened = await new DemoStore(file).load();
    assert.equal(reopened.revision, 1);
    assert.equal(reopened.audit.length, 1);
    assert.ok(validateChain(reopened.audit));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
test('configuration refuses exposed demo and incomplete Dataverse configuration', () => {
  assert.throws(() => config({ AIGO_MODE: 'demo', HOST: '0.0.0.0' }));
  assert.throws(() => config({ AIGO_MODE: 'dataverse' }));
  assert.throws(() => config({ AIGO_MODE: 'postgres' }));
  assert.equal(config({}).mode, 'demo');
});
