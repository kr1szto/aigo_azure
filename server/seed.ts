import { readFile } from 'node:fs/promises';
import path from 'node:path';
import type { State, Field, RecordRow } from '../shared/model.ts';
export async function seed(): Promise<State> {
  const fixture = JSON.parse(
    await readFile(path.resolve('docs/aigo/core-spec/fixtures/registry.json'), 'utf8'),
  );
  const semantics: Record<string, string> = {
    'ownership.business': 'businessOwner',
    'ownership.product': 'productOwner',
    'ownership.technical': 'technicalOwner',
  };
  const fields: Field[] = fixture.fields.map((f: any) => ({
    id: f.id,
    label: f.label,
    type: f.system ? 'TEXT' : f.type,
    system: f.system,
    semanticKey: semantics[f.semanticKey] ?? f.semanticKey,
    archived: false,
    visible: true,
  }));
  const records: RecordRow[] = fixture.records.map((r: any) => {
    const owner = (role: string) => {
      const p = r.ownership.find((o: any) => o.role === role)?.principal;
      return {
        label: p?.originalLabel ?? p?.displayName ?? '',
        objectId: null,
        resolution: 'UNRESOLVED' as const,
      };
    };
    return {
      id: r.id,
      aiId: r.aiId,
      recordType: r.recordType,
      name: r.name,
      purpose: r.purpose,
      businessArea: r.businessArea,
      phase: 'DEFINE',
      businessOwner: owner('BUSINESS'),
      productOwner: owner('PRODUCT'),
      technicalOwner: owner('TECHNICAL'),
      customValues: r.customValues,
      revision: 1,
      updatedAt: '2026-11-28T09:00:00Z',
    };
  });
  return { revision: 0, schemaRevision: 1, fields, records, profiles: [], audit: [] };
}
