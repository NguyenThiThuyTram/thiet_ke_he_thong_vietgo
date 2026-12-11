import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { prepareShipmentQa } from './shipment-qa-data.ts';
import { startShipmentTestApp } from '../tests/shipment-test-app.ts';

const databaseUrl = process.env.SHIPMENTS_TEST_DATABASE_URL;
assert.ok(databaseUrl, 'Use Start-ShipmentQa.ps1 with an isolated PostgreSQL database');
const automated = process.argv.includes('--browser');
const port = automated ? 5189 : 5188;
const host = `127.0.0.1:${port}`;
const origin = `http://${host}`;
const entry = `${origin}/src/features/shipments/qa.html`;
const root = new URL('../../../../../frontend/', import.meta.url);
const requireFrontend = createRequire(new URL('package.json', root));
const { createServer } = await import(pathToFileURL(requireFrontend.resolve('vite')).href);

function fixturePlugin(qa) {
  return {
    name: 'vietgo-shipment-qa-fixtures',
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        if (!request.url?.startsWith('/__shipment_qa/')) return next();
        function send(status, data) {
          response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
          response.end(JSON.stringify(data));
        }
        if (request.method !== 'GET' || request.headers.host !== host || request.headers['x-vietgo-qa'] !== 'shipment'
          || (request.headers.origin && request.headers.origin !== origin)) {
          send(403, { error: 'QA fixture access denied' });
          return;
        }
        const { pathname, searchParams } = new URL(request.url, origin);
        const actor = searchParams.get('user');
        if (actor !== 'owner' && actor !== 'other') { send(400, { error: 'Unknown QA session' }); return; }
        if (pathname === '/__shipment_qa/session') { send(200, qa.session(actor)); return; }
        if (pathname !== '/__shipment_qa/quote') { send(404, { error: 'Unknown QA fixture' }); return; }
        const fixture = qa.fixture(actor, searchParams.get('case') ?? 'success', searchParams.get('slot') ?? 'review');
        if (!fixture) { send(400, { error: 'Invalid QA scenario or slot' }); return; }
        void fixture.then((quote) => send(200, quote), () => send(500, { error: 'Could not create QA fixture' }));
      });
    },
  };
}

const api = await startShipmentTestApp(databaseUrl);
let vite;
try {
  const qa = await prepareShipmentQa(api);
  vite = await createServer({
    root: fileURLToPath(root), envDir: false, cacheDir: fileURLToPath(new URL(`node_modules/.vite-shipment-qa-${port}/`, root)),
    define: {
      'import.meta.env.VITE_API_MODE': JSON.stringify('api'),
      'import.meta.env.VITE_API_BASE_URL': JSON.stringify(`${origin}/api/v1`),
      'import.meta.env.VITE_SHIPMENT_QA': JSON.stringify('1'),
    },
    plugins: [fixturePlugin(qa)],
    server: { host: '127.0.0.1', port, strictPort: true, hmr: false, cors: false,
      proxy: { '/api/v1': new URL(api.base).origin } },
  });
  await vite.listen();
  if (automated) {
    const { runShipmentBrowser } = await import('./shipment-browser.mjs');
    await runShipmentBrowser({ api, qa, entry });
  } else {
    console.log(`Shipment Full-stack QA · ${entry}#/app/tao-van-don`);
    console.log(`Danh sách · ${entry}#/app/van-don`);
    console.log('Carrier test double và PostgreSQL QA riêng. Nhấn Ctrl+C để dừng.');
    await new Promise((resolve) => {
      process.once('SIGINT', resolve);
      process.once('SIGTERM', resolve);
    });
  }
} finally {
  await vite?.close();
  await api.close();
}
