import { readFile, readdir, lstat, realpath } from 'node:fs/promises';
import { resolve, join, relative, isAbsolute } from 'node:path';
import { createHash } from 'node:crypto';
import { parseDocument } from 'yaml';
import { z } from 'zod';

export const RULES = [
  'document-shape',
  'artifact-structure-references',
  'flow-token-graph',
  'interface-behavior-references',
  'workspace-map',
  'policy-profile-vocabulary',
];
const EXCLUSIONS = [
  'complete-prose-requirements',
  'meaningful-component-placement',
  'runtime-value-compatibility',
  'named-operation-semantic-correctness',
  'global-orphan-and-unowned-file-discovery',
  'all-cross-policy-semantic-compositions',
  'angular-zod-equivalence',
  'browser-access-behavior',
  'provider-quality',
  'merge-enforcement',
  'deployment-success',
  'legacy-dashboard-current-interface-conformance',
];
const PROFILE = '.ai/validation/flowdesk-spec-validation-v1.json';
const SOURCES = [
  '.ai/dsl/flow.md',
  '.ai/dsl/interface.md',
  '.ai/dsl/artifact.md',
  '.ai/dsl/policy.md',
  '.ai/dsl/behavior.md',
  '.ai/dsl/workspace.md',
  '.ai/dsl/policy-ch14.md',
  '.ai/dsl/policy-ch16.md',
  '.ai/dsl/policy-ch17.md',
  '.ai/dsl/policy-ch18.md',
  '.ai/dsl/workspace-ch15.md',
  '.ai/dsl/workspace-ch16.md',
  '.ai/dsl/workspace-ch17.md',
  '.ai/dsl/workspace-ch18.md',
  '.ai/contracts/ch18-validation-release.md',
  'specs/ch14-infrastructure-contract.md',
  '.ai/contracts/ch14-feedback.md',
  '.ai/contracts/ch16-adk-execution.md',
  '.ai/contracts/ch17-desktop-shell.md',
  '.ai/contracts/ch17-local-drafts.md',
  '.ai/contracts/ch17-desktop-updates.md',
  '.ai/dsl/data-ch18.md',
  '.ai/contracts/ch18-backend-portability.md',
  '.ai/dsl/policy-ch18-portability.md',
];
const kinds = ['artifact', 'flow', 'interface', 'policy', 'behavior', 'workspace'];
const str = z.string().min(1),
  strings = z.array(str),
  uniqueStrings = strings.refine((x) => new Set(x).size === x.length);
const object = (shape) => z.object(shape).strict();
const bool = z.boolean(),
  int = z.number().int().positive(),
  zero = z.number().int().nonnegative();
const semver = z
  .string()
  .regex(
    /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*)(?:\.(?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*))*))?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/,
  );
