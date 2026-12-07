import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { firstValueFrom, tap } from 'rxjs';
import { SaveWorkflowDefinition } from '../workflow-editor/persistence/save-workflow-definition';
import { TaskService } from './task.service';
import { AIClassifyService } from './ai-classify.service';
import { recordSaveObservation } from './save-observation';

describe('Chapter 12 flow-to-method lesson', () => {
  let http: HttpTestingController;
  const draft = { id: 'draft/one', name: 'Unfinished', nodes: [], connections: [] };
  const saved = { draft, revision: 'r1' };
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => {
    http.verify();
    vi.restoreAllMocks();
  });

  it('passes validatedDraft to persistence and emits the confirmed envelope', async () => {
    const before = structuredClone(draft);
    const operation = TestBed.inject(SaveWorkflowDefinition).execute(draft);
    http.expectNone(() => true);
    const result = firstValueFrom(operation);
    const assertion = expect(result).resolves.toEqual(saved);
    const request = http.expectOne('/api/workflows/draft%2Fone');
    expect(request.request.method).toBe('PUT');
    expect(request.request.body).toEqual(draft);
    request.flush(saved);
    await assertion;
    expect(draft).toEqual(before);
  });

  it('stops at validate-draft without issuing HTTP', async () => {
    await expect(
      firstValueFrom(TestBed.inject(SaveWorkflowDefinition).execute({ ...draft, name: '' })),
    ).rejects.toMatchObject({ kind: 'invalid-input' });
    http.expectNone(() => true);
  });

  it('propagates critical persistence failure without an observation or retry', async () => {
    const before = structuredClone(draft);
    const record = vi.fn();
    const operation = TestBed.inject(SaveWorkflowDefinition)
      .execute(draft)
      .pipe(tap((value) => recordSaveObservation(value, record, 'warn')));
    const result = firstValueFrom(operation);
    const assertion = expect(result).rejects.toMatchObject({
      kind: 'server',
      serverError: { code: 'storage-failure' },
    });
    http
      .expectOne('/api/workflows/draft%2Fone')
      .flush(
        { code: 'storage-failure', message: 'Save failed.' },
        { status: 500, statusText: 'Error' },
      );
    await assertion;
    expect(record).not.toHaveBeenCalled();
    expect(draft).toEqual(before);
    http.expectNone('/api/workflows/draft%2Fone');
  });

  it('rejects a malformed or mismatched confirmation', async () => {
    for (const value of [{ draft }, { ...saved, draft: { ...draft, id: 'other' } }]) {
      const result = firstValueFrom(TestBed.inject(SaveWorkflowDefinition).execute(draft));
      const assertion = expect(result).rejects.toMatchObject({ kind: 'invalid-response' });
      http.expectOne('/api/workflows/draft%2Fone').flush(value);
      await assertion;
    }
  });

  for (const policy of ['warn', 'skip'] as const) {
    it(`${policy} preserves the confirmed save after optional observation failure`, async () => {
      const warning = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const record = vi.fn(() => {
        throw new Error('Controlled observation failure');
      });
      const result = firstValueFrom(
        TestBed.inject(SaveWorkflowDefinition)
          .execute(draft)
          .pipe(tap((value) => recordSaveObservation(value, record, policy))),
      );
      const assertion = expect(result).resolves.toEqual(saved);
      http.expectOne('/api/workflows/draft%2Fone').flush(saved);
      await assertion;
      expect(record).toHaveBeenCalledWith(saved);
      expect(warning).toHaveBeenCalledTimes(policy === 'warn' ? 1 : 0);
    });
  }

  it('classifies before creating a task and keeps intermediate values', async () => {
    const result = firstValueFrom(
      TestBed.inject(TaskService).ingest({ title: ' Draft release notes ' }),
    );
    const task = {
      id: '63708ee9-d47e-49c7-8cb9-14f7b609799f',
      title: 'Draft release notes',
      status: 'open',
      createdAt: '2026-12-07T10:00:00Z',
    };
    const assertion = expect(result).resolves.toEqual(task);
    http.expectNone('/api/lesson/tasks');
    const classification = http.expectOne('/api/lesson/task-classifications');
    expect(classification.request.body).toEqual({ title: task.title });
    classification.flush({ status: 'open' });
    const create = http.expectOne('/api/lesson/tasks');
    expect(create.request.body).toEqual({ title: task.title, status: 'open' });
    create.flush(task);
    await assertion;
  });

  it('invalid task input never reaches classification', async () => {
    await expect(
      firstValueFrom(TestBed.inject(TaskService).ingest({ title: ' ' })),
    ).rejects.toThrow('Task ingest could not be confirmed.');
    http.expectNone(() => true);
  });

  for (const failure of ['malformed', 'http'] as const) {
    it(`${failure} classification failure prevents task creation`, async () => {
      const result = firstValueFrom(TestBed.inject(TaskService).ingest({ title: 'Draft notes' }));
      const assertion = expect(result).rejects.toThrow('Task ingest could not be confirmed.');
      const req = http.expectOne('/api/lesson/task-classifications');
      if (failure === 'malformed') req.flush({ status: 'invented-status' });
      else req.flush({}, { status: 503, statusText: 'Unavailable' });
      await assertion;
      http.expectNone('/api/lesson/tasks');
    });
  }

  it('creation failure is propagated without reclassification or retry', async () => {
    const result = firstValueFrom(TestBed.inject(TaskService).ingest({ title: 'Draft notes' }));
    const assertion = expect(result).rejects.toThrow('Task ingest could not be confirmed.');
    http.expectOne('/api/lesson/task-classifications').flush({ status: 'open' });
    http.expectOne('/api/lesson/tasks').flush({}, { status: 500, statusText: 'Error' });
    await assertion;
    http.expectNone(() => true);
  });

  it('AIClassifyService rejects an invalid result rather than coercing it', async () => {
    const result = firstValueFrom(
      TestBed.inject(AIClassifyService).classify({ title: 'Draft notes' }),
    );
    const assertion = expect(result).rejects.toThrow();
    http.expectOne('/api/lesson/task-classifications').flush({ status: 8 });
    await assertion;
  });
});
