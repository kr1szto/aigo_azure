/** First registry publication schema. Do not confuse this bootstrap with the complete target model. */
const label = (text: string) => ({ LocalizedLabels: [{ Label: text, LanguageCode: 1033 }] });
const string = (name: string, title: string, max = 200) => ({
  '@odata.type': 'Microsoft.Dynamics.CRM.StringAttributeMetadata',
  SchemaName: name,
  DisplayName: label(title),
  MaxLength: max,
  FormatName: { Value: 'Text' },
  RequiredLevel: { Value: 'None' },
});
const memo = (name: string, title: string) => ({
  '@odata.type': 'Microsoft.Dynamics.CRM.MemoAttributeMetadata',
  SchemaName: name,
  DisplayName: label(title),
  MaxLength: 1048576,
  Format: 'TextArea',
  RequiredLevel: { Value: 'ApplicationRequired' },
});
const integer = (name: string, title: string) => ({
  '@odata.type': 'Microsoft.Dynamics.CRM.IntegerAttributeMetadata',
  SchemaName: name,
  DisplayName: label(title),
  MinValue: 0,
  MaxValue: 2147483647,
  Format: 'None',
  RequiredLevel: { Value: 'ApplicationRequired' },
});
const table = (logical: string, title: string, plural: string, attributes: unknown[]) => ({
  SchemaName: logical,
  DisplayName: label(title),
  DisplayCollectionName: label(plural),
  Description: label('AIGO registry foundation. All writes pass through the Core API.'),
  OwnershipType: 'OrganizationOwned',
  IsActivity: false,
  HasActivities: false,
  HasNotes: false,
  IsOptimisticConcurrencyEnabled: true,
  IsAuditEnabled: { Value: true },
  Attributes: [
    {
      ...string('aigo_name', 'Name'),
      IsPrimaryName: true,
      RequiredLevel: { Value: 'ApplicationRequired' },
    },
    ...attributes,
  ],
});
export const tables = [
  table('aigo_workspace', 'AIGO workspace', 'AIGO workspaces', [
    integer('aigo_revision', 'Registry revision'),
    string('aigo_publicationid', 'Active publication ID', 36),
  ]),
  table('aigo_recordversion', 'AIGO record version', 'AIGO record versions', [
    string('aigo_workspace', 'Workspace ID', 36),
    memo('aigo_payload', 'Immutable record payload'),
  ]),
  table('aigo_publication', 'AIGO publication', 'AIGO publications', [
    string('aigo_workspace', 'Workspace ID', 36),
    memo('aigo_payload', 'Immutable publication manifest'),
  ]),
  table('aigo_auditevent', 'AIGO audit event', 'AIGO audit events', [
    string('aigo_workspace', 'Workspace ID', 36),
    integer('aigo_revision', 'Registry revision'),
    memo('aigo_payload', 'Immutable audit event'),
  ]),
];
