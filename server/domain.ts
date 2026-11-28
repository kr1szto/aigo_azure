import { randomUUID, createHash } from 'node:crypto';
import { parse } from 'csv-parse/sync';
import {
  recordTypes,
  fieldTypes,
  type State,
  type Field,
  type RecordRow,
  type Mapping,
  type Preview,
  type Value,
  type Actor,
  type AuditEvent,
  type ImportProfile,
} from '../shared/model.ts';
export class Problem extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}
export const clone = <T>(v: T): T => structuredClone(v);
export const hash = (v: unknown) => createHash('sha256').update(JSON.stringify(v)).digest('hex');
const text = (v: unknown, max: number, required = false) => {
  if (typeof v !== 'string' || v.trim().length > max || (required && !v.trim()))
    throw new Problem(
      422,
      'INVALID_VALUE',
      `Expected ${required ? 'non-empty ' : ''}text up to ${max} characters.`,
    );
  return v.trim();
};
export const normalizeId = (v: unknown) => {
  const id = text(v, 48, true).toUpperCase();
  if (!/^[A-Z0-9][A-Z0-9._-]{0,47}$/.test(id))
    throw new Problem(
      422,
      'INVALID_AI_ID',
      'AI ID must contain 1–48 letters, digits, dots, underscores or hyphens.',
    );
  return id;
};
export function validateValue(value: Value, field: Field): Value {
  if (value === null || value === '') return null;
  switch (field.type) {
    case 'TEXT':
    case 'LONG_TEXT':
      return text(value, field.type === 'TEXT' ? 2000 : 20000);
    case 'INTEGER': {
      const n = typeof value === 'number' ? value : Number(value);
      if (!/^-?\d+$/.test(String(value)) || !Number.isSafeInteger(n))
        throw Error('Enter a safe whole number.');
      return n;
    }
    case 'DECIMAL':
      if (typeof value !== 'string' || !/^-?(0|[1-9]\d{0,29})(\.\d{1,12})?$/.test(value))
        throw Error('Enter a decimal with up to 12 places.');
      return value;
    case 'BOOLEAN':
      if (typeof value === 'boolean') return value;
      if (value === 'true') return true;
      if (value === 'false') return false;
      throw Error('Use true or false.');
    case 'DATE':
      if (
        typeof value !== 'string' ||
        !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
        !Number.isFinite(Date.parse(value + 'T00:00:00Z')) ||
        new Date(value + 'T00:00:00Z').toISOString().slice(0, 10) !== value
      )
        throw Error('Enter a valid YYYY-MM-DD date.');
      return value;
    case 'URL': {
      const u = new URL(String(value));
      if (!['http:', 'https:'].includes(u.protocol) || u.username || u.password)
        throw Error('Use an HTTP(S) URL without credentials.');
      return u.href;
    }
    case 'SINGLE_CHOICE':
      if (!field.options?.some((o) => !o.archived && o.id === value))
        throw Error('Select an active option.');
      return value;
    case 'MULTI_CHOICE':
      if (
        !Array.isArray(value) ||
        new Set(value).size !== value.length ||
        value.some((v) => !field.options?.some((o) => !o.archived && o.id === v))
      )
        throw Error('Select active, unique options.');
      return value;
  }
}
export function newField(fields: Field[], input: Partial<Field>): Field {
  const label = text(input.label, 120, true);
  if (fields.some((f) => !f.archived && f.label.toLowerCase() === label.toLowerCase()))
    throw new Problem(422, 'DUPLICATE_LABEL', 'A column with that label already exists.');
  if (!fieldTypes.includes(input.type!))
    throw new Problem(422, 'INVALID_FIELD_TYPE', 'Choose a supported column type.');
  const options = input.options?.map((o) => ({
    id: randomUUID(),
    label: text(o.label, 200, true),
    archived: false,
  }));
  if (
    ['SINGLE_CHOICE', 'MULTI_CHOICE'].includes(input.type!) &&
    (!options?.length || new Set(options.map((o) => o.label.toLowerCase())).size !== options.length)
  )
    throw new Problem(422, 'INVALID_OPTIONS', 'Choice fields require unique option labels.');
  return {
    id: randomUUID(),
    label,
    type: input.type!,
    system: false,
    semanticKey: null,
    archived: false,
    visible: true,
    ...(options ? { options } : {}),
  };
}
function freshRecord(aiId: string): RecordRow {
  return {
    id: randomUUID(),
    aiId,
    recordType: 'AI_SYSTEM',
    name: '',
    purpose: '',
    businessArea: '',
    phase: 'DEFINE',
    businessOwner: { label: '', objectId: null, resolution: 'UNRESOLVED' },
    productOwner: { label: '', objectId: null, resolution: 'UNRESOLVED' },
    technicalOwner: { label: '', objectId: null, resolution: 'UNRESOLVED' },
    customValues: {},
    revision: 0,
    updatedAt: new Date().toISOString(),
  };
}
export function setValue(record: RecordRow, field: Field, value: Value): void {
  const v = validateValue(value, field);
  if (field.system) {
    switch (field.semanticKey) {
      case 'aiId':
        record.aiId = normalizeId(v);
        break;
      case 'recordType':
        if (!recordTypes.includes(v as any))
          throw Error('Type must be AI_SYSTEM, AI_TOOL or SHARED_AI_SERVICE.');
        record.recordType = v as RecordRow['recordType'];
        break;
      case 'businessOwner':
      case 'productOwner':
      case 'technicalOwner':
        record[field.semanticKey] = {
          label: typeof v === 'string' ? v : '',
          objectId: null,
          resolution: 'UNRESOLVED',
        };
        break;
      case 'name':
      case 'purpose':
      case 'businessArea':
        record[field.semanticKey] = typeof v === 'string' ? v : '';
        break;
      default:
        throw Error('This system field cannot be changed.');
    }
  } else record.customValues[field.id] = v;
}
export function getValue(r: RecordRow, f: Field): Value {
  if (!f.system) return r.customValues[f.id] ?? null;
  const k = f.semanticKey;
  if (k === 'businessOwner' || k === 'productOwner' || k === 'technicalOwner') return r[k].label;
  return (r as any)[k!] ?? null;
}
export function validateRecord(r: RecordRow): void {
  normalizeId(r.aiId);
  text(r.name, 200, true);
  text(r.purpose, 6000, true);
  text(r.businessArea, 120, true);
  if (!r.businessOwner.label.trim()) throw Error('Business owner is required.');
  if (!recordTypes.includes(r.recordType)) throw Error('Choose a supported record type.');
}
export function editRecord(
  state: State,
  aiId: string | null,
  changes: Record<string, Value>,
  recordRevision?: number,
): { record: RecordRow; changes: AuditEvent['changes'] } {
  const previous = aiId ? state.records.find((r) => r.aiId === aiId) : undefined;
  if (aiId && !previous) throw new Problem(404, 'NOT_FOUND', 'Record not found.');
  if (previous && previous.revision !== recordRevision)
    throw new Problem(409, 'REVISION_CONFLICT', 'The record changed. Reload before saving.');
  const r = previous
    ? clone(previous)
    : freshRecord('AI-' + randomUUID().replaceAll('-', '').slice(0, 12).toUpperCase());
  const delta: AuditEvent['changes'] = [];
  for (const [fieldId, value] of Object.entries(changes)) {
    const field = state.fields.find((f) => f.id === fieldId && !f.archived);
    if (!field) throw new Problem(422, 'UNKNOWN_FIELD', 'A selected column is unavailable.');
    if (previous && field.semanticKey === 'aiId')
      throw new Problem(422, 'IMMUTABLE_AI_ID', 'AI ID is permanent.');
    if (previous && field.semanticKey === 'recordType' && value !== previous.recordType)
      throw new Problem(
        422,
        'TYPE_CONVERSION_REQUIRED',
        'Record type changes require a reviewed conversion workflow.',
      );
    const before = getValue(r, field);
    try {
      setValue(r, field, value);
    } catch (e) {
      throw new Problem(422, 'INVALID_VALUE', field.label + ': ' + (e as Error).message);
    }
    const after = getValue(r, field);
    if (JSON.stringify(before) !== JSON.stringify(after))
      delta.push({ aiId: r.aiId, field: field.id, before, after });
  }
  try {
    validateRecord(r);
  } catch (e) {
    throw new Problem(422, 'INVALID_RECORD', (e as Error).message);
  }
  if (!previous && state.records.some((x) => x.aiId === r.aiId))
    throw new Problem(409, 'DUPLICATE_AI_ID', 'This AI ID is already reserved.');
  r.revision = (previous?.revision ?? 0) + 1;
  r.updatedAt = new Date().toISOString();
  return { record: r, changes: delta };
}
export function inspectCsv(
  csvText: string,
  delimiter?: string,
): { headers: string[]; rows: Record<string, string>[]; delimiter: string } {
  if (typeof csvText !== 'string' || Buffer.byteLength(csvText) > 10 * 1024 * 1024)
    throw new Problem(413, 'FILE_LIMIT', 'Choose a CSV smaller than 10 MiB.');
  const d =
    delimiter ??
    [',', ';', '\t']
      .map((d) => ({
        d,
        n:
          csvText
            .replace(/^\uFEFF/, '')
            .split(/\r?\n/)[0]
            ?.split(d).length ?? 0,
      }))
      .sort((a, b) => b.n - a.n)[0].d;
  if (![',', ';', '\t'].includes(d))
    throw new Problem(422, 'INVALID_DELIMITER', 'Choose comma, semicolon or tab.');
  let parsed: string[][];
  try {
    parsed = parse(csvText, {
      bom: true,
      delimiter: d,
      skip_empty_lines: true,
      max_record_size: 1024 * 1024,
      relax_column_count: false,
    });
  } catch {
    throw new Problem(
      422,
      'CSV_PARSE',
      'CSV could not be parsed. Check quotes, delimiter and row widths.',
    );
  }
  if (parsed.length < 2)
    throw new Problem(422, 'EMPTY_CSV', 'CSV needs a header and at least one data row.');
  if (parsed.length > 20001)
    throw new Problem(413, 'ROW_LIMIT', 'CSV supports at most 20,000 rows.');
  const headers = parsed[0].map((h) => h.trim());
  if (
    headers.length > 200 ||
    headers.some((h) => !h || h.length > 200) ||
    new Set(headers.map((h) => h.toLowerCase())).size !== headers.length
  )
    throw new Problem(
      422,
      'CSV_HEADERS',
      'Headers must be non-empty, unique and at most 200 characters. Maximum 200 columns.',
    );
  return {
    headers,
    delimiter: d,
    rows: parsed.slice(1).map((row) => Object.fromEntries(headers.map((h, i) => [h, row[i]]))),
  };
}
export function previewImport(
  state: State,
  actorId: string,
  csvText: string,
  mappings: Mapping[],
  delimiter?: string,
): Preview {
  const csv = inspectCsv(csvText, delimiter);
  if (
    !Array.isArray(mappings) ||
    mappings.length !== csv.headers.length ||
    new Set(mappings.map((m) => m.sourceHeader)).size !== mappings.length ||
    mappings.some((m) => !csv.headers.includes(m.sourceHeader))
  )
    throw new Problem(422, 'INVALID_MAPPING', 'Map or ignore every source header exactly once.');
  const fields = clone(state.fields);
  const errors: Preview['errors'] = [];
  const targets = new Map<string, Field>();
  const assigned = new Set<string>();
  for (const m of mappings) {
    if (
      !['EXISTING', 'CREATE', 'IGNORE'].includes(m.action) ||
      !['KEEP_EXISTING', 'CLEAR_EXISTING'].includes(m.blankPolicy)
    )
      throw new Problem(422, 'INVALID_MAPPING', 'Choose a valid action and blank policy.');
    if (m.action === 'IGNORE') {
      if (m.fieldId || m.newField)
        throw new Problem(422, 'INVALID_MAPPING', 'Ignored headers cannot have a destination.');
      continue;
    }
    let field: Field | undefined;
    if (m.action === 'CREATE') {
      if (m.fieldId || !m.newField)
        throw new Problem(
          422,
          'INVALID_MAPPING',
          'New columns require a label/type, without an existing ID.',
        );
      field = newField(fields, { ...m.newField });
      fields.push(field);
    } else {
      if (m.newField || !m.fieldId)
        throw new Problem(422, 'INVALID_MAPPING', 'Select an existing field.');
      field = fields.find((f) => f.id === m.fieldId && !f.archived);
    }
    if (!field) throw new Problem(422, 'UNKNOWN_FIELD', 'A mapped field is unavailable.');
    if (assigned.has(field.id))
      throw new Problem(422, 'DUPLICATE_MAPPING', 'Two CSV columns cannot write the same field.');
    assigned.add(field.id);
    targets.set(m.sourceHeader, field);
  }
  if (![...targets.values()].some((f) => f.semanticKey === 'aiId'))
    throw new Problem(422, 'MISSING_AI_ID', 'Map a source column to AI ID.');
  const records = clone(state.records);
  const seen = new Set<string>();
  const changes: Preview['changes'] = [];
  let added = 0,
    updated = 0,
    unchanged = 0;
  for (const [index, row] of csv.rows.entries()) {
    const error = (header: string | undefined, message: string) => {
      if (errors.length < 1000) errors.push({ row: index + 2, header, message });
    };
    const idHeader = [...targets].find(([, f]) => f.semanticKey === 'aiId')![0];
    let id: string;
    try {
      id = normalizeId(row[idHeader]);
    } catch (e) {
      error(idHeader, (e as Error).message);
      continue;
    }
    if (seen.has(id)) {
      error(idHeader, 'Duplicate AI ID ' + id + ' in this file.');
      continue;
    }
    seen.add(id);
    const existing = records.find((r) => r.aiId === id);
    const record = existing ? clone(existing) : freshRecord(id);
    const diff: Preview['changes'][number]['fields'] = [];
    for (const m of mappings) {
      const f = targets.get(m.sourceHeader);
      if (!f || f.semanticKey === 'aiId') continue;
      let raw: Value = row[m.sourceHeader].trim();
      if (raw === '' && m.blankPolicy === 'KEEP_EXISTING') continue;
      if (raw === '') raw = null;
      if (raw !== null && m.valueMappings && Object.hasOwn(m.valueMappings, String(raw)))
        raw = m.valueMappings[String(raw)];
      if (raw !== null && m.decimalSeparator === ',' && f.type === 'DECIMAL')
        raw = String(raw).replace(',', '.');
      if (raw !== null && m.dateFormat === 'DD/MM/YYYY' && f.type === 'DATE') {
        const parts = String(raw).match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
        raw = parts ? `${parts[3]}-${parts[2]}-${parts[1]}` : raw;
      }
      if (raw !== null && f.type === 'MULTI_CHOICE')
        raw = String(raw)
          .split('|')
          .map((v) => v.trim())
          .filter(Boolean);
      if (existing && f.semanticKey === 'recordType' && raw !== existing.recordType) {
        error(m.sourceHeader, 'Record type changes require a reviewed conversion workflow.');
        continue;
      }
      const before = getValue(record, f);
      try {
        setValue(record, f, raw);
        const after = getValue(record, f);
        if (JSON.stringify(before) !== JSON.stringify(after))
          diff.push({ field: f.id, before, after });
      } catch (e) {
        error(m.sourceHeader, f.label + ': ' + (e as Error).message);
      }
    }
    try {
      validateRecord(record);
    } catch (e) {
      error(undefined, (e as Error).message);
    }
    const operation = !existing ? 'CREATE' : diff.length ? 'UPDATE' : 'UNCHANGED';
    if (operation === 'CREATE') added++;
    else if (operation === 'UPDATE') updated++;
    else unchanged++;
    if (operation !== 'UNCHANGED') {
      record.revision = (existing?.revision ?? 0) + 1;
      record.updatedAt = new Date().toISOString();
      const i = records.findIndex((r) => r.aiId === id);
      if (i < 0) records.push(record);
      else records[i] = record;
    }
    changes.push({ aiId: id, operation, fields: diff });
  }
  const now = new Date();
  return {
    id: randomUUID(),
    actorId,
    baseRevision: state.revision,
    schemaRevision: state.schemaRevision,
    createdAt: now.toISOString(),
    expiresAt: new Date(now.getTime() + 86400000).toISOString(),
    errors,
    warnings: [
      'Imported owner labels remain unresolved until Entra validation is available. Product and technical owners are required before release.',
    ],
    counts: {
      new: added,
      updated,
      unchanged,
      retained: state.records.filter((r) => !seen.has(r.aiId)).length,
      newFields: fields.length - state.fields.length,
    },
    changes,
    nextRecords: records,
    nextFields: fields,
    mappings: clone(mappings),
    delimiter: csv.delimiter,
  };
}
export function applyPreview(state: State, p: Preview, actorId: string): State {
  if (p.actorId !== actorId) throw new Problem(404, 'NOT_FOUND', 'Preview not found.');
  if (Date.parse(p.expiresAt) < Date.now())
    throw new Problem(409, 'PREVIEW_EXPIRED', 'Preview expired. Create a new preview.');
  if (p.errors.length)
    throw new Problem(422, 'INVALID_PREVIEW', 'Resolve all CSV errors before committing.');
  if (p.baseRevision !== state.revision || p.schemaRevision !== state.schemaRevision)
    throw new Problem(409, 'STALE_PREVIEW', 'Registry or columns changed. Preview the CSV again.');
  const next = {
    ...clone(state),
    records: clone(p.nextRecords),
    fields: clone(p.nextFields),
    schemaRevision: state.schemaRevision + (p.counts.newFields ? 1 : 0),
  };
  for (const profile of next.profiles)
    if (
      hash(profile.mappings) === hash(p.mappings) &&
      profile.mappings.some((m) => m.action === 'CREATE')
    ) {
      profile.mappings = profile.mappings.map((m) => {
        if (m.action !== 'CREATE') return m;
        const field = next.fields.find((f) => !f.system && f.label === m.newField?.label);
        if (!field) throw new Problem(409, 'PROFILE_BINDING', 'New column binding is missing.');
        const { newField, ...rest } = m;
        return { ...rest, action: 'EXISTING', fieldId: field.id };
      });
      profile.revision++;
    }
  return next;
}
export function appendEvent(
  state: State,
  actor: Actor,
  eventType: string,
  reason: string,
  aiIds: string[],
  changes: AuditEvent['changes'],
): AuditEvent {
  const safeReason = text(reason, 2000, true);
  const previousHash = state.audit.at(-1)?.entryHash ?? 'GENESIS';
  const payload = {
    id: randomUUID(),
    revision: state.revision + 1,
    occurredAt: new Date().toISOString(),
    actorId: actor.id,
    actorLabel: actor.label,
    eventType,
    aiIds,
    reason: safeReason,
    changes,
    previousHash,
  };
  return { ...payload, entryHash: hash(payload) };
}
export function validateChain(events: AuditEvent[]): boolean {
  let previous = 'GENESIS';
  return events.every((e) => {
    const { entryHash, ...payload } = e;
    const ok = e.previousHash === previous && hash(payload) === entryHash;
    previous = e.entryHash;
    return ok;
  });
}
export function saveProfile(
  state: State,
  name: string,
  mappings: Mapping[],
  delimiter: string,
): ImportProfile {
  const label = text(name, 120, true);
  const existing = state.profiles.find((p) => p.name === label);
  return {
    id: existing?.id ?? randomUUID(),
    revision: (existing?.revision ?? 0) + 1,
    name: label,
    mappings: clone(mappings),
    delimiter,
  };
}
