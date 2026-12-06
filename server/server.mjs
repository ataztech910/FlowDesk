import { backendConfig } from './backend-config.mjs';
import { installShutdown } from './lifecycle.mjs';
import { AccessError, workspaceAccessFromEnvironment } from './access.mjs';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { personaSchema, draftSchema, RepositoryError } from './contracts.mjs';
import { Repository } from './repository.mjs';
import { RunRepository, RunError } from './run-repository.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const limit = 1024 * 1024;
class RequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
function body(request) {
  return new Promise((resolveBody, reject) => {
    if (
      request.headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json'
    ) {
      request.resume();
      reject(new RequestError(415, 'Use application/json.'));
      return;
    }
    let size = 0;
    const chunks = [];
    request.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) {
        chunks.length = 0;
        reject(new RequestError(413, 'Request body is too large.'));
      } else chunks.push(chunk);
    });
    request.on('error', () => reject(new RequestError(400, 'Request body could not be read.')));
    request.on('end', () => {
      if (size > limit) return;
      try {
        resolveBody(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(new RequestError(400, 'Invalid JSON.'));
      }
    });
  });
}
export function createApi(
  repository,
  runs = new RunRepository(repository),
  access = workspaceAccessFromEnvironment(),
) {
  async function acceptedBody(request) {
    const value = await body(request);
    if (server.acceptingWork === false)
      throw new RunError(503, 'runtime-unavailable', 'The backend is shutting down.');
    return value;
  }
  const server = createServer(async (request, response) => {
    const reply = (status, data) => {
      response.writeHead(status, {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store',
      });
      response.end(JSON.stringify(data));
    };
    try {
      const path = new URL(request.url, 'http://localhost').pathname;
      if (server.acceptingWork === false) {
        reply(503, { code: 'runtime-unavailable', message: 'The backend is shutting down.' });
        return;
      }
      if (path === '/healthz') {
        if (request.method !== 'GET') throw new RequestError(405, 'Method not allowed.');
        reply(200, { status: 'ok' });
        return;
      }
      const context = path.startsWith('/api/')
        ? access.verify(request.headers.authorization, request.method)
        : null;
      if (path === '/api/workspace-access') {
        if (request.method !== 'GET') throw new RequestError(405, 'Method not allowed.');
        reply(200, context);
        return;
      }
      const match = /^\/api\/(personas|workflows)\/([^/]+)$/.exec(path);
      const runMatch = /^\/api\/workflow-runs\/([^/]+)$/.exec(path);
      if (path === '/api/workflow-runs') {
        if (request.method !== 'POST') throw new RequestError(405, 'Method not allowed.');
        const receipt = await runs.submit(await acceptedBody(request), context);
        reply(runs.wasReplay?.(receipt) ? 200 : 201, receipt);
      } else if (runMatch) {
        if (request.method !== 'GET') throw new RequestError(405, 'Method not allowed.');
        reply(200, await runs.read(runMatch[1]));
      } else if (path === '/api/workflow-library') {
        if (request.method !== 'GET') throw new RequestError(405, 'Method not allowed.');
        reply(200, await repository.read());
      } else if (match) {
        if (request.method !== 'PUT') throw new RequestError(405, 'Method not allowed.');
        let id;
        try {
          id = decodeURIComponent(match[2]);
        } catch {
          throw new RequestError(400, 'Invalid record identifier.');
        }
        const parsed = (match[1] === 'personas' ? personaSchema : draftSchema).safeParse(
          await acceptedBody(request),
        );
        if (!parsed.success || parsed.data.id !== id)
          throw new RequestError(400, 'Invalid record or mismatched identifier.');
        reply(
          200,
          await (match[1] === 'personas'
            ? repository.savePersona(parsed.data)
            : repository.saveWorkflow(parsed.data)),
        );
      } else throw new RequestError(404, 'Route not found.');
    } catch (error) {
      reply(
        error instanceof AccessError || error instanceof RequestError || error instanceof RunError
          ? error.status
          : 500,
        {
          code:
            error instanceof AccessError ||
            error instanceof RepositoryError ||
            error instanceof RunError
              ? error.code
              : error instanceof RequestError
                ? 'invalid-input'
                : 'storage-failure',
          ...(error instanceof RunError && error.code === 'submission-pending'
            ? { runId: error.runId }
            : {}),
          message:
            error instanceof AccessError ||
            error instanceof RepositoryError ||
            error instanceof RequestError ||
            error instanceof RunError
              ? error.message
              : 'The request could not be completed.',
        },
      );
    }
  });
  return server;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const directory = process.env['FLOWDESK_DATA_DIR']
    ? resolve(process.env['FLOWDESK_DATA_DIR'])
    : resolve(root, '.flowdesk-data');
  let access, config;
  try {
    config = backendConfig();
    access = workspaceAccessFromEnvironment();
  } catch {
    console.error(
      'FlowDesk startup failed: backend or workspace access configuration is missing or invalid.',
    );
    process.exit(1);
  }
  const repository = new Repository(directory);
  const runs = new RunRepository(repository);
  try {
    await runs.recover();
  } catch {
    console.error(
      'FlowDesk startup failed: run recovery could not validate or persist stored records.',
    );
    process.exit(1);
  }
  const server = createApi(repository, runs, access);
  server.listen(config.port, config.host, () => {
    console.log(`FlowDesk API listening on http://${config.host}:${server.address().port}`);
  });
  installShutdown({ server, runs, store: repository.store });
}
