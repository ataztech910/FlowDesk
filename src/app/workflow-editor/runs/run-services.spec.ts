import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { firstValueFrom } from 'rxjs';
import fixtures from '../../../../fixtures/ch12-runs.json';
import { SubmitWorkflowRun } from './submit-workflow-run';
import { GetWorkflowRun } from './get-workflow-run';

describe('run HTTP services', () => {
  let http: HttpTestingController;
  const request = {
    submissionId: '00000000-0000-4000-8000-000000000001',
    workflowId: 'product-plan',
    workflowRevision: 'r1',
    idea: ' Draft release notes ',
  };
  const receipt = { runId: fixtures.initial.id, executor: 'educational-v1', status: 'completed' };
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());
  it('submits lazily, trims a copy, and accepts terminal failed receipts', async () => {
    const operation = TestBed.inject(SubmitWorkflowRun).execute(request);
    http.expectNone('/api/workflow-runs');
    const result = firstValueFrom(operation);
    const pending = http.expectOne('/api/workflow-runs');
    expect(pending.request.method).toBe('POST');
    expect(pending.request.body.idea).toBe('Draft release notes');
    pending.flush({ ...receipt, status: 'failed' }, { status: 201, statusText: 'Created' });
    await expect(result).resolves.toEqual({ ...receipt, status: 'failed' });
    expect(request.idea).toBe(' Draft release notes ');
  });
  it('rejects invalid inputs without HTTP', async () => {
    await expect(
      firstValueFrom(TestBed.inject(SubmitWorkflowRun).execute({ ...request, idea: ' ' })),
    ).rejects.toMatchObject({ kind: 'invalid-input' });
    await expect(
      firstValueFrom(TestBed.inject(GetWorkflowRun).execute('../file')),
    ).rejects.toMatchObject({ kind: 'invalid-input' });
    http.expectNone(() => true);
  });
  it('rejects malformed receipts', async () => {
    for (const invalid of [
      { ...receipt, executor: 'adk' },
      { ...receipt, status: 'running' },
      {},
    ]) {
      const result = firstValueFrom(TestBed.inject(SubmitWorkflowRun).execute(request));
      http.expectOne('/api/workflow-runs').flush(invalid);
      await expect(result).rejects.toMatchObject({ kind: 'invalid-response' });
    }
  });
  it('reports uncertain POST transport failure without replay', async () => {
    const result = firstValueFrom(TestBed.inject(SubmitWorkflowRun).execute(request));
    http.expectOne('/api/workflow-runs').error(new ProgressEvent('error'));
    await expect(result).rejects.toMatchObject({
      kind: 'transport',
      message: expect.stringContaining('uncertain'),
    });
    http.expectNone('/api/workflow-runs');
  });
  it('retrieves a validated run without POST and rejects mismatched identity', async () => {
    const service = TestBed.inject(GetWorkflowRun);
    const url = `/api/workflow-runs/${fixtures.initial.id}`;
    const result = firstValueFrom(service.execute(fixtures.initial.id));
    http.expectOne(url).flush(fixtures.approved);
    await expect(result).resolves.toEqual(fixtures.approved);
    const mismatch = firstValueFrom(service.execute(fixtures.initial.id));
    http.expectOne(url).flush({ ...fixtures.approved, id: 'cd6803af-a6ea-4a87-a2e0-f26fb45e6dd2' });
    await expect(mismatch).rejects.toMatchObject({ kind: 'invalid-response' });
    const malformed = firstValueFrom(service.execute(fixtures.initial.id));
    http.expectOne(url).flush({ ...fixtures.approved, nodeResults: [] });
    await expect(malformed).rejects.toMatchObject({ kind: 'invalid-response' });
  });
  it('keeps retrieval failure separate from execution failure', async () => {
    const result = firstValueFrom(TestBed.inject(GetWorkflowRun).execute(fixtures.initial.id));
    http.expectOne(`/api/workflow-runs/${fixtures.initial.id}`).error(new ProgressEvent('error'));
    await expect(result).rejects.toMatchObject({
      kind: 'transport',
      message: expect.stringContaining('status is unknown'),
    });
  });
  it('validates API errors instead of trusting arbitrary error bodies', async () => {
    const submit = TestBed.inject(SubmitWorkflowRun);
    const result = firstValueFrom(submit.execute(request));
    http
      .expectOne('/api/workflow-runs')
      .flush(
        { code: 'stale-workflow', message: 'Reload the workflow.' },
        { status: 409, statusText: 'Conflict' },
      );
    await expect(result).rejects.toMatchObject({
      kind: 'server',
      serverError: { code: 'stale-workflow' },
    });
    const invalid = firstValueFrom(submit.execute(request));
    http
      .expectOne('/api/workflow-runs')
      .flush({ secret: 'not a contract' }, { status: 500, statusText: 'Error' });
    await expect(invalid).rejects.toMatchObject({ kind: 'invalid-response' });
  });
  it.each([
    { submitting: true, ms: 130000 },
    { submitting: false, ms: 5000 },
  ])('bounds client waiting without automatic retry: $submitting', async ({ submitting, ms }) => {
    vi.useFakeTimers();
    try {
      const result = firstValueFrom<unknown>(
        submitting
          ? TestBed.inject(SubmitWorkflowRun).execute(request)
          : TestBed.inject(GetWorkflowRun).execute(fixtures.initial.id),
      );
      const rejection = expect(result).rejects.toMatchObject({ kind: 'timeout' });
      const pending = http.expectOne(
        submitting ? '/api/workflow-runs' : '/api/workflow-runs/' + fixtures.initial.id,
      );
      await vi.advanceTimersByTimeAsync(ms);
      await rejection;
      expect(pending.cancelled).toBe(true);
      http.expectNone(() => true);
    } finally {
      vi.useRealTimers();
    }
  });
});
