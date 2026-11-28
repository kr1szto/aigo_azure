export const recordTypes = ['AI_SYSTEM', 'AI_TOOL', 'SHARED_AI_SERVICE'] as const;
export type RecordType = (typeof recordTypes)[number];
export const fieldTypes = [
  'TEXT',
  'LONG_TEXT',
  'INTEGER',
  'DECIMAL',
  'DATE',
  'BOOLEAN',
  'SINGLE_CHOICE',
  'MULTI_CHOICE',
  'URL',
] as const;
export type FieldType = (typeof fieldTypes)[number];
export type Value = string | number | boolean | string[] | null;
export interface Field {
  id: string;
  label: string;
  type: FieldType;
  system: boolean;
  semanticKey: string | null;
  archived: boolean;
  visible: boolean;
  options?: { id: string; label: string; archived: boolean }[];
}
export interface Owner {
  label: string;
  objectId: string | null;
  resolution: 'UNRESOLVED' | 'RESOLVED';
}
export interface RecordRow {
  id: string;
  aiId: string;
  recordType: RecordType;
  name: string;
  purpose: string;
  businessArea: string;
  phase: 'DEFINE' | 'RETIRED';
  businessOwner: Owner;
  productOwner: Owner;
  technicalOwner: Owner;
  customValues: Record<string, Value>;
  revision: number;
  updatedAt: string;
}
export interface Mapping {
  sourceHeader: string;
  action: 'EXISTING' | 'CREATE' | 'IGNORE';
  fieldId?: string;
  newField?: { label: string; type: FieldType };
  blankPolicy: 'KEEP_EXISTING' | 'CLEAR_EXISTING';
  dateFormat?: 'YYYY-MM-DD' | 'DD/MM/YYYY';
  decimalSeparator?: '.' | ',';
  valueMappings?: Record<string, string>;
}
export interface ImportProfile {
  id: string;
  name: string;
  revision: number;
  mappings: Mapping[];
  delimiter: string;
}
export interface AuditEvent {
  id: string;
  revision: number;
  occurredAt: string;
  actorId: string;
  actorLabel: string;
  eventType: string;
  aiIds: string[];
  reason: string;
  changes: { aiId?: string; field: string; before: unknown; after: unknown }[];
  previousHash: string;
  entryHash: string;
}
export interface State {
  revision: number;
  schemaRevision: number;
  fields: Field[];
  records: RecordRow[];
  profiles: ImportProfile[];
  audit: AuditEvent[];
}
export interface ImportIssue {
  row?: number;
  header?: string;
  message: string;
}
export interface Preview {
  id: string;
  actorId: string;
  baseRevision: number;
  schemaRevision: number;
  createdAt: string;
  expiresAt: string;
  errors: ImportIssue[];
  warnings: string[];
  counts: { new: number; updated: number; unchanged: number; retained: number; newFields: number };
  changes: {
    aiId: string;
    operation: string;
    fields: { field: string; before: unknown; after: unknown }[];
  }[];
  nextRecords: RecordRow[];
  nextFields: Field[];
  mappings: Mapping[];
  delimiter: string;
}
export interface Actor {
  id: string;
  label: string;
  permissions: string[];
}
