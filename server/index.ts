import { createServer } from 'node:http';
import path from 'node:path';
import express from 'express';
import { config } from './auth.ts';
import { DemoStore } from './store.ts';
import { DataverseClient, DataverseStore } from './dataverse.ts';
import { createApp } from './app.ts';
const c = config();
const store =
  c.mode === 'demo'
    ? new DemoStore()
    : new DataverseStore(new DataverseClient(c.dataverseUrl!), c.workspaceId);
const app = createApp(store, c);
app.get('/demo/sample.csv', (_req, res) =>
  res.type('text/csv').sendFile(path.resolve('docs/aigo/core-spec/fixtures/initial-registry.csv')),
);
const server = createServer(app);
if (process.argv.includes('--production')) {
  app.use(express.static(path.resolve('dist')));
  app.get('/{*path}', (_req, res) => res.sendFile(path.resolve('dist/index.html')));
} else {
  const { createServer: createViteServer } = await import('vite');
  const vite = await createViteServer({ server: { middlewareMode: true, ws: { server } } });
  app.use(vite.middlewares);
}
server.listen(c.port, c.host, () => {
  console.log(`AIGO ${c.mode} mode: http://${c.host}:${c.port}`);
  console.log(
    c.mode === 'demo'
      ? 'Fictional demonstration data; live Dataverse is not connected.'
      : 'Dataverse selected; schema, identity and live qualification required.',
  );
});
