import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { config, roleConfig, inputs, derive, output } from './generate.mjs';
test('checked-in config is reproducible from policy inputs', () => {
  assert.equal(
    readFileSync(
      new URL('../overlay/src/app/policy-lesson/generated-policy-config.ts', import.meta.url),
      'utf8',
    ),
    output,
  );
});
test('TTL and throttle window follow changed policy values', () => {
  const i = structuredClone(inputs);
  i.cache.policy.action.ttl_seconds = 2;
  i.throttle.policy.action.window_ms = 20;
  const c = derive(i.cache, i.auth, i.throttle, i.profile);
  assert.equal(c.cache.ttlMs, 2000);
  assert.equal(c.throttle.windowMs, 20);
});
test('role condition is explicit; base policy does not invent a role', () => {
  assert.deepEqual(config.auth.roles, []);
  assert.deepEqual(roleConfig.auth.roles, ['operator']);
});
test('unknown condition is rejected', () => {
  const i = structuredClone(inputs);
  i.auth.policy.condition = { when: 'invented' };
  assert.throws(() => derive(i.cache, i.auth, i.throttle, i.profile), /Unknown role/);
});
test('unsupported wildcard and invalid TTL are rejected', () => {
  for (const field of ['pattern', 'ttl']) {
    const i = structuredClone(inputs);
    if (field === 'pattern') i.cache.policy.applies_to.pattern = 'GET /api/**';
    else i.cache.policy.action.ttl_seconds = 0;
    assert.throws(() => derive(i.cache, i.auth, i.throttle, i.profile), /Unsupported cache/);
  }
});
test('unknown throttle strategy is rejected', () => {
  const i = structuredClone(inputs);
  i.throttle.policy.action.strategy = 'debounce';
  assert.throws(() => derive(i.cache, i.auth, i.throttle, i.profile), /Unsupported throttle/);
});