const common = { id: str, description: str, version: semver.optional() };
const ref = object({ artifact: str, field: str.default('id') });
const scalarTypes = [
  'string',
  'uuid',
  'float',
  'integer',
  'boolean',
  'timestamp',
  'enum',
  'object',
  'array',
  'reference',
];
const fieldParts = () => ({
  type: z.enum(scalarTypes),
  description: z.string().optional(),
  values: uniqueStrings.optional(),
  fields: z.array(field).optional(),
  items: item.optional(),
  references: ref.optional(),
});
const shapeRules = (v, c) => {
  if (v.type === 'enum' && !v.values?.length) c.addIssue({ code: 'custom', path: ['values'] });
  if (v.type === 'object' && !v.fields) c.addIssue({ code: 'custom', path: ['fields'] });
  if (v.type === 'array' && !v.items) c.addIssue({ code: 'custom', path: ['items'] });
  if (v.type === 'reference' && !v.references) c.addIssue({ code: 'custom', path: ['references'] });
};
const field = z.lazy(() =>
  object({ name: str, ...fieldParts(), required: bool.default(false) }).superRefine(shapeRules),
);
const item = z.lazy(() => object(fieldParts()).superRefine(shapeRules));
const step = object({
  id: str,
  requires: uniqueStrings.default([]),
  provides: uniqueStrings.default([]),
  enabled: bool.default(true),
  critical: bool.default(false),
  onError: z.enum(['fail', 'warn', 'skip']).default('fail'),
});
const action = object({
  id: str,
  parameters: z.array(object({ name: str, type: str, required: bool.default(false) })).default([]),
});
const interfaceSchema = object({
  id: str,
  title: z.string().optional(),
  route: object({ path: str }),
  states: z.array(object({ id: str })),
  actions: z.array(action),
  components: z.array(object({ id: str, children: uniqueStrings.default([]) })),
  triggers: z
    .array(object({ action: str, flow: str, inputs: z.record(str, str).default({}) }))
    .default([]),
});
const target = object({
  kind: z.enum(['api', 'route', 'service', 'component', 'flow', 'operation']),
  pattern: str.optional(),
  name: str.optional(),
}).superRefine((v, c) => {
  const pattern = ['api', 'route'].includes(v.kind);
  if (pattern ? !v.pattern || v.name !== undefined : !v.name || v.pattern !== undefined)
    c.addIssue({ code: 'custom' });
});
const literalList = (values) =>
  z.array(str).refine((x) => JSON.stringify(x) === JSON.stringify(values));
