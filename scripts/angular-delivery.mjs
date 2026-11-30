// Provider-independent build/input capture for the pending delivery profile.
import { readFile, readdir, lstat } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { containedPath, framedDigest } from './spec-validation.mjs';

const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
const order = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

export async function captureBrowserBuild(root, directory = 'dist/flowdesk/browser') {
  const files = [];
  async function walk(relative, prefix = '') {
    const full = await containedPath(root, relative);
    if (!(await lstat(full)).isDirectory()) throw Error('Browser build directory is unavailable.');
    for (const entry of (await readdir(full, { withFileTypes: true })).sort((a, b) =>
      order(a.name, b.name),
    )) {
      if (
        entry.name.startsWith('.') ||
        entry.name === 'node_modules' ||
        (!prefix && entry.name === 'firebase.json')
      )
        continue;
      const local = prefix + entry.name,
        path = relative + '/' + entry.name;
      if (entry.isSymbolicLink()) throw Error('Publishable build must not contain symbolic links.');
      if (entry.isDirectory()) await walk(path, local + '/');
      else if (entry.isFile()) {
        if (
          local === 'api' ||
          local.startsWith('api/') ||
          local === '__' ||
          local.startsWith('__/')
        )
          throw Error('Static API content cannot shadow the protected request boundary.');
        files.push([local, await readFile(await containedPath(root, path))]);
      } else throw Error('Publishable build must contain only regular files.');
    }
  }
  await walk(directory);
  files.sort((a, b) => order(a[0], b[0]));
  if (!files.some(([p]) => p === 'index.html')) throw Error('Browser entry document is missing.');
  const assets = new Map(files.map(([p, bytes]) => ['/' + p, bytes]));
  return Object.freeze({
    digest: framedDigest('flowdesk-browser-build-v1', files),
    files: Object.freeze(files.map(([path, bytes]) => Object.freeze({ path, sha256: sha(bytes) }))),
    readAsset(name) {
      const bytes = assets.get(name);
      return bytes ? Buffer.from(bytes) : undefined;
    },
  });
}

export async function captureDeliveryInputs(root, paths) {
  if (!Array.isArray(paths) || !paths.length || new Set(paths).size !== paths.length)
    throw Error('Declare unique delivery input paths.');
  const entries = [];
  for (const file of [...paths].sort(order)) {
    const full = await containedPath(root, file);
    if (!(await lstat(full)).isFile())
      throw Error('Delivery input must be a regular contained file.');
    entries.push([file, await readFile(full)]);
  }
  return Object.freeze({
    digest: framedDigest('flowdesk-delivery-input-v1', entries),
    files: Object.freeze(
      entries.map(([path, bytes]) => Object.freeze({ path, sha256: sha(bytes) })),
    ),
    readInput(name) {
      const bytes = entries.find(([p]) => p === name)?.[1];
      return bytes ? Buffer.from(bytes) : undefined;
    },
  });
}

