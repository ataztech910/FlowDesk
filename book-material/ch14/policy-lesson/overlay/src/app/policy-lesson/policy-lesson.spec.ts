import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import {
  ActivatedRouteSnapshot,
  provideRouter,
  Router,
  RouterStateSnapshot,
} from '@angular/router';
import { of, Subject, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WorkspaceAccess } from '../workspace-access/workspace-access';
import { WorkspaceAccessContext } from '../workspace-access/access-context.schema';
import { cacheInterceptor } from './cache-interceptor';
import { authGuard, makeAuthGuard } from './auth-guard';
import { operatorPolicyConfig } from './generated-policy-config';
import { MCP_TOOL_PORT, McpOrchestrator } from './mcp-orchestrator';
const reader: WorkspaceAccessContext = {
  workspaceId: 'lesson',
  principalId: 'local-reader',
  canWrite: false,
  canRun: false,
};
const operator: WorkspaceAccessContext = {
  workspaceId: 'lesson',
  principalId: 'local-operator',
  canWrite: true,
  canRun: true,
};
const publicHeaders = { 'Cache-Control': 'public, max-age=60' };
describe('policy-generated cache and guard', () => {
  let http: HttpClient, controller: HttpTestingController;
  const context = signal<WorkspaceAccessContext | null>(null),
    epoch = signal(0);
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-08T12:00:00Z'));
    context.set(reader);
    epoch.set(1);
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([cacheInterceptor])),
        provideHttpClientTesting(),
        provideRouter([]),
        {
          provide: WorkspaceAccess,
          useValue: { context, epoch, active: () => context() !== null },
        },
      ],
    });
    http = TestBed.inject(HttpClient);
    controller = TestBed.inject(HttpTestingController);
  });
  afterEach(() => {
    controller.verify();
    TestBed.resetTestingModule();
    vi.useRealTimers();
  });
  function read(url = '/api/tasks', headers: Record<string, string> = {}) {
    const values: unknown[] = [];
    http.get(url, { headers }).subscribe((v) => values.push(v));
    return values;
  }
  function populate(headers: Record<string, string> = publicHeaders) {
    const values = read();
    controller.expectOne('/api/tasks').flush([{ id: 'one' }], { headers });
    return values;
  }
  it('reuses allowed public JSON and copies mutable response bodies', () => {
    const original = populate();
    (original[0] as { id: string }[])[0].id = 'changed';
    const cached = read();
    controller.expectNone('/api/tasks');
    expect(cached).toEqual([[{ id: 'one' }]]);
  });
  it('expires at the exact policy TTL', () => {
    populate();
    vi.advanceTimersByTime(29999);
    expect(read()).toHaveLength(1);
    controller.expectNone('/api/tasks');
    vi.advanceTimersByTime(1);
    read();
    controller.expectOne('/api/tasks').flush([], { headers: publicHeaders });
  });
  it('respects shorter server max-age and Age', () => {
    populate({ 'Cache-Control': 'public, max-age=10', Age: '8' });
    vi.advanceTimersByTime(2000);
    read();
    controller.expectOne('/api/tasks').flush([]);
  });
  it.each(['no-store', 'no-cache', 'private'])('does not store response %s', (directive) => {
    populate({ 'Cache-Control': `public, max-age=60, ${directive}` });
    read();
    controller.expectOne('/api/tasks').flush([]);
  });
  it('does not store Vary responses', () => {
    populate({ ...publicHeaders, Vary: 'Accept-Language' });
    read();
    controller.expectOne('/api/tasks').flush([]);
  });
  it('bypasses request no-store even when a cached value exists', () => {
    populate();
    read('/api/tasks', { 'Cache-Control': 'no-store' });
    controller.expectOne('/api/tasks').flush([]);
  });
  it('bypasses bearer requests and workflow API responses', () => {
    for (const [url, headers] of [
      ['/api/tasks', { Authorization: 'Bearer fixture-only' }],
      ['/api/workflows', {}],
    ] as const) {
      read(url, headers);
      controller.expectOne(url).flush([], { headers: publicHeaders });
      read(url, headers);
      controller.expectOne(url).flush([], { headers: publicHeaders });
    }
  });
  it('rejects foreign origins and deeper paths', () => {
    for (const url of ['https://elsewhere.invalid/api/tasks', '/api/tasks/extra']) {
      read(url);
      controller.expectOne(url).flush([], { headers: publicHeaders });
      read(url);
      controller.expectOne(url).flush([]);
    }
  });
  it('separates query strings in cache keys', () => {
    populate();
    read('/api/tasks?page=2');
    controller.expectOne('/api/tasks?page=2').flush([]);
  });
  it('clears cached data when access epoch changes', () => {
    populate();
    epoch.update((n) => n + 1);
    read();
    controller.expectOne('/api/tasks').flush([]);
  });
  it('does not admit an old in-flight response into a new access context', () => {
    read();
    const pending = controller.expectOne('/api/tasks');
    context.set(operator);
    epoch.update((n) => n + 1);
    pending.flush([], { headers: publicHeaders });
    read();
    controller.expectOne('/api/tasks').flush([]);
  });
  it('clears cache before a same-origin mutation', () => {
    populate();
    http.post('/api/tasks', {}).subscribe();
    controller.expectOne('/api/tasks').flush({});
    read();
    controller.expectOne('/api/tasks').flush([]);
  });
  it('does not cache failed reads or anonymous reads', () => {
    http.get('/api/tasks').subscribe({ error: () => {} });
    controller.expectOne('/api/tasks').flush({}, { status: 503, statusText: 'Unavailable' });
    context.set(null);
    read();
    controller.expectOne('/api/tasks').flush([], { headers: publicHeaders });
    read();
    controller.expectOne('/api/tasks').flush([]);
  });
  function guard(useOperator = false) {
    return TestBed.runInInjectionContext(() =>
      (useOperator ? makeAuthGuard(operatorPolicyConfig.auth) : authGuard)(
        {} as ActivatedRouteSnapshot,
        {} as RouterStateSnapshot,
      ),
    );
  }
  it('redirects an unauthenticated route activation using a UrlTree', () => {
    context.set(null);
    const result = guard();
    expect(TestBed.inject(Router).serializeUrl(result as never)).toBe('/');
  });
  it('accepts a reader under the original authentication-only policy', () => {
    expect(guard()).toBe(true);
  });
  it('enforces only the explicit role-condition variant', () => {
    expect(guard(true)).not.toBe(true);
    context.set(operator);
    expect(guard(true)).toBe(true);
  });
});
describe('MCP orchestrator policy throttle', () => {
  let invoke: ReturnType<typeof vi.fn>, service: McpOrchestrator;
  beforeEach(() => {
    vi.useFakeTimers();
    invoke = vi.fn(() => of({ ok: true }));
    TestBed.configureTestingModule({
      providers: [McpOrchestrator, { provide: MCP_TOOL_PORT, useValue: { invoke } }],
    });
    service = TestBed.inject(McpOrchestrator);
  });
  afterEach(() => {
    TestBed.resetTestingModule();
    vi.useRealTimers();
  });
  it('invokes first command, drops repeats, and accepts one after 750 ms', () => {
    service.ingest('first');
    service.ingest('dropped');
    vi.advanceTimersByTime(749);
    service.ingest('also dropped');
    expect(invoke).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1);
    service.ingest('next');
    expect(invoke.mock.calls).toEqual([
      ['task_ingest', 'first'],
      ['task_ingest', 'next'],
    ]);
  });
  it('does not queue a trailing invocation', () => {
    service.ingest('first');
    service.ingest('dropped');
    vi.advanceTimersByTime(1000);
    expect(invoke).toHaveBeenCalledTimes(1);
  });
  it('does not start overlapping tool work', () => {
    const pending = new Subject<unknown>();
    invoke.mockReturnValue(pending);
    service.ingest('first');
    vi.advanceTimersByTime(750);
    service.ingest('busy');
    expect(invoke).toHaveBeenCalledTimes(1);
    pending.complete();
    vi.advanceTimersByTime(750);
    service.ingest('next');
    expect(invoke).toHaveBeenCalledTimes(2);
  });
  it('keeps processing after an observable tool error', () => {
    invoke.mockReturnValueOnce(throwError(() => new Error('controlled tool failure')));
    service.ingest('first');
    vi.advanceTimersByTime(750);
    service.ingest('next');
    expect(invoke).toHaveBeenCalledTimes(2);
  });
  it('multiple result observers do not duplicate calls', () => {
    const a = vi.fn(),
      b = vi.fn();
    service.results$.subscribe(a);
    service.results$.subscribe(b);
    service.ingest('once');
    expect(invoke).toHaveBeenCalledTimes(1);
    expect(a).toHaveBeenCalledWith({ ok: true });
    expect(b).toHaveBeenCalledWith({ ok: true });
  });
  it('destroys the command subscription with its injector', () => {
    TestBed.resetTestingModule();
    service.ingest('late');
    expect(invoke).not.toHaveBeenCalled();
  });
});
