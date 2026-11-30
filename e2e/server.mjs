// Test-only static host/API proxy; uses the production repository and executor.
import { createServer, request as forward } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { once } from 'node:events';
import { Repository } from '../server/repository.mjs';
import { RunRepository } from '../server/run-repository.mjs';
import { runtimeFromEnvironment } from '../server/runtime-configuration.mjs';
import { createApi } from '../server/server.mjs';
import { workspaceAccessFromEnvironment } from '../server/access.mjs';
if (!process.env['FLOWDESK_DATA_DIR']) throw Error('An isolated test directory is required.');
const assets = resolve('dist/flowdesk/browser');
await readFile(resolve(assets, 'index.html'));
const repository = new Repository(resolve(process.env['FLOWDESK_DATA_DIR']));
const runs = new RunRepository(repository, {
  runtime: runtimeFromEnvironment({ FLOWDESK_EXECUTOR: 'educational-v1' }),
});
await runs.recover();
const api = createApi(repository, runs, workspaceAccessFromEnvironment());
api.listen(0, '127.0.0.1');
await once(api, 'listening');
const apiAddress = api.address();
if (!apiAddress || typeof apiAddress === 'string') throw Error('Missing API port.');
const mime = {
  '.html': 'text/html',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};
const host = createServer(async (req, res) => {
  if (req.url?.startsWith('/api/')) {
    const upstream = forward(
      {
        hostname: '127.0.0.1',
        port: apiAddress.port,
        path: req.url,
        method: req.method,
        headers: req.headers,
      },
      (reply) => {
        res.writeHead(reply.statusCode ?? 502, reply.headers);
        reply.pipe(res);
      },
    );
    upstream.on('error', () => {
      res.writeHead(502);
      res.end();
    });
    req.pipe(upstream);
    return;
  }
  try {
    const pathname = decodeURIComponent(new URL(req.url ?? '/', 'http://localhost').pathname);
    const file = resolve(assets, '.' + pathname);
    if (file !== assets && !file.startsWith(assets + sep)) {
      res.writeHead(400);
      res.end();
      return;
    }
    const target = extname(file) ? file : resolve(assets, 'index.html');
    const body = await readFile(target);
    res.writeHead(200, {
      'Content-Type': mime[extname(target)] ?? 'application/octet-stream',
      'Cache-Control': 'no-store',
    });
    res.end(body);
  } catch {
    res.writeHead(404);
    res.end();
  }
});
host.listen(0, '127.0.0.1');
await once(host, 'listening');
const address = host.address();
if (!address || typeof address === 'string') throw Error('Missing frontend port.');
process.send?.({ url: `http://127.0.0.1:${address.port}` });
process.on('SIGTERM', () => {
  host.closeAllConnections();
  api.closeAllConnections();
  host.close(() => api.close(() => process.exit(0)));
});
