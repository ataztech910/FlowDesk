import fixtures from '../../../../fixtures/ch12-runs.json';
import { workflowRunSchema } from './workflow-run.schema';
import { workflowRunReceiptSchema } from './workflow-run-receipt.schema';
import { runServiceErrorSchema, RunServiceFailure } from './run-service-error.schema';
import { classifyServiceFeedback } from '../feedback/service-feedback';
function claudeRecord() {
  const fixture = structuredClone(fixtures.approved);
  const agents = new Set(
    fixture.snapshot.workflow.draft.nodes.filter((n) => n.kind === 'agent').map((n) => n.id),
  );
  return workflowRunSchema.parse({
    ...fixture,
    executor: 'adk-kitana-claude-v1',
    runtime: {
      provider: 'claude',
      requestedModel: 'sonnet',
      adkVersion: '2.3.0',
      kitanaAdkVersion: '0.1.11',
      kitanaCoreVersion: '0.1.8',
      claudeCliVersion: '2.1.239',
      nodeVersion: '26.8.1',
    },
    snapshot: {
      ...fixture.snapshot,
      personas: fixture.snapshot.personas.map((p) => ({
        ...p,
        modelProfile: { provider: 'claude', model: 'sonnet' },
      })),
    },
    nodeResults: fixture.nodeResults.map((n) => ({
      ...n,
      ...(agents.has(n.nodeId) && n.status === 'completed'
        ? { reportedModels: ['controlled-claude'] }
        : {}),
    })),
  });
}
describe('Claude recorded-run contract', () => {
  it('accepts both executor records and their terminal receipt identities', () => {
    const r = claudeRecord();
    expect(r.runtime?.provider).toBe('claude');
    expect(workflowRunSchema.safeParse(fixtures.approved).success).toBe(true);
    for (const executor of ['educational-v1', 'adk-kitana-claude-v1'])
      expect(
        workflowRunReceiptSchema.safeParse({ runId: r.id, executor, status: 'completed' }).success,
      ).toBe(true);
  });
  it('accepts API transport metadata without inventing a CLI version', () => {
    const r = claudeRecord();
    const { claudeCliVersion: _cli, ...metadata } = r.runtime!;
    expect(
      workflowRunSchema.safeParse({ ...r, runtime: { ...metadata, transport: 'api-key' } }).success,
    ).toBe(true);
    expect(workflowRunSchema.safeParse({ ...r, runtime: metadata }).success).toBe(false);
    expect(
      workflowRunSchema.safeParse({ ...r, runtime: { ...r.runtime, transport: 'api-key' } })
        .success,
    ).toBe(false);
  });
  it('rejects a Claude record without runtime metadata', () => {
    const r = claudeRecord();
    delete r.runtime;
    expect(workflowRunSchema.safeParse(r).success).toBe(false);
  });
  it('requires observed model names on a completed Claude Agent', () => {
    const r = claudeRecord(),
      agent = r.nodeResults.find((n) => n.reportedModels);
    if (!agent) throw Error('Missing fixture Agent');
    delete agent.reportedModels;
    expect(workflowRunSchema.safeParse(r).success).toBe(false);
  });
  it('keeps model profiles distinct from general persisted persona validity', () => {
    const r = claudeRecord();
    r.snapshot.personas[0].modelProfile.temperature = 0;
    expect(workflowRunSchema.safeParse(r).success).toBe(false);
  });
  it('classifies a valid runtime admission response without implying a transport failure', () => {
    expect(
      runServiceErrorSchema.safeParse({
        code: 'runtime-unavailable',
        message: 'Host runtime unavailable',
      }).success,
    ).toBe(true);
    const feedback = classifyServiceFeedback(
      'submit-run',
      new RunServiceFailure('server', 'Profile rejected', {
        code: 'unsupported-runtime-profile',
        message: 'Profile rejected',
      }),
    );
    expect(feedback.category).toBe('admission');
    expect(feedback.hint).toContain('No run was registered');
  });
});