// Only the selected declaration subset is supported. This is not a Firebase emulator.
import { z } from 'zod';
import { createServer, request as forward } from 'node:http';
import { fileURLToPath } from 'node:url';
const strict = (shape) => z.object(shape).strict();
const runTarget = strict({
  serviceId: z.literal('flowdesk-api'),
  region: z.literal('europe-west1'),
  pinTag: z.literal(true),
});
const firebaseSchema = strict({
  hosting: strict({
    public: z.literal('dist/flowdesk/browser'),
    ignore: z.tuple([
      z.literal('firebase.json'),
      z.literal('**/.*'),
      z.literal('**/node_modules/**'),
    ]),
    rewrites: z.tuple([
      strict({ source: z.literal('/api'), run: runTarget }),
      strict({ source: z.literal('/api/**'), run: runTarget }),
      strict({ source: z.literal('**'), destination: z.literal('/index.html') }),
    ]),
    headers: z.tuple([
      strict({
        source: z.literal('**'),
        headers: z.tuple([
          strict({ key: z.literal('Cache-Control'), value: z.literal('no-store') }),
        ]),
      }),
    ]),
  }),
});
const prerequisiteIds = [
  'firebase-project-and-site',
  'cloud-run-ingress',
  'api-routing-and-access',
  'durable-data-and-concurrency',
  'claude-runtime-and-authentication',
  'restart-and-termination',
];
const releaseSchema = strict({
  profile: z.literal('flowdesk-angular-delivery-v1'),
  publicationScope: z.literal('angular-pwa-with-external-api'),
  buildDirectory: z.literal('dist/flowdesk/browser'),
  configurationFiles: z.tuple([
    z.literal('firebase.json'),
    z.literal('.ai/contracts/ch18-angular-delivery.md'),
  ]),
  cloudRunTarget: runTarget.extend({ state: z.literal('proposed-not-provisioned') }),
  prerequisites: z
    .array(strict({ id: z.enum(prerequisiteIds), state: z.literal('unverified') }))
    .refine(
      (xs) =>
        xs.length === prerequisiteIds.length &&
        new Set(xs.map((x) => x.id)).size === prerequisiteIds.length,
    ),
  publicationStatus: z.literal('not-published'),
});
const freezeDeclaration = (value) => {
  if (value && typeof value === 'object') {
    for (const child of Object.values(value)) freezeDeclaration(child);
    Object.freeze(value);
  }
  return value;
};
export async function loadAngularDelivery(root) {
  const inputs = await captureDeliveryInputs(root, [
    'firebase.json',
    'release-profile.json',
    '.ai/contracts/ch18-angular-delivery.md',
  ]);
  let firebase, release;
  try {
    firebase = firebaseSchema.parse(JSON.parse(inputs.readInput('firebase.json')));
    release = releaseSchema.parse(JSON.parse(inputs.readInput('release-profile.json')));
  } catch {
    throw Error('Angular delivery declaration does not match the selected profile.');
  }
  return Object.freeze({
    firebase: freezeDeclaration(firebase),
    release: freezeDeclaration(release),
    targetDigest: inputs.digest,
    inputFiles: inputs.files,
  });
}
export function localApiOrigin(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw Error('The rehearsal requires a plain loopback HTTP peer.');
  }
  if (
    url.protocol !== 'http:' ||
    !['127.0.0.1', '[::1]'].includes(url.hostname) ||
    url.username ||
    url.password ||
    url.pathname !== '/' ||
    url.search ||
    url.hash
  )
    throw Error('The rehearsal requires a plain loopback HTTP peer.');
  return url;
}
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
const apiPath = (name) => name === '/api' || name.startsWith('/api/');
export function createAngularDeliveryRehearsal({ delivery, build, apiOrigin }) {
  // Validate the substitution before any server/network operation; never resolve a cloud target.
  const upstream = localApiOrigin(apiOrigin);
  if (delivery.release.publicationStatus !== 'not-published')
    throw Error('Local rehearsal cannot publish.');
  return createServer((req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    let url, pathname;
    try {
      url = new URL(req.url ?? '/', 'http://127.0.0.1');
      pathname = decodeURIComponent(url.pathname);
    } catch {
      res.writeHead(400);
      res.end();
      return;
    }
    if (pathname === '/__' || pathname.startsWith('/__/')) {
      res.writeHead(501, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({ error: 'Provider reserved paths are outside the local rehearsal.' }),
      );
      return;
    }
    if (apiPath(pathname)) {
      const target = new URL(upstream);
      target.pathname = url.pathname;
      target.search = url.search;
      const proxy = forward(
        target,
        { method: req.method, headers: { ...req.headers, host: upstream.host } },
        (reply) => {
          res.writeHead(reply.statusCode ?? 502, { ...reply.headers, 'cache-control': 'no-store' });
          reply.pipe(res);
        },
      );
      proxy.setTimeout(5000, () => proxy.destroy());
      proxy.on('error', () => {
        if (!res.headersSent) {
          res.writeHead(502, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
          res.end(JSON.stringify({ error: 'The local rehearsal API peer is unavailable.' }));
        } else res.destroy();
      });
      req.on('aborted', () => proxy.destroy());
      req.pipe(proxy);
      return;
    }
    if (!['GET', 'HEAD'].includes(req.method)) {
      res.writeHead(405, { Allow: 'GET, HEAD' });
      res.end();
      return;
    }
    const exact = build.readAsset(pathname),
      body = exact ?? build.readAsset('/index.html');
    const resource = exact ? pathname : '/index.html';
    const extension = resource.slice(resource.lastIndexOf('.'));
    res.writeHead(200, { 'Content-Type': mime[extension] ?? 'application/octet-stream' });
    res.end(req.method === 'HEAD' ? undefined : body);
  });
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const root = fileURLToPath(new URL('../', import.meta.url));
  const delivery = await loadAngularDelivery(root),
    build = await captureBrowserBuild(root, delivery.release.buildDirectory);
  const port = Number(process.env.FLOWDESK_REHEARSAL_PORT ?? 4174);
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw Error('Invalid local rehearsal port.');
  const host = createAngularDeliveryRehearsal({
    delivery,
    build,
    apiOrigin: process.env.FLOWDESK_API_ORIGIN ?? 'http://127.0.0.1:4312',
  });
  host.listen(port, '127.0.0.1', () =>
    console.log('Local Angular delivery rehearsal only: http://127.0.0.1:' + port),
  );
  for (const signal of ['SIGINT', 'SIGTERM'])
    process.once(signal, () => {
      host.closeAllConnections();
      host.close();
    });
}
