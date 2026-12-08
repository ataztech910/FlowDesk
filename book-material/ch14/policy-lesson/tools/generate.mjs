import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
const base = new URL('../', import.meta.url);
const read = (name) => parse(readFileSync(new URL(`inputs/${name}`, base), 'utf8'));
export function derive(cache, auth, throttle, profile) {
  const c = cache.policy,
    a = auth.policy,
    t = throttle.policy;
  if (
    c.applies_to.kind !== 'api' ||
    c.applies_to.pattern !== 'GET /api/*' ||
    c.action.type !== 'cache-response' ||
    c.condition?.environment !== 'browser' ||
    !Number.isSafeInteger(c.action.ttl_seconds) ||
    c.action.ttl_seconds <= 0
  )
    throw new Error('Unsupported cache policy');
  if (
    a.applies_to.kind !== 'route' ||
    a.applies_to.pattern !== '/tasks' ||
    a.action.type !== 'require-auth' ||
    a.action.fallback !== '/'
  )
    throw new Error('Unsupported authentication policy');
  const roles = a.condition?.when ? profile.conditions[a.condition.when] : [];
  if (!roles || roles.some((role) => !['reader', 'operator'].includes(role)))
    throw new Error('Unknown role condition');
  if (
    t.applies_to.kind !== 'service' ||
    t.action.type !== 'rate-limit' ||
    t.action.strategy !== 'throttle' ||
    !Number.isSafeInteger(t.action.window_ms) ||
    t.action.window_ms <= 0 ||
    !profile.toolBindings[t.applies_to.name]
  )
    throw new Error('Unsupported throttle policy');
  if (
    profile.id !== 'ch14-policy-lesson-v1' ||
    profile.origin !== 'http://localhost' ||
    !Number.isSafeInteger(profile.cache.maxEntries) ||
    profile.cache.maxEntries <= 0 ||
    JSON.stringify(profile.cache.allowedPaths) !== '["/api/tasks"]' ||
    profile.throttle.leading !== true ||
    profile.throttle.trailing !== false
  )
    throw new Error('Unsupported lesson profile');
  return {
    cache: {
      method: 'GET',
      pattern: c.applies_to.pattern,
      ttlMs: c.action.ttl_seconds * 1000,
      ...profile.cache,
      origin: profile.origin,
    },
    auth: { route: a.applies_to.pattern, fallback: a.action.fallback, roles },
    throttle: {
      windowMs: t.action.window_ms,
      tool: profile.toolBindings[t.applies_to.name],
      ...profile.throttle,
    },
  };
}
export const inputs = {
  cache: read('cache-api-variant.yaml'),
  auth: read('require-task-dashboard-auth.yaml'),
  throttle: read('rate-limit-task-ingest.yaml'),
  profile: read('lesson-profile.json'),
};
export const config = derive(inputs.cache, inputs.auth, inputs.throttle, inputs.profile);
export const roleConfig = derive(
  inputs.cache,
  read('operator-auth-variant.yaml'),
  inputs.throttle,
  inputs.profile,
);
export const output = `// Generated from inputs by tools/generate.mjs. Do not edit.\nexport const policyConfig = ${JSON.stringify(config, null, 2)} as const;\nexport const operatorPolicyConfig = ${JSON.stringify(roleConfig, null, 2)} as const;\n`;
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  writeFileSync(new URL('overlay/src/app/policy-lesson/generated-policy-config.ts', base), output);
  console.log('Generated policy config (base authentication and operator-condition variant).');
}
