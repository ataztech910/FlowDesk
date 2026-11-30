import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { firstValueFrom } from 'rxjs';
import { SaveAgentPersona } from './save-agent-persona';
import { SaveWorkflowDefinition } from './save-workflow-definition';
import { LoadWorkflowLibrary } from './load-workflow-library';

describe('persistence HTTP operations', () => {
  let http: HttpTestingController;
  const draft = { id: 'draft/one', name: 'Unfinished', nodes: [], connections: [] };
  const persona = {
    id: 'planner',
    name: ' Planner ',
    role: 'Plan',
    instructions: 'Plan steps',
    modelProfile: { provider: 'educational', model: 'v1' },
  };
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  it('saves an incomplete draft lazily without mutating its caller', async () => {
    const original = structuredClone(draft);
    const operation = TestBed.inject(SaveWorkflowDefinition).execute(draft);
    http.expectNone('/api/workflows/draft%2Fone');
    const result = firstValueFrom(operation);
    const request = http.expectOne('/api/workflows/draft%2Fone');
    expect(request.request.method).toBe('PUT');
    expect(request.request.body).toEqual(draft);
    request.flush({ draft, revision: 'r1' });
    await expect(result).resolves.toEqual({ draft, revision: 'r1' });
    expect(draft).toEqual(original);
  });
  it('validates and trims persona text without changing form data', async () => {
    const result = firstValueFrom(TestBed.inject(SaveAgentPersona).execute(persona));
    const request = http.expectOne('/api/personas/planner');
    expect(request.request.body.name).toBe('Planner');
    request.flush(request.request.body);
    expect((await result).name).toBe('Planner');
    expect(persona.name).toBe(' Planner ');
  });
  it('rejects invalid input without HTTP', async () => {
    await expect(
      firstValueFrom(TestBed.inject(SaveAgentPersona).execute({ ...persona, name: ' ' })),
    ).rejects.toMatchObject({ kind: 'invalid-input' });
    await expect(
      firstValueFrom(TestBed.inject(SaveWorkflowDefinition).execute({ ...draft, name: '' })),
    ).rejects.toMatchObject({ kind: 'invalid-input' });
    http.expectNone(() => true);
  });
  it('does not accept another workflow identity', async () => {
    const result = firstValueFrom(TestBed.inject(SaveWorkflowDefinition).execute(draft));
    http
      .expectOne('/api/workflows/draft%2Fone')
      .flush({ draft: { ...draft, id: 'other' }, revision: 'r1' });
    await expect(result).rejects.toMatchObject({ kind: 'invalid-response' });
  });
  it('does not accept another persona identity', async () => {
    const result = firstValueFrom(TestBed.inject(SaveAgentPersona).execute(persona));
    http.expectOne('/api/personas/planner').flush({ ...persona, id: 'other' });
    await expect(result).rejects.toMatchObject({ kind: 'invalid-response' });
  });
  it('rejects malformed successful saves', async () => {
    const result = firstValueFrom(TestBed.inject(SaveWorkflowDefinition).execute(draft));
    http.expectOne('/api/workflows/draft%2Fone').flush({ draft });
    await expect(result).rejects.toMatchObject({ kind: 'invalid-response' });
  });
  it('distinguishes an empty library from a malformed response', async () => {
    const service = TestBed.inject(LoadWorkflowLibrary);
    const empty = firstValueFrom(service.execute());
    http.expectOne('/api/workflow-library').flush({ personas: [], workflows: [] });
    await expect(empty).resolves.toEqual({ personas: [], workflows: [] });
    const invalid = firstValueFrom(service.execute());
    http.expectOne('/api/workflow-library').flush({});
    await expect(invalid).rejects.toMatchObject({ kind: 'invalid-response' });
  });
  it('reports transport failure without retry or fabricated results', async () => {
    const result = firstValueFrom(TestBed.inject(LoadWorkflowLibrary).execute());
    http.expectOne('/api/workflow-library').error(new ProgressEvent('error'));
    await expect(result).rejects.toMatchObject({ kind: 'transport' });
    http.expectNone('/api/workflow-library');
  });
  it('validates server errors and preserves failed-save input', async () => {
    const original = structuredClone(draft);
    const result = firstValueFrom(TestBed.inject(SaveWorkflowDefinition).execute(draft));
    http
      .expectOne('/api/workflows/draft%2Fone')
      .flush(
        { code: 'storage-failure', message: 'Save failed.' },
        { status: 500, statusText: 'Error' },
      );
    await expect(result).rejects.toMatchObject({
      kind: 'server',
      serverError: { code: 'storage-failure' },
    });
    expect(draft).toEqual(original);
    const malformed = firstValueFrom(TestBed.inject(LoadWorkflowLibrary).execute());
    http
      .expectOne('/api/workflow-library')
      .flush('not a contract', { status: 500, statusText: 'Error' });
    await expect(malformed).rejects.toMatchObject({ kind: 'invalid-response' });
  });
  it('performs a fresh validated GET for every library subscription instead of replaying an old response', async () => {
    const operation = TestBed.inject(LoadWorkflowLibrary).execute();
    const first = firstValueFrom(operation);
    http.expectOne('/api/workflow-library').flush({ personas: [], workflows: [] });
    await expect(first).resolves.toEqual({ personas: [], workflows: [] });
    const second = firstValueFrom(operation);
    http
      .expectOne('/api/workflow-library')
      .flush({ personas: [{ ...persona, name: 'Changed after first load' }], workflows: [] });
    await expect(second).resolves.toMatchObject({
      personas: [{ name: 'Changed after first load' }],
    });
  });
});
