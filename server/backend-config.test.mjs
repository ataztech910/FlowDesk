import { test } from 'node:test';
import assert from 'node:assert/strict';
import { backendConfig } from './backend-config.mjs';
import { runtimeFromEnvironment } from './runtime-configuration.mjs';
test('backend configuration defaults to local CLI and validates explicit host/port/runtime', () => {
  assert.deepEqual(backendConfig({}), { host: '127.0.0.1', port: 4312, agentRuntime: 'local-cli' });
  assert.deepEqual(backendConfig({ HOST: '0.0.0.0', PORT: '8080', AGENT_RUNTIME: 'api-key' }), {
    host: '0.0.0.0',
    port: 8080,
    agentRuntime: 'api-key',
  });
  assert.equal(backendConfig({ HOST: '::1', PORT: '0' }).port, 0);
  for (const env of [
    { HOST: '' },
    { HOST: 'http://localhost' },
    { HOST: '0.0.0.0/private' },
    { PORT: '-1' },
    { PORT: '65536' },
    { PORT: '8080x' },
    { AGENT_RUNTIME: 'unknown' },
    { FLOWDESK_EXECUTOR: 'unknown' },
  ])
    assert.throws(() => backendConfig(env));
  assert.equal(runtimeFromEnvironment({}).executor, 'adk-kitana-claude-v1');
  assert.equal(
    runtimeFromEnvironment({ FLOWDESK_EXECUTOR: 'educational-v1' }).executor,
    'educational-v1',
  );
  assert.equal(
    runtimeFromEnvironment({ AGENT_RUNTIME: 'api-key', FLOWDESK_EXECUTOR: 'educational-v1' })
      .executor,
    'educational-v1',
  );
});
test('API-key mode fails closed without a key and reports actual metadata without a CLI version', async () => {
  await assert.rejects(
    runtimeFromEnvironment({ AGENT_RUNTIME: 'api-key' }).ready(),
    (e) => e.code === 'runtime-unavailable',
  );
  const metadata = await runtimeFromEnvironment({
    AGENT_RUNTIME: 'api-key',
    ANTHROPIC_API_KEY: 'controlled-non-secret-fixture',
  }).ready();
  assert.equal(metadata.transport, 'api-key');
  assert.equal(metadata.claudeCliVersion, undefined);
  assert.equal(metadata.provider, 'claude');
  assert(!JSON.stringify(metadata).includes('controlled-non-secret-fixture'));
});