const condition = object({
  environment: z.enum(['browser', 'server', 'test']).optional(),
  when: z.enum(['educational-executor-selected', 'claude-executor-selected']).optional(),
});
const policyActions = z.discriminatedUnion('type', [
  object({ type: z.literal('cache-response'), ttl_seconds: int }),
  object({
    type: z.literal('require-auth'),
    profile: z.literal('local-workspace-v1').optional(),
    fallback: str.optional(),
  }),
  object({
    type: z.literal('rate-limit'),
    window_ms: int,
    strategy: z.enum(['throttle', 'debounce', 'audit']).default('throttle'),
  }),
  ...['allow', 'deny'].map((type) =>
    object({ type: z.literal(type), fallback: str.optional(), reason: z.string().optional() }),
  ),
  object({
    type: z.literal('exclude-runtime-secrets'),
    profile: z.literal('local-workspace-v1'),
    excluded_from: uniqueStrings.refine(
      (x) =>
        x.length > 0 &&
        x.every((v) =>
          [
            'browser-persistence',
            'domain-payloads',
            'run-snapshots',
            'responses',
            'diagnostics',
            'executor-environment',
          ].includes(v),
        ),
    ),
  }),
  object({
    type: z.literal('bound-execution'),
    max_active_runs: int,
    max_nodes: int,
    max_connections: int,
    max_idea_codepoints: int,
    deadline_ms: int,
    overflow: z.literal('reject'),
    deadline_outcome: z.literal('execution-timeout'),
  }),
  object({
    type: z.literal('deduplicate-submission'),
    identity_field: z.literal('submissionId'),
    scope: z.literal('workspace-principal'),
    retention: z.literal('run-lifetime'),
    matching: z.literal('normalized-request-v1'),
    pending_status: z.literal(409),
    conflict_status: z.literal(409),
  }),
  object({
    type: z.literal('bound-retries'),
    max_attempts: int,
    wait_timeout_ms: int,
    automatic_retries: zero,
    identity: z.enum(['same-submission', 'same-run']),
  }),
  object({ type: z.literal('no-store'), scope: z.literal('protected-responses') }),
  object({
    type: z.literal('isolate-access-context'),
    scope: z.literal('workspace-principal-epoch'),
    recovery_format: z.literal('v2'),
    legacy_recovery: z.literal('explicit-operator-claim'),
  }),
  object({
    type: z.literal('require-runtime-profile'),
    profile: z.literal('flowdesk-adk-claude-v1'),
    allowed_executors: literalList(['educational-v1', 'adk-kitana-claude-v1']),
    adk_provider: z.literal('claude'),
    adk_models: literalList(['sonnet']),
    unsupported_parameters: literalList(['temperature']),
    unsupported_outcome: z.literal('unsupported-runtime-profile'),
    unavailable_outcome: z.literal('runtime-unavailable'),
  }),
  object({
    type: z.literal('isolate-agent-execution'),
    profile: z.literal('flowdesk-adk-claude-v1'),
    provider_chain: literalList(['claude']),
    session_scope: z.literal('run-node'),
    max_agent_nodes: z.literal(2),
    max_llm_calls_per_node: z.literal(1),
    node_deadline_ms: int,
    termination_grace_ms: int,
    automatic_retries: z.literal(0),
    tool_access: z.literal('none'),
    authentication_owner: z.enum(['host-claude-cli', 'host-selected-claude-auth']),
    completion_mode: z.literal('nonstreaming'),
    invalid_output: z.literal('invalid-model-output'),
  }),
  ...Object.entries({
    'cache-application-shell': 'desktop-shell-v1',
    'allow-local-draft': 'desktop-local-v1',
    'protect-update-reload': 'desktop-update-v1',
    'require-validation': 'flowdesk-spec-validation-v1',
    'require-release-evidence': 'flowdesk-release-v1',
    'preserve-delivery-boundaries': 'flowdesk-angular-delivery-v1',
  }).map(([type, profile]) => object({ type: z.literal(type), profile: z.literal(profile) })),
]);
const coverage = object({
  kind: z.enum(['flow', 'interface', 'artifact', 'policy', 'route', 'service', 'operation']),
  ref: str,
});
const behaviorStep = object({
  type: z.enum(['state', 'data', 'route', 'user', 'policy', 'service', 'error', 'expectation']),
  value: str,
});
const schemas = {
  artifact: object({ ...common, fields: z.array(field) }),
  flow: object({
    id: str,
    description: str,
    inputs: uniqueStrings,
    outputs: uniqueStrings,
    steps: z.array(step),
  }),
  interface: interfaceSchema,
  policy: object({
    ...common,
    applies_to: target,
    action: policyActions,
    condition: condition.optional(),
  }),
  behavior: object({
    ...common,
    covers: z.array(coverage).default([]),
    scenarios: z.array(
      object({
        id: str,
        title: str,
        given: z.array(behaviorStep),
        when: str,
        then: z.array(behaviorStep),
        tags: uniqueStrings.default([]),
      }),
    ),
  }),
  workspace: object({
    ...common,
    structure: z.array(
      object({
        path: str,
        generated_from: object({ kind: z.enum(kinds), ref: str }),
        generate_with: str,
        status: z.enum(['current', 'planned']).default('current'),
        description: z.string().optional(),
        depends_on: uniqueStrings.default([]),
      }),
    ),
  }),
};
const registrySchema = object({
  id: z.literal('flowdesk-spec-validation-v1'),
  version: z.literal('1.0.0'),
  status: str,
  specificationRoot: z.literal('specs'),
  extensions: z.tuple([z.literal('.yaml'), z.literal('.yml')]),
  referenceSources: uniqueStrings.refine(
    (x) => JSON.stringify([...x].sort()) === JSON.stringify([...SOURCES].sort()),
  ),
  checkedRules: literalList(RULES),
  excludedClaims: literalList(EXCLUSIONS),
  boundaryReferences: object({
    route: uniqueStrings,
    service: uniqueStrings,
    operation: uniqueStrings,
  }),
  permittedInterfaceContextSources: uniqueStrings,
  additionalWorkspaceStrategies: z.record(str, z.array(z.enum(kinds)).min(1)),
  legacyDocuments: z.tuple([
    object({
      path: z.literal('specs/dashboard.interface.yaml'),
      kind: z.literal('interface'),
      id: z.literal('dashboard'),
      sha256: z.literal('dc3630ce203dbf725341564dbe4b8e7584792d7f4b5391979a3acb30d19dedd8'),
    }),
  ]),
  maxAliasCount: z.literal(100),
  interfaceContextSources: z.record(str, uniqueStrings),
});
const baseStrategies = [
  'angular-component',
  'angular-template',
  'angular-style',
  'angular-route',
  'angular-service',
  'angular-model',
  'angular-schema',
  'angular-guard',
  'angular-interceptor',
  'angular-unit-test',
  'angular-e2e-test',
  'angular-fixture',
  'documentation',
];
const projectStrategies = {
  'server-module': ['artifact', 'flow', 'policy'],
  'server-test': ['behavior'],
  'verification-command': ['behavior'],
  'ci-workflow': ['behavior'],
  'angular-configuration': kinds,
  'static-asset': kinds,
  'test-helper': ['behavior'],
  'browser-companion': ['behavior'],
  'angular-state': ['flow', 'policy'],
  'verification-module': ['artifact', 'flow', 'policy'],
  'node-test': ['behavior'],
  'release-configuration': ['policy'],
  'backend-configuration': ['flow', 'policy'],
};
const pointer = (parts) =>
  '/' + parts.map((v) => String(v).replaceAll('~', '~0').replaceAll('/', '~1')).join('/');
