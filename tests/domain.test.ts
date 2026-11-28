import test from 'node:test';
import assert from 'node:assert/strict';
import {
  inspectCsv,
  newField,
  validateValue,
  appendEvent,
  validateChain,
} from '../server/domain.ts';
import type { State } from '../shared/model.ts';

test('CSV supports BOM, quoted delimiters and multiline values', () => {
  const parsed = inspectCsv('\uFEFFID;Name\r\nA;"Hello;\nworld"\r\n');
  assert.deepEqual(parsed.headers, ['ID', 'Name']);
  assert.equal(parsed.rows[0].Name, 'Hello;\nworld');
  assert.equal(parsed.delimiter, ';');
});

test('duplicate headers and malformed CSV are rejected', () => {
  assert.throws(() => inspectCsv('ID,id\nA,B'));
  assert.throws(() => inspectCsv('ID,Name\nA,"unterminated'));
  assert.throws(() => inspectCsv('ID,Name\nA,B,C'));
});

test('zero, false and exact decimal strings retain their values', () => {
  const integer = newField([], { label: 'N', type: 'INTEGER' });
  const boolean = newField([], { label: 'B', type: 'BOOLEAN' });
  const decimal = newField([], { label: 'D', type: 'DECIMAL' });
  assert.equal(validateValue('0', integer), 0);
  assert.equal(validateValue(false, boolean), false);
  assert.equal(validateValue('0.000000000001', decimal), '0.000000000001');
  assert.throws(() => validateValue('9007199254740992', integer));
  assert.throws(() => validateValue('1e6', decimal));
  assert.throws(() => validateValue('0.0000000000001', decimal));
});

test('invalid dates, credentialed URLs and unknown choices are rejected', () => {
  const date = newField([], { label: 'D', type: 'DATE' });
  assert.throws(() => validateValue('2026-02-30', date));
  assert.equal(validateValue('2028-02-29', date), '2028-02-29');
  const url = newField([], { label: 'U', type: 'URL' });
  assert.throws(() => validateValue('javascript:alert(1)', url));
  assert.throws(() => validateValue('https://name:secret@example.org', url));
  const choice = newField([], {
    label: 'C',
    type: 'SINGLE_CHOICE',
    options: [{ id: 'input-id', label: 'One', archived: false }],
  });
  assert.throws(() => validateValue('One', choice));
  assert.equal(validateValue(choice.options![0].id, choice), choice.options![0].id);
});

test('audit hash chain detects content changes', () => {
  const state: State = {
    revision: 0,
    schemaRevision: 1,
    fields: [],
    records: [],
    profiles: [],
    audit: [],
  };
  const actor = { id: 'test-actor', label: 'Test actor', permissions: [] };
  const first = appendEvent(state, actor, 'CHANGED', 'Verify audit linkage', [], []);
  state.audit.push(first);
  state.revision = 1;
  const second = appendEvent(state, actor, 'CHANGED', 'Verify next event', [], []);
  assert.ok(validateChain([first, second]));
  second.reason = 'Changed';
  assert.equal(validateChain([first, second]), false);
});
