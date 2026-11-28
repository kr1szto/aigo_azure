import React, { useEffect, useState, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import type {
  Field,
  RecordRow,
  Mapping,
  Preview,
  Actor,
  ImportProfile,
  Value,
  AuditEvent,
} from '../../shared/model.ts';
import { fieldTypes, recordTypes } from '../../shared/model.ts';
import { api, configureIdentity, hasAccount, signIn, selectRole } from './api.ts';
import './style.css';
const typeLabels: Record<string, string> = {
  AI_SYSTEM: 'Use case / AI system',
  AI_TOOL: 'AI tool',
  SHARED_AI_SERVICE: 'Shared AI service',
};
const fieldLabels: Record<string, string> = {
  TEXT: 'Text',
  LONG_TEXT: 'Long text',
  INTEGER: 'Whole number',
  DECIMAL: 'Decimal',
  DATE: 'Date',
  BOOLEAN: 'Yes / no',
  SINGLE_CHOICE: 'Choice',
  MULTI_CHOICE: 'Multiple choices',
  URL: 'Web link',
};
function valueOf(r: RecordRow, f: Field): Value {
  if (!f.system) return r.customValues[f.id] ?? null;
  const v = (r as any)[f.semanticKey!];
  return v && typeof v === 'object' ? v.label : (v ?? null);
}
function display(v: Value, f?: Field): string {
  if (v === null || v === '') return '—';
  if (f?.semanticKey === 'recordType') return typeLabels[String(v)] ?? String(v);
  if (f?.options)
    return (Array.isArray(v) ? v : [String(v)])
      .map((id) => f.options?.find((o) => o.id === id)?.label ?? id)
      .join(', ');
  if (typeof v === 'boolean') return v ? 'Yes' : 'No';
  return Array.isArray(v) ? v.join(', ') : String(v);
}
function FieldInput({
  field,
  value,
  onChange,
  disabled = false,
  required = false,
}: {
  field: Field;
  value: Value;
  onChange: (v: Value) => void;
  disabled?: boolean;
  required?: boolean;
}) {
  const common = { disabled, required, 'aria-label': field.label };
  if (field.semanticKey === 'recordType')
    return (
      <select
        {...common}
        value={String(value ?? 'AI_SYSTEM')}
        onChange={(e) => onChange(e.target.value)}
      >
        {recordTypes.map((t) => (
          <option key={t} value={t}>
            {typeLabels[t]}
          </option>
        ))}
      </select>
    );
  if (field.type === 'BOOLEAN')
    return (
      <select
        {...common}
        value={value === null ? '' : String(value)}
        onChange={(e) => onChange(e.target.value === '' ? null : e.target.value === 'true')}
      >
        <option value="">Unspecified</option>
        <option value="true">Yes</option>
        <option value="false">No</option>
      </select>
    );
  if (field.type === 'SINGLE_CHOICE' || field.type === 'MULTI_CHOICE')
    return (
      <select
        {...common}
        multiple={field.type === 'MULTI_CHOICE'}
        value={
          field.type === 'MULTI_CHOICE' ? (Array.isArray(value) ? value : []) : String(value ?? '')
        }
        onChange={(e) =>
          onChange(
            field.type === 'MULTI_CHOICE'
              ? Array.from(e.target.selectedOptions).map((o) => o.value)
              : e.target.value,
          )
        }
      >
        {field.type === 'SINGLE_CHOICE' && <option value="">Unspecified</option>}
        {field.options
          ?.filter((o) => !o.archived || o.id === value)
          .map((o) => (
            <option key={o.id} value={o.id} disabled={o.archived}>
              {o.label}
            </option>
          ))}
      </select>
    );
  if (field.type === 'LONG_TEXT')
    return (
      <textarea
        {...common}
        rows={3}
        value={String(value ?? '')}
        onChange={(e) => onChange(e.target.value)}
      />
    );
  return (
    <input
      {...common}
      type={field.type === 'DATE' ? 'date' : field.type === 'URL' ? 'url' : 'text'}
      inputMode={['INTEGER', 'DECIMAL'].includes(field.type) ? 'decimal' : undefined}
      value={String(value ?? '')}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}
function Cell({
  r,
  f,
  editable,
  save,
  open,
}: {
  r: RecordRow;
  f: Field;
  editable: boolean;
  save: (r: RecordRow, f: Field, v: Value) => Promise<boolean>;
  open: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [v, setV] = useState<Value>(valueOf(r, f));
  useEffect(() => setV(valueOf(r, f)), [r, f]);
  if (editing)
    return (
      <div
        className="cell-editor"
        onKeyDown={(e) => {
          if (e.key === 'Escape') setEditing(false);
          if (e.key === 'Enter' && f.type !== 'LONG_TEXT') {
            e.preventDefault();
            void save(r, f, v).then((ok) => {
              if (ok) setEditing(false);
            });
          }
        }}
      >
        <FieldInput field={f} value={v} onChange={setV} />
        <button
          className="small primary"
          onClick={() =>
            void save(r, f, v).then((ok) => {
              if (ok) setEditing(false);
            })
          }
        >
          Save
        </button>
        <button className="small" onClick={() => setEditing(false)}>
          Cancel
        </button>
      </div>
    );
  return (
    <div className="cell-value">
      {f.semanticKey === 'aiId' || f.semanticKey === 'name' ? (
        <button className={f.semanticKey === 'aiId' ? 'id-link' : 'text-link'} onClick={open}>
          {display(valueOf(r, f), f)}
        </button>
      ) : (
        <span className={valueOf(r, f) === null ? 'muted' : ''}>{display(valueOf(r, f), f)}</span>
      )}
      {editable && !['aiId', 'recordType'].includes(f.semanticKey ?? '') && (
        <button
          className="edit-cell"
          aria-label={`Edit ${f.label} for ${r.aiId}`}
          onClick={() => setEditing(true)}
        >
          Edit
        </button>
      )}
    </div>
  );
}
function RecordForm({
  record,
  fields,
  save,
  close,
}: {
  record: RecordRow | null;
  fields: Field[];
  save: (values: Record<string, Value>, reason: string) => Promise<void>;
  close: () => void;
}) {
  const [values, setValues] = useState<Record<string, Value>>(() =>
    Object.fromEntries(
      fields.map((f) => [
        f.id,
        record ? valueOf(record, f) : f.semanticKey === 'recordType' ? 'AI_SYSTEM' : null,
      ]),
    ),
  );
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const dialogRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    dialogRef.current?.querySelector<HTMLInputElement>('input:not(:disabled)')?.focus();
    return () => {
      document.body.style.overflow = overflow;
      if (previous?.isConnected) previous.focus();
    };
  }, []);
  const dialogKeys = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape' && !saving) {
      e.preventDefault();
      close();
    }
    if (e.key === 'Tab') {
      const controls = Array.from(
        dialogRef.current?.querySelectorAll<HTMLElement>(
          'button:not(:disabled),input:not(:disabled),textarea:not(:disabled),select:not(:disabled),a[href]',
        ) ?? [],
      ).filter((el) => el.offsetParent !== null);
      const first = controls[0],
        last = controls.at(-1);
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last?.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first?.focus();
      }
    }
  };
  return (
    <div className="modal-backdrop">
      <section
        ref={dialogRef}
        onKeyDown={dialogKeys}
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="record-form-title"
      >
        <header>
          <div>
            <p className="eyebrow">Registry maintenance</p>
            <h2 id="record-form-title">
              {record ? 'Edit ' + record.aiId : 'Register an AI entry'}
            </h2>
          </div>
          <button aria-label="Close record form" onClick={close}>
            Close
          </button>
        </header>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setSaving(true);
            const actual = { ...values };
            for (const f of fields)
              if (
                (f.semanticKey === 'aiId' && (record || !actual[f.id])) ||
                (!!record && f.semanticKey === 'recordType')
              )
                delete actual[f.id];
            void save(actual, reason)
              .catch((e) => setFormError(e.message))
              .finally(() => setSaving(false));
          }}
        >
          {formError && (
            <div className="error-box" role="alert">
              {formError}
            </div>
          )}
          <div className="form-grid">
            {fields
              .filter((f) => !f.archived)
              .map((f) => (
                <label key={f.id} className={f.type === 'LONG_TEXT' ? 'wide' : ''}>
                  <span>
                    {f.label}
                    {['name', 'purpose', 'businessArea', 'businessOwner'].includes(
                      f.semanticKey ?? '',
                    )
                      ? ' *'
                      : ''}
                  </span>
                  <FieldInput
                    field={f}
                    value={values[f.id] ?? null}
                    onChange={(v) => setValues({ ...values, [f.id]: v })}
                    disabled={
                      saving || (!!record && ['aiId', 'recordType'].includes(f.semanticKey ?? ''))
                    }
                    required={['name', 'purpose', 'businessArea', 'businessOwner'].includes(
                      f.semanticKey ?? '',
                    )}
                  />
                  {f.semanticKey === 'aiId' && (
                    <small>
                      {record
                        ? 'Permanent identifier.'
                        : 'Leave blank to generate a permanent AI ID.'}
                    </small>
                  )}
                  {f.semanticKey?.endsWith('Owner') && (
                    <small>Label retained; Entra identity validation is pending.</small>
                  )}
                </label>
              ))}
            <label className="wide">
              <span>Reason for this change *</span>
              <input
                required
                maxLength={2000}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Describe the registration or update"
              />
            </label>
          </div>
          <footer>
            <button type="button" onClick={close}>
              Cancel
            </button>
            <button className="primary" disabled={saving}>
              {saving ? 'Saving…' : record ? 'Save changes' : 'Create entry'}
            </button>
          </footer>
        </form>
      </section>
    </div>
  );
}
function Columns({
  fields,
  canManage,
  busy,
  update,
  add,
}: {
  fields: Field[];
  canManage: boolean;
  busy: boolean;
  update: (id: string, body: any) => Promise<void>;
  add: (body: any) => Promise<void>;
}) {
  const [label, setLabel] = useState(''),
    [type, setType] = useState('TEXT'),
    [options, setOptions] = useState('');
  return (
    <>
      <div className="page-title">
        <div>
          <p className="eyebrow">Registry configuration</p>
          <h1>Columns</h1>
          <p>Rename, arrange and maintain columns without changing their identity.</p>
        </div>
      </div>
      <section className="panel">
        <div className="panel-title">
          <h2>Portfolio columns</h2>
          <span className="muted">{fields.filter((f) => !f.archived).length} active</span>
        </div>
        <div className="column-list">
          {fields.map((f, i) => (
            <div className={'column-row ' + (f.archived ? 'archived' : '')} key={f.id}>
              <div>
                <input
                  aria-label={'Column label ' + f.label}
                  disabled={!canManage || busy}
                  defaultValue={f.label}
                  key={f.id + f.label}
                  onBlur={(e) => {
                    if (e.target.value !== f.label) void update(f.id, { label: e.target.value });
                  }}
                />
                <small>
                  {f.system ? 'System field' : fieldLabels[f.type]} ·{' '}
                  {f.archived ? 'Archived' : 'Maintained here'}
                </small>
              </div>
              <label className="check">
                <input
                  type="checkbox"
                  checked={f.visible && !f.archived}
                  disabled={!canManage || busy || f.archived}
                  onChange={(e) => void update(f.id, { visible: e.target.checked })}
                />
                Visible
              </label>
              <button
                className="small"
                disabled={!canManage || busy || i === 0}
                onClick={() => void update(f.id, { move: 'UP' })}
                aria-label={'Move ' + f.label + ' up'}
              >
                Up
              </button>
              <button
                className="small"
                disabled={!canManage || busy || i === fields.length - 1}
                onClick={() => void update(f.id, { move: 'DOWN' })}
                aria-label={'Move ' + f.label + ' down'}
              >
                Down
              </button>
              {!f.system && (
                <button
                  className="small"
                  disabled={!canManage || busy}
                  onClick={() => void update(f.id, { archived: !f.archived })}
                >
                  {f.archived ? 'Restore' : 'Archive'}
                </button>
              )}
            </div>
          ))}
        </div>
      </section>
      {canManage && (
        <section className="panel">
          <div className="panel-title">
            <h2>Add a custom column</h2>
          </div>
          <form
            className="add-field"
            onSubmit={(e) => {
              e.preventDefault();
              void add({
                label,
                type,
                ...(['SINGLE_CHOICE', 'MULTI_CHOICE'].includes(type)
                  ? {
                      options: options
                        .split('\n')
                        .filter((v) => v.trim())
                        .map((label) => ({ label })),
                    }
                  : {}),
              }).then(() => {
                setLabel('');
                setOptions('');
              });
            }}
          >
            <label>
              <span>Column label</span>
              <input
                required
                value={label}
                maxLength={120}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="e.g. Business impact"
              />
            </label>
            <label>
              <span>Type</span>
              <select value={type} onChange={(e) => setType(e.target.value)}>
                {fieldTypes.map((t) => (
                  <option key={t} value={t}>
                    {fieldLabels[t]}
                  </option>
                ))}
              </select>
            </label>
            {['SINGLE_CHOICE', 'MULTI_CHOICE'].includes(type) && (
              <label>
                <span>Options · one per line</span>
                <textarea
                  required
                  value={options}
                  onChange={(e) => setOptions(e.target.value)}
                  rows={3}
                />
              </label>
            )}
            <button className="primary" disabled={busy}>
              Add column
            </button>
          </form>
        </section>
      )}
      <p className="footnote">
        Archiving preserves stored values. Column type conversion requires a separate validated
        workflow and is not enabled in this build.
      </p>
    </>
  );
}
function Importer({
  fields,
  profiles,
  canSchema,
  onRefresh,
  run,
  busy,
}: {
  fields: Field[];
  profiles: ImportProfile[];
  canSchema: boolean;
  onRefresh: () => Promise<void>;
  run: (fn: () => Promise<void>) => Promise<boolean>;
  busy: boolean;
}) {
  const [csv, setCsv] = useState(''),
    [filename, setFilename] = useState(''),
    [inspection, setInspection] = useState<any>(null),
    [mappings, setMappings] = useState<Mapping[]>([]),
    [preview, setPreview] = useState<Omit<Preview, 'nextRecords' | 'nextFields'> | null>(null),
    [profileName, setProfileName] = useState(''),
    [job, setJob] = useState<any>(null),
    [step, setStep] = useState(0);
  const aliases: Record<string, string> = {
    'ai identifier': 'aiId',
    'ai id': 'aiId',
    title: 'name',
    name: 'name',
    'business purpose': 'purpose',
    purpose: 'purpose',
    'process owner': 'businessOwner',
    'business owner': 'businessOwner',
    'product owner': 'productOwner',
    'technical owner': 'technicalOwner',
    'business area': 'businessArea',
    type: 'recordType',
    'record type': 'recordType',
  };
  const typeValues = {
    'Use case': 'AI_SYSTEM',
    'AI use case': 'AI_SYSTEM',
    'Use case / AI system': 'AI_SYSTEM',
    Tool: 'AI_TOOL',
    'AI tool': 'AI_TOOL',
    'Shared service': 'SHARED_AI_SERVICE',
    'Shared AI service': 'SHARED_AI_SERVICE',
  };
  async function load(text: string, name: string) {
    await run(async () => {
      const result = await api('imports/inspect', { csvText: text });
      setCsv(text);
      setFilename(name);
      setInspection(result);
      setPreview(null);
      setJob(null);
      setStep(0);
      setMappings(
        result.headers.map((header: string) => {
          const field = fields.find(
            (f) =>
              !f.archived &&
              (f.semanticKey === aliases[header.toLowerCase()] ||
                f.label.toLowerCase() === header.toLowerCase()),
          );
          return {
            sourceHeader: header,
            action: field ? 'EXISTING' : 'IGNORE',
            fieldId: field?.id,
            blankPolicy: 'KEEP_EXISTING',
            ...(field?.semanticKey === 'recordType' ? { valueMappings: typeValues } : {}),
          };
        }),
      );
    });
  }
  const update = (i: number, patch: Partial<Mapping>) => {
    setMappings((current) => current.map((m, j) => (j === i ? { ...m, ...patch } : m)));
    setPreview(null);
  };
  const buildPreview = async () => {
    const result = await api('imports/preview', {
      csvText: csv,
      delimiter: inspection.delimiter,
      mappings,
    });
    setPreview(result);
    setStep(1);
  };
  async function commit() {
    await run(async () => {
      const accepted = await api('imports/commit', {
        previewId: preview!.id,
        reason: 'CSV import: ' + filename,
      });
      setJob({ status: 'QUEUED' });
      const until = Date.now() + 600000;
      while (Date.now() < until) {
        const result = await api('jobs/' + accepted.jobId);
        setJob(result);
        if (result.status === 'SUCCEEDED') {
          await onRefresh();
          setStep(2);
          return;
        }
        if (result.status === 'FAILED') throw Error(result.error?.message ?? 'Import failed.');
        await new Promise((resolve) => setTimeout(resolve, 300));
      }
      throw Error(
        'Import is still running. Inspect its job status before starting another import.',
      );
    });
  }
  return (
    <>
      <div className="page-title">
        <div>
          <p className="eyebrow">Bring your existing registry</p>
          <h1>Import CSV</h1>
          <p>Map your columns, review the changes and publish one consistent registry update.</p>
        </div>
      </div>
      <div className="steps" aria-label="Import progress">
        {['Map columns', 'Review changes', 'Complete'].map((label, i) => (
          <span key={label} className={step === i ? 'active' : ''}>
            <b>{i + 1}</b>
            {label}
          </span>
        ))}
      </div>
      {step === 0 && (
        <>
          <section className="panel upload-panel">
            <div>
              <h2>Choose your registry CSV</h2>
              <p>UTF-8 · comma, semicolon or tab · up to 10 MiB and 20,000 rows</p>
              <label className="button primary upload-label">
                Choose CSV
                <input
                  aria-label="Choose registry CSV"
                  type="file"
                  accept=".csv,text/csv"
                  disabled={busy}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) {
                      if (file.size > 10 * 1024 * 1024) {
                        void run(async () => {
                          throw Error('Choose a CSV smaller than 10 MiB.');
                        });
                        return;
                      }
                      void file.text().then((text) => load(text, file.name));
                    }
                  }}
                />
              </label>
              <button
                disabled={busy}
                onClick={() =>
                  void fetch('/demo/sample.csv')
                    .then((r) => r.text())
                    .then((text) => load(text, 'sample-registry.csv'))
                }
              >
                Use example CSV
              </button>
            </div>
            {inspection && (
              <div className="file-summary">
                <strong>{filename}</strong>
                <span>
                  {inspection.rowCount} rows · {inspection.headers.length} columns
                </span>
                <span>
                  Delimiter:{' '}
                  {inspection.delimiter === ';'
                    ? 'semicolon'
                    : inspection.delimiter === '\t'
                      ? 'tab'
                      : 'comma'}
                </span>
              </div>
            )}
          </section>
          {inspection && (
            <section className="panel">
              <div className="panel-title">
                <h2>Map source columns</h2>
                <select
                  aria-label="Apply saved import profile"
                  defaultValue=""
                  onChange={(e) => {
                    const profile = profiles.find((p) => p.id === e.target.value);
                    if (profile)
                      setMappings(
                        inspection.headers.map(
                          (h: string) =>
                            profile.mappings.find((m) => m.sourceHeader === h) ?? {
                              sourceHeader: h,
                              action: 'IGNORE',
                              blankPolicy: 'KEEP_EXISTING',
                            },
                        ),
                      );
                  }}
                >
                  <option value="">Apply a saved profile</option>
                  {profiles.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} · revision {p.revision}
                    </option>
                  ))}
                </select>
              </div>
              <div className="mapping-list">
                {mappings.map((m, i) => {
                  const f = fields.find((f) => f.id === m.fieldId);
                  const choices =
                    f?.semanticKey === 'recordType'
                      ? recordTypes.map((id) => ({ id, label: typeLabels[id] }))
                      : f?.type === 'BOOLEAN'
                        ? [
                            { id: 'true', label: 'Yes' },
                            { id: 'false', label: 'No' },
                          ]
                        : f?.options?.filter((o) => !o.archived);
                  return (
                    <div className="mapping-row" key={m.sourceHeader}>
                      <div className="source-column">
                        <strong>{m.sourceHeader}</strong>
                        <small>{inspection.sample[0]?.[m.sourceHeader] || 'Blank sample'}</small>
                      </div>
                      <div>
                        <label>
                          <span className="sr-only">Destination for {m.sourceHeader}</span>
                          <select
                            disabled={busy}
                            value={
                              m.action === 'IGNORE'
                                ? 'ignore'
                                : m.action === 'CREATE'
                                  ? 'create'
                                  : m.fieldId
                            }
                            onChange={(e) => {
                              const value = e.target.value;
                              update(
                                i,
                                value === 'ignore'
                                  ? { action: 'IGNORE', fieldId: undefined, newField: undefined }
                                  : value === 'create'
                                    ? {
                                        action: 'CREATE',
                                        fieldId: undefined,
                                        newField: { label: m.sourceHeader, type: 'TEXT' },
                                      }
                                    : {
                                        action: 'EXISTING',
                                        fieldId: value,
                                        newField: undefined,
                                        ...(fields.find((f) => f.id === value)?.semanticKey ===
                                        'recordType'
                                          ? { valueMappings: typeValues }
                                          : {}),
                                      },
                              );
                            }}
                          >
                            <option value="ignore">Ignore this column</option>
                            <optgroup label="Registry fields">
                              {fields
                                .filter((f) => !f.archived)
                                .map((f) => (
                                  <option key={f.id} value={f.id}>
                                    {f.label}
                                  </option>
                                ))}
                            </optgroup>
                            {canSchema && <option value="create">Create a new column</option>}
                          </select>
                        </label>
                        {m.action === 'CREATE' && (
                          <div className="inline-form">
                            <input
                              aria-label={'New column label for ' + m.sourceHeader}
                              value={m.newField?.label ?? ''}
                              onChange={(e) =>
                                update(i, {
                                  newField: { label: e.target.value, type: m.newField!.type },
                                })
                              }
                            />
                            <select
                              aria-label={'New column type for ' + m.sourceHeader}
                              value={m.newField?.type}
                              onChange={(e) =>
                                update(i, {
                                  newField: {
                                    label: m.newField!.label,
                                    type: e.target.value as any,
                                  },
                                })
                              }
                            >
                              {fieldTypes
                                .filter((t) => !['SINGLE_CHOICE', 'MULTI_CHOICE'].includes(t))
                                .map((t) => (
                                  <option value={t} key={t}>
                                    {fieldLabels[t]}
                                  </option>
                                ))}
                            </select>
                          </div>
                        )}
                        {choices && (
                          <details>
                            <summary>Map source values</summary>
                            {(inspection.distinctValues?.[m.sourceHeader] ?? [])
                              .filter((v: string) => v !== '')
                              .map((v: string) => (
                                <label className="value-mapping" key={v}>
                                  <span>{v}</span>
                                  <select
                                    aria-label={`Map ${v} in ${m.sourceHeader}`}
                                    value={m.valueMappings?.[v] ?? v}
                                    onChange={(e) =>
                                      update(i, {
                                        valueMappings: { ...m.valueMappings, [v]: e.target.value },
                                      })
                                    }
                                  >
                                    <option value={v}>Keep source value</option>
                                    {choices.map((o) => (
                                      <option key={o.id} value={o.id}>
                                        {o.label}
                                      </option>
                                    ))}
                                  </select>
                                </label>
                              ))}
                          </details>
                        )}
                      </div>
                      <div>
                        {m.action !== 'IGNORE' && (
                          <>
                            <select
                              aria-label={'Blank policy for ' + m.sourceHeader}
                              value={m.blankPolicy}
                              onChange={(e) =>
                                update(i, { blankPolicy: e.target.value as Mapping['blankPolicy'] })
                              }
                            >
                              <option value="KEEP_EXISTING">Blank: keep existing</option>
                              <option value="CLEAR_EXISTING">Blank: clear value</option>
                            </select>
                            {(f?.type === 'DATE' || m.newField?.type === 'DATE') && (
                              <select
                                aria-label={'Date format for ' + m.sourceHeader}
                                value={m.dateFormat ?? 'YYYY-MM-DD'}
                                onChange={(e) => update(i, { dateFormat: e.target.value as any })}
                              >
                                <option>YYYY-MM-DD</option>
                                <option>DD/MM/YYYY</option>
                              </select>
                            )}
                            {(f?.type === 'DECIMAL' || m.newField?.type === 'DECIMAL') && (
                              <select
                                aria-label={'Decimal separator for ' + m.sourceHeader}
                                value={m.decimalSeparator ?? '.'}
                                onChange={(e) =>
                                  update(i, { decimalSeparator: e.target.value as any })
                                }
                              >
                                <option value=".">Decimal point</option>
                                <option value=",">Decimal comma</option>
                              </select>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
              <div className="panel-actions">
                <span className="muted">No registry data changes until you commit.</span>
                <button className="primary" disabled={busy} onClick={() => void run(buildPreview)}>
                  Preview changes
                </button>
              </div>
            </section>
          )}
        </>
      )}
      {step === 1 && preview && (
        <>
          <section className="panel">
            <div className="preview-counts">
              {Object.entries(preview.counts).map(([label, value]) => (
                <div key={label}>
                  <strong>{value}</strong>
                  <span>
                    {label === 'newFields'
                      ? 'New columns'
                      : label[0].toUpperCase() + label.slice(1)}
                  </span>
                </div>
              ))}
            </div>
            {preview.errors.length > 0 && (
              <div className="error-box" role="alert">
                <h3>Resolve {preview.errors.length} validation issues</h3>
                <ul>
                  {preview.errors.slice(0, 50).map((e, i) => (
                    <li key={i}>
                      {e.row ? 'Row ' + e.row + ': ' : ''}
                      {e.header ? e.header + ' — ' : ''}
                      {e.message}
                    </li>
                  ))}
                </ul>
                {preview.errors.length > 50 && <p>Showing the first 50 issues.</p>}
              </div>
            )}
            {preview.warnings.map((w) => (
              <p key={w} className="warning">
                {w}
              </p>
            ))}
            <div className="change-list">
              {preview.changes.slice(0, 100).map((c) => (
                <div key={c.aiId}>
                  <span className="mono">{c.aiId}</span>
                  <span className={'pill ' + (c.operation === 'CREATE' ? 'green' : '')}>
                    {c.operation}
                  </span>
                  <span className="muted">{c.fields.length} changed fields</span>
                  <details>
                    <summary>Inspect changes</summary>
                    {c.fields.map((d, i) => (
                      <p key={i}>
                        {fields.find((f) => f.id === d.field)?.label ?? 'New column'}:{' '}
                        <del>{display(d.before as Value)}</del> →{' '}
                        <strong>{display(d.after as Value)}</strong>
                      </p>
                    ))}
                  </details>
                </div>
              ))}
            </div>
            {preview.changes.length > 100 && (
              <p className="footnote">
                Showing the first 100 rows of {preview.changes.length}. All rows are validated.
              </p>
            )}
            <div className="profile-save">
              <input
                aria-label="Import profile name"
                placeholder="Name this reusable mapping"
                value={profileName}
                onChange={(e) => setProfileName(e.target.value)}
              />
              <button
                disabled={busy || !profileName.trim() || !!preview.errors.length}
                onClick={() =>
                  void run(async () => {
                    await api('imports/profiles', {
                      previewId: preview.id,
                      name: profileName,
                      reason: 'Save reusable CSV mapping',
                    });
                    await onRefresh();
                    await buildPreview();
                  })
                }
              >
                Save mapping profile
              </button>
            </div>
            <div className="panel-actions">
              <button disabled={busy} onClick={() => setStep(0)}>
                Back to mapping
              </button>
              <button
                className="primary"
                disabled={busy || !!preview.errors.length}
                onClick={() => void commit()}
              >
                {job && busy ? 'Publishing…' : 'Commit import'}
              </button>
            </div>
            {job && (
              <p className="footnote" role="status">
                Import status: {job.status}
              </p>
            )}
          </section>
        </>
      )}
      {step === 2 && (
        <section className="panel success-panel">
          <span className="pill green">Import complete</span>
          <h2>Your registry has been updated.</h2>
          <p>
            {preview?.counts.new} new entries · {preview?.counts.updated} updated · permanent AI IDs
            preserved.
          </p>
          <p className="muted">
            Records absent from the CSV were retained. Review ownership labels before any release.
          </p>
          <button
            onClick={() => {
              setStep(0);
              setInspection(null);
              setPreview(null);
            }}
          >
            Import another CSV
          </button>
        </section>
      )}
    </>
  );
}
function App() {
  const [runtime, setRuntime] = useState<any>(null),
    [user, setUser] = useState<Actor | null>(null),
    [data, setData] = useState<any>(null),
    [page, setPage] = useState('registry'),
    [search, setSearch] = useState(''),
    [kind, setKind] = useState(''),
    [retired, setRetired] = useState(false),
    [selected, setSelected] = useState<string | null>(null),
    [form, setForm] = useState<RecordRow | null | undefined>(undefined),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState(''),
    [error, setError] = useState(''),
    [history, setHistory] = useState<AuditEvent[]>([]),
    [historyValid, setHistoryValid] = useState('');
  const refresh = async () => {
    const result = await api('registry/records?includeRetired=true');
    setData(result);
    setUser(await api('me'));
  };
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await fn();
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => {
    void run(async () => {
      const r = await fetch('/api/v1/runtime').then((r) => r.json());
      setRuntime(r);
      await configureIdentity(r);
      if (r.mode === 'demo' || hasAccount()) await refresh();
    });
  }, []);
  useEffect(() => {
    if (page === 'history' && user)
      void run(async () => {
        const r = await api('audit' + (selected ? '?aiId=' + encodeURIComponent(selected) : ''));
        setHistory(r.events);
        setHistoryValid(r.integrity);
      });
  }, [page, selected, user?.id]);
  const fields: Field[] = data?.fields ?? [];
  const records: RecordRow[] = data?.records ?? [];
  const row = records.find((r) => r.aiId === selected);
  const can = (p: string) => user?.permissions.includes(p) ?? false;
  const filtered = records.filter(
    (r) =>
      (retired || r.phase !== 'RETIRED') &&
      (!kind || r.recordType === kind) &&
      [r.aiId, r.name, r.purpose, r.businessArea, r.businessOwner.label].some((v) =>
        v.toLowerCase().includes(search.toLowerCase()),
      ),
  );
  const open = (r: RecordRow) => {
    setSelected(r.aiId);
    setPage('detail');
    setError('');
    setNotice('');
  };
  const updateField = async (id: string, body: any) => {
    await run(async () => {
      await api(
        'fields/' + id,
        { ...body, reason: 'Maintain registry column configuration' },
        'PATCH',
      );
      await refresh();
      setNotice('Column updated. Its identity and stored values are preserved.');
    });
  };
  return (
    <>
      <header className="topbar">
        <a href="/" className="brand">
          <span className="brand-mark">A</span>
          <span>
            AIGO <em>Azure</em>
          </span>
        </a>
        <div className="topbar-right">
          <span className="environment">
            {runtime?.mode === 'dataverse' ? 'Dataverse' : 'Local development'}
          </span>
          {runtime?.mode === 'demo' && (
            <select
              aria-label="Demonstration role"
              defaultValue="editor"
              onChange={(e) => {
                selectRole(e.target.value);
                setForm(undefined);
                setPage('registry');
                void run(refresh);
              }}
            >
              <option value="editor">Demo AIGO editor</option>
              <option value="auditor">Demo auditor · read only</option>
            </select>
          )}
        </div>
      </header>
      <div className="shell">
        <aside className="sidebar">
          <p className="nav-label">Governance workspace</p>
          <nav aria-label="Main navigation">
            {[
              ['registry', 'Portfolio', '▦'],
              ['import', 'Import registry', '⇧'],
              ['columns', 'Columns', '▤'],
              ['history', 'Audit history', '◷'],
              ['connection', 'Dataverse setup', '◇'],
            ].map(([id, label, icon]) => (
              <button
                key={id}
                className={page === id || (id === 'registry' && page === 'detail') ? 'active' : ''}
                onClick={() => {
                  setPage(id);
                  setSelected(null);
                  setError('');
                  setNotice('');
                }}
              >
                <span aria-hidden="true">{icon}</span>
                {label}
              </button>
            ))}
          </nav>
          <div className="sidebar-bottom">
            <span className="avatar">AG</span>
            <div>
              <strong>{user?.label ?? 'AIGO workspace'}</strong>
              <small>
                {runtime?.mode === 'demo' ? 'Demonstration session' : 'Entra authentication'}
              </small>
            </div>
          </div>
        </aside>
        <main>
          <div className={'mode-banner ' + (runtime?.mode === 'dataverse' ? 'live' : '')}>
            <span className="mode-dot" />
            <strong>
              {runtime?.mode === 'dataverse' ? 'Dataverse selected' : 'Demonstration data'}
            </strong>
            <span>
              {runtime?.mode === 'dataverse'
                ? 'Tenant integration requires live qualification.'
                : 'No live sources connected. Changes persist locally.'}
            </span>
          </div>
          {error && (
            <div className="error-box" role="alert">
              {error}
              <button onClick={() => setError('')} aria-label="Dismiss error">
                Dismiss
              </button>
            </div>
          )}
          {notice && (
            <div className="notice" role="status">
              {notice}
            </div>
          )}
          {busy && (
            <div className="working" role="status">
              Working…
            </div>
          )}
          {!user && runtime?.mode === 'dataverse' ? (
            <section className="panel sign-in">
              <h1>Sign in to AIGO</h1>
              <p>Use your organization’s approved Entra account.</p>
              <button className="primary" onClick={() => void run(signIn)}>
                Sign in with Microsoft
              </button>
            </section>
          ) : !data ? (
            <section className="panel">
              <h1>Loading your registry…</h1>
            </section>
          ) : (
            <>
              {page === 'registry' && (
                <>
                  <div className="page-title">
                    <div>
                      <p className="eyebrow">AI governance portfolio</p>
                      <h1>Your AI registry</h1>
                      <p>One place for AI systems, reusable tools and shared services.</p>
                    </div>
                    <div className="actions">
                      {can('registry.import') && (
                        <button onClick={() => setPage('import')}>Import CSV</button>
                      )}
                      {can('registry.write') && (
                        <button className="primary" onClick={() => setForm(null)}>
                          Add entry
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="stats">
                    {[
                      [
                        records.filter((r) => r.phase !== 'RETIRED').length,
                        'Active entries',
                        'All registered record types',
                      ],
                      [
                        records.filter((r) => r.recordType === 'AI_SYSTEM' && r.phase !== 'RETIRED')
                          .length,
                        'AI systems',
                        'Business solutions and use cases',
                      ],
                      [
                        records.filter((r) => r.recordType !== 'AI_SYSTEM' && r.phase !== 'RETIRED')
                          .length,
                        'Tools & shared services',
                        'Reusable portfolio entries',
                      ],
                      [
                        records.filter(
                          (r) => r.businessOwner.resolution !== 'RESOLVED' && r.phase !== 'RETIRED',
                        ).length,
                        'Ownership to validate',
                        'Imported labels need Entra resolution',
                      ],
                    ].map(([value, title, hint]) => (
                      <section className="stat" key={title}>
                        <span>{title}</span>
                        <strong>{value}</strong>
                        <small>{hint}</small>
                      </section>
                    ))}
                  </div>
                  <section className="panel registry-panel">
                    <div className="table-toolbar">
                      <label className="search">
                        <span className="sr-only">Search registry</span>
                        <input
                          placeholder="Search AI ID, name, owner or purpose…"
                          value={search}
                          onChange={(e) => setSearch(e.target.value)}
                        />
                      </label>
                      <select
                        aria-label="Filter record type"
                        value={kind}
                        onChange={(e) => setKind(e.target.value)}
                      >
                        <option value="">All record types</option>
                        {recordTypes.map((t) => (
                          <option value={t} key={t}>
                            {typeLabels[t]}
                          </option>
                        ))}
                      </select>
                      <label className="check">
                        <input
                          type="checkbox"
                          checked={retired}
                          onChange={(e) => setRetired(e.target.checked)}
                        />
                        Include retired
                      </label>
                      <button onClick={() => setPage('columns')}>Manage columns</button>
                    </div>
                    <div className="table-wrap">
                      <table>
                        <thead>
                          <tr>
                            {fields
                              .filter((f) => f.visible && !f.archived)
                              .map((f) => (
                                <th key={f.id}>{f.label}</th>
                              ))}
                            <th>Lifecycle</th>
                          </tr>
                        </thead>
                        <tbody>
                          {filtered.map((r) => (
                            <tr key={r.aiId}>
                              {fields
                                .filter((f) => f.visible && !f.archived)
                                .map((f) => (
                                  <td key={f.id}>
                                    <Cell
                                      r={r}
                                      f={f}
                                      editable={can('registry.write') && !busy}
                                      open={() => open(r)}
                                      save={(r, f, v) =>
                                        run(async () => {
                                          await api(
                                            'registry/records/' + r.aiId,
                                            {
                                              values: { [f.id]: v },
                                              recordRevision: r.revision,
                                              reason: 'Inline update: ' + f.label,
                                            },
                                            'PATCH',
                                          );
                                          await refresh();
                                          setNotice(r.aiId + ' updated.');
                                        })
                                      }
                                    />
                                  </td>
                                ))}
                              <td>
                                <span className={'pill ' + (r.phase === 'RETIRED' ? '' : 'blue')}>
                                  {r.phase === 'RETIRED' ? 'Retired' : 'Define'}
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                      {!filtered.length && (
                        <div className="empty">
                          <h3>No matching entries</h3>
                          <p>Adjust the filters or register an AI entry.</p>
                        </div>
                      )}
                    </div>
                    <div className="table-footer">
                      <span>
                        {filtered.length} entries shown · schema revision {data.schemaRevision}
                      </span>
                      <button className="text-link" onClick={() => void run(refresh)}>
                        Refresh registry
                      </button>
                    </div>
                  </section>
                  <p className="footnote">
                    Maintained registry data · use Edit within a cell for inline changes · retrieved
                    evidence will remain read-only.
                  </p>
                </>
              )}
              {page === 'detail' && row && (
                <>
                  <button className="back-link" onClick={() => setPage('registry')}>
                    Back to portfolio
                  </button>
                  <div className="page-title">
                    <div>
                      <p className="eyebrow">
                        {row.aiId} · {typeLabels[row.recordType]}
                      </p>
                      <h1>{row.name}</h1>
                      <p>
                        {row.businessArea} · record revision {row.revision}
                      </p>
                    </div>
                    <div className="actions">
                      {can('registry.write') && (
                        <button className="primary" onClick={() => setForm(row)}>
                          Edit record
                        </button>
                      )}
                      <button onClick={() => setPage('history')}>View history</button>
                    </div>
                  </div>
                  <div className="detail-grid">
                    <section className="panel">
                      <div className="panel-title">
                        <h2>Purpose & identity</h2>
                        <span className="pill blue">
                          {row.phase === 'RETIRED' ? 'Retired' : 'Define'}
                        </span>
                      </div>
                      <p className="purpose">{row.purpose}</p>
                      <dl>
                        {fields
                          .filter(
                            (f) =>
                              !f.archived &&
                              ![
                                'purpose',
                                'businessOwner',
                                'productOwner',
                                'technicalOwner',
                              ].includes(f.semanticKey ?? ''),
                          )
                          .map((f) => (
                            <div key={f.id}>
                              <dt>{f.label}</dt>
                              <dd>{display(valueOf(row, f), f)}</dd>
                            </div>
                          ))}
                      </dl>
                    </section>
                    <section className="panel">
                      <div className="panel-title">
                        <h2>Accountability</h2>
                      </div>
                      {[
                        ['Business owner', row.businessOwner],
                        ['Product owner', row.productOwner],
                        ['Technical owner', row.technicalOwner],
                      ].map(([title, owner]) => (
                        <div className="owner-row" key={title as string}>
                          <span className="owner-icon">{(title as string)[0]}</span>
                          <div>
                            <small>{title as string}</small>
                            <strong>{(owner as any).label || 'Not assigned'}</strong>
                            <span className="pill amber">Identity unresolved</span>
                          </div>
                        </div>
                      ))}
                      <p className="footnote">
                        Owner labels do not grant application access. Live Entra resolution is not
                        implemented in this build.
                      </p>
                    </section>
                  </div>
                  <section className="panel">
                    <div className="panel-title">
                      <h2>Connected evidence</h2>
                      <span className="pill">Not connected</span>
                    </div>
                    <p>
                      Deployments, effective access, delivery, operational and financial evidence
                      will connect through <strong>{row.aiId}</strong>.
                    </p>
                    <p className="muted">
                      No deployment, health, access or cost claim is inferred from the registry
                      record.
                    </p>
                  </section>
                  {can('registry.write') && runtime.mode === 'demo' && (
                    <section className="panel retirement">
                      <div>
                        <h2>
                          {row.phase === 'RETIRED'
                            ? 'Restore demonstration entry'
                            : 'Retire demonstration entry'}
                        </h2>
                        <p>
                          Preserves the AI ID and history. Live retirement will require technical
                          disposition evidence.
                        </p>
                      </div>
                      <button
                        disabled={busy}
                        onClick={() =>
                          void run(async () => {
                            const reason = window.prompt(
                              'Reason for ' +
                                (row.phase === 'RETIRED' ? 'restoring' : 'retiring') +
                                ' ' +
                                row.aiId,
                            );
                            if (!reason) return;
                            await api('registry/records/' + row.aiId + '/retirement', {
                              restore: row.phase === 'RETIRED',
                              reason,
                            });
                            await refresh();
                            setNotice('Lifecycle updated.');
                          })
                        }
                      >
                        {row.phase === 'RETIRED' ? 'Restore entry' : 'Retire entry'}
                      </button>
                    </section>
                  )}
                </>
              )}
              {page === 'columns' && (
                <Columns
                  fields={fields}
                  canManage={can('schema.manage')}
                  busy={busy}
                  update={updateField}
                  add={async (body) => {
                    await run(async () => {
                      await api('fields', { ...body, reason: 'Add custom registry column' });
                      await refresh();
                      setNotice('Custom column added.');
                    });
                  }}
                />
              )}
              {page === 'import' &&
                (can('registry.import') ? (
                  <Importer
                    fields={fields}
                    profiles={data.profiles}
                    canSchema={can('schema.manage')}
                    onRefresh={refresh}
                    run={run}
                    busy={busy}
                  />
                ) : (
                  <section className="panel">
                    <h1>Read-only access</h1>
                    <p>
                      Your role can inspect the registry and audit history. Import requires
                      registry-import permission.
                    </p>
                  </section>
                ))}
              {page === 'history' && (
                <>
                  <div className="page-title">
                    <div>
                      <p className="eyebrow">Accountable registry changes</p>
                      <h1>Audit history</h1>
                      <p>
                        {selected
                          ? 'Changes involving ' + selected
                          : 'Registry, column and import publication history.'}
                      </p>
                    </div>
                    <span className="pill">
                      {busy
                        ? 'Loading history'
                        : historyValid === 'VALID'
                          ? 'Hash chain verified'
                          : 'Integrity unavailable'}
                    </span>
                  </div>
                  <section className="panel">
                    {busy ? (
                      <p role="status">Loading audit history…</p>
                    ) : !history.length ? (
                      <div className="empty">
                        <h2>No changes recorded yet</h2>
                        <p>
                          Edit a record, configure a column or publish a CSV to create the first
                          audit event.
                        </p>
                      </div>
                    ) : (
                      history.map((event) => (
                        <article className="audit-row" key={event.id}>
                          <div className="audit-marker" />
                          <div>
                            <div className="audit-heading">
                              <h3>{event.eventType.replaceAll('_', ' ')}</h3>
                              <span className="muted">Revision {event.revision}</span>
                            </div>
                            <p>{event.reason}</p>
                            <small>
                              {new Date(event.occurredAt).toLocaleString('en-GB')} ·{' '}
                              {event.actorLabel}
                            </small>
                            {event.aiIds.length > 0 && (
                              <p className="mono">
                                {event.aiIds.slice(0, 10).join(' · ')}
                                {event.aiIds.length > 10 ? ' …' : ''}
                              </p>
                            )}
                            <details>
                              <summary>Change details</summary>
                              {event.changes.map((change, i) => (
                                <div className="audit-change" key={i}>
                                  <strong>
                                    {fields.find((f) => f.id === change.field)?.label ??
                                      change.field}
                                  </strong>
                                  <span>
                                    Before:{' '}
                                    {typeof change.before === 'object'
                                      ? JSON.stringify(change.before)
                                      : String(change.before ?? '—')}
                                  </span>
                                  <span>
                                    After:{' '}
                                    {typeof change.after === 'object'
                                      ? JSON.stringify(change.after)
                                      : String(change.after ?? '—')}
                                  </span>
                                </div>
                              ))}
                            </details>
                          </div>
                        </article>
                      ))
                    )}
                  </section>
                </>
              )}
              {page === 'connection' && (
                <>
                  <div className="page-title">
                    <div>
                      <p className="eyebrow">Selected governance store</p>
                      <h1>Microsoft Dataverse</h1>
                      <p>The authoritative store for maintained registry and governance data.</p>
                    </div>
                    <span className="pill amber">
                      {runtime.mode === 'demo'
                        ? 'Development environment needed'
                        : 'Connection qualification pending'}
                    </span>
                  </div>
                  <section className="panel">
                    <h2>Continue locally while the tenant is arranged</h2>
                    <p>
                      This demonstration persists edits under <code>.local/</code>. It never sends
                      data to Microsoft or switches to a live store automatically.
                    </p>
                    <ol className="setup-list">
                      <li>
                        Provision an approved Dataverse development environment and unmanaged AIGO
                        solution.
                      </li>
                      <li>
                        Create the API and browser Entra registrations with explicit
                        application-role assignments.
                      </li>
                      <li>
                        Prepare the Dataverse application identity with restricted table privileges.
                      </li>
                      <li>Review the schema plan and apply it in the development environment.</li>
                      <li>
                        Configure the environment URL and identity settings, then qualify the
                        complete import workflow.
                      </li>
                    </ol>
                    <p className="muted">
                      The repository contains a schema plan, connection configuration and setup
                      checklist. No credentials are requested in this interface.
                    </p>
                  </section>
                  <section className="panel">
                    <h2>Current build boundary</h2>
                    <p>
                      Registry maintenance, configurable columns, CSV mapping, preview/publication
                      and change history are available for local review. Live connectors, identity
                      resolution, full governance, finances, MCP and chat remain to be implemented.
                    </p>
                  </section>
                </>
              )}
            </>
          )}
        </main>
      </div>
      {form !== undefined && (
        <RecordForm
          record={form}
          fields={fields}
          close={() => setForm(undefined)}
          save={async (values, reason) => {
            const ok = await run(async () => {
              await api(
                'registry/records' + (form ? '/' + form.aiId : ''),
                { values, reason, ...(form ? { recordRevision: form.revision } : {}) },
                form ? 'PATCH' : 'POST',
              );
              await refresh();
              setNotice(form ? 'Record updated.' : 'Registry entry created.');
              setForm(undefined);
            });
            if (!ok) throw Error('Record was not saved.');
          }}
        />
      )}
    </>
  );
}
createRoot(document.getElementById('root')!).render(<App />);