const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
export function framedDigest(domain, entries) {
  const hash = createHash('sha256');
  for (const bytes of [
    Buffer.from(domain),
    ...entries.flatMap(([p, b]) => [Buffer.from(p), Buffer.from(b)]),
  ]) {
    const n = Buffer.alloc(8);
    n.writeBigUInt64BE(BigInt(bytes.length));
    hash.update(n);
    hash.update(bytes);
  }
  return hash.digest('hex');
}
export async function containedPath(root, name) {
  if (
    typeof name !== 'string' ||
    !name ||
    isAbsolute(name) ||
    name.includes('\\') ||
    name.includes(':') ||
    name.includes('\0') ||
    name.split('/').some((s) => !s || s === '.' || s === '..')
  )
    throw Error('unsafe-path');
  let current = root;
  for (const part of name.split('/')) {
    current = join(current, part);
    try {
      if ((await lstat(current)).isSymbolicLink()) throw Error('unsafe-path');
    } catch (e) {
      if (e.code !== 'ENOENT') throw e;
    }
  }
  return current;
}

export async function validateSpecifications(directory) {
  const diagnostics = [],
    plannedOutputs = [],
    plannedPrerequisites = [],
    legacySnapshots = [];
  let profile, profileDigest, inputDigest, root;
  const inventory = [];
  const error = (code, category, file, parts, message) =>
    diagnostics.push({
      code,
      category,
      path: file,
      pointer: parts.length ? pointer(parts) : '',
      message,
    });
  const io = (file) =>
    error(
      'input.unavailable',
      'io',
      file,
      [],
      'A required input could not be read as a regular contained file.',
    );
  const report = () => ({
    profile: 'flowdesk-spec-validation-v1',
    ...(profileDigest ? { profileDigest } : {}),
    ...(inputDigest ? { inputDigest } : {}),
    status: diagnostics.length ? 'failed' : 'passed',
    checkedRules: profile ? RULES : [],
    excludedClaims: EXCLUSIONS,
    plannedOutputs: [...new Set(plannedOutputs)].sort(cmp),
    plannedPrerequisites: [...new Set(plannedPrerequisites)].sort(cmp),
    legacySnapshots: [...legacySnapshots].sort(cmp),
    diagnostics: diagnostics.sort(
      (a, b) => cmp(a.path, b.path) || cmp(a.pointer, b.pointer) || cmp(a.code, b.code),
    ),
  });
  try {
    root = await realpath(resolve(directory));
  } catch {
    io(PROFILE);
    return report();
  }
  const bytes = async (file) => {
    try {
      const p = await containedPath(root, file);
      if (!(await lstat(p)).isFile()) throw Error();
      return await readFile(p);
    } catch {
      io(file);
      return null;
    }
  };
  const rawProfile = await bytes(PROFILE);
  if (!rawProfile) return report();
  try {
    const parsed = registrySchema.safeParse(JSON.parse(rawProfile));
    if (!parsed.success) throw Error();
    profile = parsed.data;
    for (const [strategy, owners] of Object.entries(profile.additionalWorkspaceStrategies)) {
      if (
        !Object.hasOwn(projectStrategies, strategy) ||
        JSON.stringify([...owners].sort()) !==
          JSON.stringify([...projectStrategies[strategy]].sort())
      )
        throw Error();
    }
  } catch {
    profile = undefined;
    error(
      'profile.invalid',
      'profile',
      PROFILE,
      [],
      'The registry does not match the supported validation profile.',
    );
    return report();
  }
  const sourceBytes = [];
  for (const file of profile.referenceSources) {
    const b = await bytes(file);
    if (b) sourceBytes.push([file, b]);
  }
  if (sourceBytes.length === profile.referenceSources.length)
    profileDigest = framedDigest(
      'flowdesk-validation-profile-v1',
      [[PROFILE, rawProfile], ...sourceBytes].sort((a, b) => cmp(a[0], b[0])),
    );
  let complete = true;
  const collected = [];
  async function discover(dir) {
    let list;
    try {
      const full = await containedPath(root, dir);
      if (!(await lstat(full)).isDirectory()) throw Error();
      list = await readdir(full, { withFileTypes: true });
    } catch {
      io(dir);
      complete = false;
      return;
    }
    for (const entry of list.sort((a, b) => cmp(a.name, b.name))) {
      const file = dir + '/' + entry.name;
      if (entry.isSymbolicLink()) {
        io(file);
        complete = false;
      } else if (entry.isDirectory()) await discover(file);
      else if (profile.extensions.some((ext) => file.endsWith(ext))) {
        const b = await bytes(file);
        if (b) collected.push([file, b]);
        else complete = false;
      }
    }
  }
  await discover(profile.specificationRoot);
  if (!collected.length) {
    error('inventory.empty', 'structure', 'specs', [], 'At least one specification is required.');
  }
  if (profileDigest && complete)
    inputDigest = framedDigest('flowdesk-specification-input-v1', [
      ['profileDigest', profileDigest],
      ...collected.sort((a, b) => cmp(a[0], b[0])),
    ]);
  for (const [file, b] of collected) {
    let value;
    try {
      const doc = parseDocument(b.toString('utf8'), { uniqueKeys: true, strict: true });
      if (doc.errors.length || doc.warnings.length) throw Error();
      value = doc.toJS({ maxAliasCount: profile.maxAliasCount });
      JSON.stringify(value);
    } catch {
      error(
        'yaml.invalid',
        'syntax',
        file,
        [],
        'Invalid YAML, duplicate keys, unsupported tags, cyclic or excessive alias expansion.',
      );
      continue;
    }
    const legacy = profile.legacyDocuments.find((x) => x.path === file);
    if (legacy) {
      if (
        createHash('sha256').update(b).digest('hex') !== legacy.sha256 ||
        value?.[legacy.kind]?.id !== legacy.id ||
        Object.keys(value || {}).length !== 1
      ) {
        error(
          'legacy.changed',
          'profile',
          file,
          [],
          'The pinned historical snapshot changed; review its compatibility declaration.',
        );
      } else legacySnapshots.push(file);
      continue;
    }
    if (
      !value ||
      Array.isArray(value) ||
      typeof value !== 'object' ||
      Object.keys(value).length !== 1 ||
      !kinds.includes(Object.keys(value)[0])
    ) {
      error(
        'document.root',
        'structure',
        file,
        [],
        'Declare exactly one supported specification root.',
      );
      continue;
    }
    const kind = Object.keys(value)[0];
    const parsed = schemas[kind].safeParse(value[kind]);
    if (!parsed.success) {
      for (const issue of parsed.error.issues)
        error(
          'shape.invalid',
          'structure',
          file,
          [kind, ...issue.path],
          'Field violates the declared ' + issue.code + ' rule.',
        );
      continue;
    }
    inventory.push({ file, kind, value: parsed.data });
  }
  const indexed = new Map(),
    byFile = new Map(inventory.map((s) => [s.file, s]));
  for (const s of inventory) {
    const key = s.kind + ':' + s.value.id;
    if (indexed.has(key)) {
      error(
        'identifier.duplicate',
        'structure',
        s.file,
        [s.kind, 'id'],
        'A specification of this kind already declares this identifier.',
      );
      indexed.set(key, null);
    } else indexed.set(key, s);
  }
  const lookup = (kind, id) => indexed.get(kind + ':' + id)?.value;
  const duplicates = (items, key, s, parts) => {
    const seen = new Set();
    items.forEach((x, i) => {
      if (seen.has(x[key]))
        error(
          'identifier.duplicate',
          'structure',
          s.file,
          [...parts, i, key],
          'Identifiers must be unique within their declaration scope.',
        );
      seen.add(x[key]);
    });
  };
  const diagnose = (s, code, category, parts, message) =>
    error(code, category, s.file, [s.kind, ...parts], message);
  async function referencePath(s, p, parts, planned = false) {
    try {
      const full = await containedPath(root, p);
      if (!(await lstat(full)).isFile()) throw Error();
      return full;
    } catch (e) {
      if (planned && e.code === 'ENOENT') {
        plannedPrerequisites.push(p);
        return null;
      }
      diagnose(
        s,
        e.message === 'unsafe-path' ? 'path.unsafe' : 'reference.missing',
        'reference',
        parts,
        'Reference must name an available regular file within the repository.',
      );
      return null;
    }
  }
  for (const s of inventory) {
    const x = s.value;
    if (s.kind === 'artifact') {
      const findField = (fields, ref) => {
        const exact = fields.find((f) => f.name === ref);
        if (exact) return exact;
        let level = fields,
          result;
        for (const part of ref.split('.')) {
          result = level?.find((f) => f.name === part);
          if (!result) return undefined;
          level = result.fields ?? result.items?.fields;
        }
        return result;
      };
      const reference = (r, parts) => {
        if (r) {
          const a = lookup('artifact', r.artifact);
          if (!a || !findField(a.fields, r.field))
            diagnose(
              s,
              'artifact.reference',
              'reference',
              parts,
              'Referenced Artifact field must exist, including any declared array-item path.',
            );
        }
      };
      const inspect = (f, parts) => {
        reference(f.references, [...parts, 'references']);
        if (f.fields) fields(f.fields, [...parts, 'fields']);
        if (f.items) inspect(f.items, [...parts, 'items']);
      };
      const fields = (list, parts) => {
        duplicates(list, 'name', s, ['artifact', ...parts]);
        list.forEach((f, i) => inspect(f, [...parts, i]));
      };
      fields(x.fields, ['fields']);
    }
    if (s.kind === 'flow') {
      duplicates(x.steps, 'id', s, ['flow', 'steps']);
      const enabled = x.steps.filter((s) => s.enabled),
        available = new Set(x.inputs),
        produced = new Set();
      for (const [i, st] of x.steps.entries()) {
        if (st.critical && st.onError !== 'fail')
          diagnose(
            s,
            'flow.critical',
            'structure',
            ['steps', i, 'onError'],
            'A critical step must fail its Flow.',
          );
        if (!st.enabled) continue;
        for (const token of st.provides) {
          if (produced.has(token) || available.has(token))
            diagnose(
              s,
              'flow.producer',
              'reference',
              ['steps', i, 'provides'],
              'Each token must have one enabled producer and cannot replace an input.',
            );
          produced.add(token);
        }
      }
      let pending = [...enabled];
      while (pending.length) {
        const ready = pending.filter((st) => st.requires.every((t) => available.has(t)));
        if (!ready.length) {
          diagnose(
            s,
            'flow.unreachable',
            'reference',
            ['steps'],
            'Enabled dependencies have a cycle or an unavailable token source.',
          );
          break;
        }
        for (const st of ready) st.provides.forEach((t) => available.add(t));
        pending = pending.filter((st) => !ready.includes(st));
      }
      if (!x.outputs.every((t) => available.has(t)))
        diagnose(
          s,
          'flow.output',
          'reference',
          ['outputs'],
          'Every declared output must be reachable from enabled steps or inputs.',
        );
    }
    if (s.kind === 'interface') {
      for (const key of ['states', 'actions', 'components'])
        duplicates(x[key], 'id', s, ['interface', key]);
      for (const [i, a] of x.actions.entries())
        duplicates(a.parameters, 'name', s, ['interface', 'actions', i, 'parameters']);
      const components = new Set(x.components.map((c) => c.id));
      for (const [i, c] of x.components.entries())
        if (c.children.some((id) => !components.has(id)))
          diagnose(
            s,
            'interface.child',
            'reference',
            ['components', i, 'children'],
            'Every declared child must name a component in this Interface.',
          );
      for (const [i, t] of x.triggers.entries()) {
        const a = x.actions.find((a) => a.id === t.action),
          f = lookup('flow', t.flow);
        if (!a)
          diagnose(
            s,
            'trigger.action',
            'reference',
            ['triggers', i, 'action'],
            'Trigger action is not declared by this Interface.',
          );
        if (!f)
          diagnose(
            s,
            'trigger.flow',
            'reference',
            ['triggers', i, 'flow'],
            'Trigger Flow must exist and be unambiguous.',
          );
        if (
          f &&
          JSON.stringify(Object.keys(t.inputs).sort()) !== JSON.stringify([...f.inputs].sort())
        )
          diagnose(
            s,
            'trigger.inputs',
            'reference',
            ['triggers', i, 'inputs'],
            'Mapped input names must match the declared Flow inputs.',
          );
        for (const [name, source] of Object.entries(t.inputs)) {
          const valid = source.startsWith('action.')
            ? a?.parameters.some((p) => p.name === source.slice(7))
            : profile.permittedInterfaceContextSources.includes(source) ||
              (Object.hasOwn(profile.interfaceContextSources, x.id)
                ? profile.interfaceContextSources[x.id]
                : []
              ).includes(source);
          if (!valid)
            diagnose(
              s,
              'trigger.source',
              'reference',
              ['triggers', i, 'inputs', name],
              'Mapping must name a declared action parameter or permitted context source.',
            );
        }
      }
    }
    if (s.kind === 'behavior') {
      duplicates(x.scenarios, 'id', s, ['behavior', 'scenarios']);
      for (const [i, c] of x.covers.entries()) {
        const valid = ['route', 'service', 'operation'].includes(c.kind)
          ? profile.boundaryReferences[c.kind].includes(c.ref)
          : !!lookup(c.kind, c.ref);
        if (!valid)
          diagnose(
            s,
            'behavior.coverage',
            'reference',
            ['covers', i],
            'Coverage must resolve a contract ID or an explicitly registered boundary.',
          );
      }
    }
    if (s.kind === 'workspace') {
      duplicates(x.structure, 'path', s, ['workspace', 'structure']);
      for (const [i, e] of x.structure.entries()) {
        const at = ['structure', i];
        let full;
        try {
          full = await containedPath(root, e.path);
        } catch {
          diagnose(
            s,
            'path.unsafe',
            'reference',
            [...at, 'path'],
            'Output paths must be contained and must not traverse symbolic links.',
          );
        }
        if (e.status === 'planned') plannedOutputs.push(e.path);
        else if (full) {
          try {
            if (!(await lstat(full)).isFile()) throw Error();
          } catch {
            diagnose(
              s,
              'workspace.output',
              'reference',
              [...at, 'path'],
              'A current output must exist as a regular contained file.',
            );
          }
        }
        const ownerPath = await referencePath(
          s,
          e.generated_from.ref,
          [...at, 'generated_from', 'ref'],
          e.status === 'planned',
        );
        if (ownerPath) {
          const owner = byFile.get(e.generated_from.ref);
          if (!owner || owner.kind !== e.generated_from.kind)
            diagnose(
              s,
              'workspace.owner',
              'reference',
              [...at, 'generated_from'],
              'Owner must resolve a specification of the declared kind.',
            );
        }
        const owners = baseStrategies.includes(e.generate_with)
          ? kinds
          : Object.hasOwn(projectStrategies, e.generate_with)
            ? projectStrategies[e.generate_with]
            : undefined;
        if (!owners || !owners.includes(e.generated_from.kind))
          diagnose(
            s,
            'workspace.strategy',
            'profile',
            [...at, 'generate_with'],
            'Strategy must be declared and compatible with its owner kind.',
          );
        for (const [j, d] of e.depends_on.entries())
          await referencePath(s, d, [...at, 'depends_on', j], e.status === 'planned');
      }
    }
    if (s.kind === 'policy') {
      const a = x.action,
        t = x.applies_to;
      const rule = (ok, parts, message) => {
        if (!ok) diagnose(s, 'policy.compatibility', 'profile', parts, message);
      };
      const at = (kind, name) => t.kind === kind && (name === undefined || t.name === name);
      const named = {
        'exclude-runtime-secrets': ['operation', 'workflow-runtime-secrets'],
        'bound-execution': ['flow', 'submit-workflow-run'],
        'isolate-access-context': ['operation', 'workflow-access-transition'],
        'require-runtime-profile': ['flow', 'submit-workflow-run'],
        'isolate-agent-execution': ['flow', 'execute-adk-workflow'],
        'cache-application-shell': ['operation', 'desktop-application-delivery'],
        'allow-local-draft': ['operation', 'desktop-local-draft-entry'],
        'protect-update-reload': ['operation', 'desktop-update-reload'],
        'require-validation': ['operation', 'workspace-specification-validation'],
        'require-release-evidence': ['operation', 'angular-release-qualification'],
        'preserve-delivery-boundaries': ['operation', 'angular-release-delivery'],
      };
      if (named[a.type])
        rule(
          at(...named[a.type]),
          ['applies_to'],
          'Action must use its declared target kind and operation name.',
        );
      if (a.type === 'cache-response')
        rule(
          ['api', 'service'].includes(t.kind),
          ['applies_to'],
          'Response caching requires an API or service target.',
        );
      if (a.type === 'deduplicate-submission')
        rule(
          t.kind === 'api' && t.pattern === 'POST /api/workflow-runs',
          ['applies_to'],
          'Submission identity applies only to the declared POST boundary.',
        );
      if (a.type === 'no-store')
        rule(t.kind === 'api', ['applies_to'], 'Protected no-store applies to an API target.');
      if (a.type === 'bound-retries') {
        rule(
          a.automatic_retries < a.max_attempts,
          ['action', 'automatic_retries'],
          'Automatic retries must be less than total attempts.',
        );
        rule(
          at('service', a.identity === 'same-run' ? 'GetWorkflowRun' : 'SubmitWorkflowRun'),
          ['applies_to'],
          'Retry identity must match the declared service.',
        );
      }
      if (a.type === 'require-auth' && a.profile && a.fallback)
        rule(
          t.kind === 'route',
          ['action', 'fallback'],
          'A profile navigation fallback requires a route target.',
        );
      if (a.fallback) {
        const routes = inventory
          .filter((s) => s.kind === 'interface')
          .map((s) => s.value.route.path);
        rule(
          routes.includes(a.fallback) || (legacySnapshots.length && a.fallback === '/'),
          ['action', 'fallback'],
          'Fallback must resolve a declared route.',
        );
      }
    }
  }
  return report();
}
