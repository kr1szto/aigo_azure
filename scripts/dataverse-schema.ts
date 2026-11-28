import { tables } from '../dataverse/schema.ts';
import { DataverseClient } from '../server/dataverse.ts';
if (!process.argv.includes('--apply')) {
  console.log(
    JSON.stringify(
      {
        mode: 'PLAN_ONLY',
        notice:
          'No Dataverse request or mutation is performed. Review docs/DATAVERSE_SETUP.md before applying. An existing solution with publisher prefix aigo is required.',
        operations: tables.map((body) => ({
          method: 'POST',
          path: '/api/data/v9.2/EntityDefinitions',
          headers: { 'MSCRM.SolutionUniqueName': '${DATAVERSE_SOLUTION}' },
          body,
        })),
        workspaceInitialization: {
          logicalTable: 'aigo_workspace',
          id: '${AIGO_WORKSPACE_ID}',
          body: {
            aigo_name: 'AIGO governance workspace',
            aigo_revision: 0,
            aigo_publicationid: null,
          },
        },
      },
      null,
      2,
    ),
  );
} else {
  const { DATAVERSE_URL, DATAVERSE_SOLUTION, AIGO_WORKSPACE_ID } = process.env;
  if (
    !DATAVERSE_URL ||
    !DATAVERSE_SOLUTION ||
    !AIGO_WORKSPACE_ID ||
    !/^[a-z][a-z0-9_]{0,63}$/i.test(DATAVERSE_SOLUTION) ||
    !/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(AIGO_WORKSPACE_ID)
  )
    throw Error('Set DATAVERSE_URL, DATAVERSE_SOLUTION and AIGO_WORKSPACE_ID UUID.');
  const client = new DataverseClient(DATAVERSE_URL);
  for (const table of tables) {
    let existing = false;
    try {
      await client.entitySet(table.SchemaName);
      existing = true;
    } catch (e) {
      if ((e as any).code !== 'DATAVERSE_SETUP_REQUIRED') throw e;
    }
    if (existing) {
      console.log('Existing table retained:', table.SchemaName);
      continue;
    }
    await client.request('EntityDefinitions', {
      method: 'POST',
      headers: { 'MSCRM.SolutionUniqueName': DATAVERSE_SOLUTION },
      body: JSON.stringify(table),
    });
    console.log('Created table:', table.SchemaName);
  }
  const set = await client.entitySet('aigo_workspace');
  let exists = false;
  try {
    await client.request(`${set}(${AIGO_WORKSPACE_ID})?$select=aigo_revision`);
    exists = true;
  } catch (e) {
    if ((e as any).code !== 'DATAVERSE_SETUP_REQUIRED') throw e;
  }
  if (!exists) {
    await client.create('aigo_workspace', AIGO_WORKSPACE_ID, {
      aigo_name: 'AIGO governance workspace',
      aigo_revision: 0,
      aigo_publicationid: null,
    });
    console.log('Initialized workspace.');
  } else console.log('Workspace exists; data retained.');
  console.log(
    'Review existing column metadata/roles and export the solution. Tenant qualification is still required.',
  );
}
