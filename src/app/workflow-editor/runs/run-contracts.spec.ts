import fixtures from '../../../../fixtures/ch12-runs.json';
import { workflowRunSchema } from './workflow-run.schema';
import { workflowRunRequestSchema } from './workflow-run-request.schema';
import { workflowRunReceiptSchema } from './workflow-run-receipt.schema';

describe('run contracts', () => {
  for (const [name, value] of Object.entries(fixtures)) {
    it(`accepts the shared ${name} record`, () =>
      expect(workflowRunSchema.safeParse(value).success).toBe(true));
  }
  it('rejects unknown fields, blank ideas, and nonterminal receipts', () => {
    const request = { workflowId: 'plan', workflowRevision: 'r1', idea: 'idea' };
    expect(workflowRunRequestSchema.safeParse({ ...request, idea: ' ' }).success).toBe(false);
    expect(workflowRunRequestSchema.safeParse({ ...request, runId: 'client-chosen' }).success).toBe(
      false,
    );
    expect(
      workflowRunReceiptSchema.safeParse({
        runId: fixtures.initial.id,
        executor: 'educational-v1',
        status: 'running',
      }).success,
    ).toBe(false);
  });
  it('rejects duplicate/unknown results and missing terminal results', () => {
    const run = structuredClone(fixtures.approved);
    expect(
      workflowRunSchema.safeParse({ ...run, nodeResults: run.nodeResults.slice(1) }).success,
    ).toBe(false);
    expect(
      workflowRunSchema.safeParse({
        ...run,
        nodeResults: [...run.nodeResults.slice(1), run.nodeResults[1]],
      }).success,
    ).toBe(false);
    run.nodeResults[0].nodeId = 'unknown';
    expect(workflowRunSchema.safeParse(run).success).toBe(false);
  });
  it('rejects invented skipped payloads, wrong branches, and mismatched contracts', () => {
    const run = fixtures.approved;
    const replace = (id: string, extra: object) => ({
      ...run,
      nodeResults: run.nodeResults.map((result) =>
        result.nodeId === id ? { ...result, ...extra } : result,
      ),
    });
    expect(
      workflowRunSchema.safeParse(replace('revision', { output: { idea: 'invented' } })).success,
    ).toBe(false);
    expect(
      workflowRunSchema.safeParse(replace('condition', { selectedOutput: 'revision' })).success,
    ).toBe(false);
    expect(
      workflowRunSchema.safeParse(replace('plan', { output: { idea: 'wrong contract' } })).success,
    ).toBe(false);
    expect(
      workflowRunSchema.safeParse(
        replace('plan', { output: { idea: 'two contracts', plan: { steps: [] } } }),
      ).success,
    ).toBe(false);
  });
  it('rejects false success and fabricated input propagation', () => {
    expect(
      workflowRunSchema.safeParse({ ...fixtures.failed, status: 'completed', error: undefined })
        .success,
    ).toBe(false);
    const run = {
      ...fixtures.approved,
      nodeResults: fixtures.approved.nodeResults.map((result) => ({
        nodeId: result.nodeId,
        status: 'skipped',
        reason: 'branch-not-selected',
      })),
    };
    expect(workflowRunSchema.safeParse(run).success).toBe(false);
    expect(
      workflowRunSchema.safeParse({
        ...fixtures.approved,
        nodeResults: fixtures.approved.nodeResults.map((result) =>
          result.nodeId === 'plan'
            ? { ...result, input: { idea: 'not the submitted idea' } }
            : result,
        ),
      }).success,
    ).toBe(false);
  });
});
