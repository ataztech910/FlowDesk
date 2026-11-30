// Production browser files plus a same-origin proxy to a separately running local API.
import { createServer, request as forward } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
export function createDesktopHost({ directory, apiOrigin }) {
  const assets = resolve(directory);
  const upstream = new URL(apiOrigin);
  if (
    upstream.protocol !== 'http:' ||
    !['localhost', '127.0.0.1', '[::1]'].includes(upstream.hostname) ||
    upstream.username ||
    upstream.password ||
    upstream.pathname !== '/' ||
    upstream.search ||
    upstream.hash
  )
    throw Error('The desktop API origin must be a plain local HTTP origin.');
  const mime = {
    '.html': 'text/html',
    '.js': 'text/javascript',
    '.css': 'text/css',
    '.json': 'application/json',
    '.webmanifest': 'application/manifest+json',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.ico': 'image/x-icon',
    '.woff2': 'font/woff2',
  };
  return createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const url = new URL(req.url ?? '/', 'http://localhost');
    if (url.pathname === '/api' || url.pathname.startsWith('/api/')) {
      const proxy = forward(
        new URL(url.pathname + url.search, upstream),
        {
          method: req.method,
          headers: { ...req.headers, host: upstream.host },
        },
        (reply) => {
          res.writeHead(reply.statusCode ?? 502, { ...reply.headers, 'cache-control': 'no-store' });
          reply.pipe(res);
        },
      );
      proxy.on('error', () => {
        if (!res.headersSent) res.writeHead(502, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'The local API could not be reached.' }));
      });
      req.pipe(proxy);
      return;
    }
    if (!['GET', 'HEAD'].includes(req.method)) {
      res.writeHead(405, { Allow: 'GET, HEAD' });
      res.end();
      return;
    }
    try {
      const file = resolve(assets, '.' + decodeURIComponent(url.pathname));
      if (file !== assets && !file.startsWith(assets + sep)) {
        res.writeHead(400);
        res.end();
        return;
      }
      const target = extname(file) ? file : resolve(assets, 'index.html');
      const body = await readFile(target);
      res.writeHead(200, { 'Content-Type': mime[extname(target)] ?? 'application/octet-stream' });
      res.end(req.method === 'HEAD' ? undefined : body);
    } catch {
      res.writeHead(404);
      res.end();
    }
  });
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const port = Number(process.env['FLOWDESK_DESKTOP_PORT'] ?? '4173');
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error('Invalid desktop port.');
  const host = createDesktopHost({
    directory: resolve('dist/flowdesk/browser'),
    apiOrigin: process.env['FLOWDESK_API_ORIGIN'] ?? 'http://127.0.0.1:4312',
  });
  await readFile(resolve('dist/flowdesk/browser/index.html'));
  host.listen(port, '127.0.0.1', () => console.log(`FlowDesk desktop: http://127.0.0.1:${port}`));
  for (const signal of ['SIGINT', 'SIGTERM'])
    process.once(signal, () => {
      host.closeAllConnections();
      host.close();
    });
}
