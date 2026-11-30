import { computed, inject, Injectable, Injector, signal } from '@angular/core';
import { HttpBackend, HttpClient, HttpHeaders } from '@angular/common/http';
import { Router } from '@angular/router';
import { map, Observable } from 'rxjs';
import { workspaceAccessContextSchema, type WorkspaceAccessContext } from './access-context.schema';
@Injectable({ providedIn: 'root' })
export class WorkspaceAccess {
  private readonly injector = inject(Injector);
  private credential = '';
  private readonly grant = signal<WorkspaceAccessContext | null>(null);
  private readonly epochState = signal(0);
  private readonly suspended = signal<{ scope: WorkspaceAccessContext; record: unknown } | null>(
    null,
  );
  private lossHandler: (() => unknown) | null = null;
  readonly context = this.grant.asReadonly();
  readonly epoch = this.epochState.asReadonly();
  readonly active = computed(() => this.context() !== null);
  readonly canWrite = computed(() => this.context()?.canWrite === true);
  readonly canRun = computed(() => this.context()?.canRun === true);
  readonly hasSuspended = computed(() => this.suspended() !== null);
  verify(credential: string): Observable<WorkspaceAccessContext> {
    const generation = this.epoch();
    // Bypass access interception for this explicit authentication exchange only.
    return new HttpClient(this.injector.get(HttpBackend))
      .get<unknown>('/api/workspace-access', {
        headers: new HttpHeaders({ Authorization: 'Bearer ' + credential }),
      })
      .pipe(
        map((value) => {
          if (generation !== this.epoch()) throw new Error('Access verification was superseded.');
          const parsed = workspaceAccessContextSchema.safeParse(value);
          if (!parsed.success) throw new Error('The workspace access response is invalid.');
          const held = this.suspended();
          if (
            held &&
            (held.scope.workspaceId !== parsed.data.workspaceId ||
              held.scope.principalId !== parsed.data.principalId)
          )
            throw new Error(
              'Suspended edits belong to another access scope. Verify the same grant or discard the suspended draft deliberately.',
            );
          this.credential = credential;
          this.epochState.update((v) => v + 1);
          this.grant.set(parsed.data);
          return parsed.data;
        }),
      );
  }
  enterLocalMode(): void {
    this.clear();
  }
  authorization(): string | null {
    return this.active() ? 'Bearer ' + this.credential : null;
  }
  registerLossHandler(handler: () => unknown): () => void {
    this.lossHandler = handler;
    return () => {
      if (this.lossHandler === handler) this.lossHandler = null;
    };
  }
  suspend(epoch: number): void {
    if (epoch !== this.epoch()) return;
    const scope = this.context();
    const record = this.lossHandler?.();
    if (scope && record)
      this.suspended.set({ scope: structuredClone(scope), record: structuredClone(record) });
    this.clear();
    void this.injector.get(Router).navigateByUrl('/workspace-access');
  }
  takeSuspended(): unknown {
    const held = this.suspended(),
      scope = this.context();
    if (
      !held ||
      !scope ||
      held.scope.workspaceId !== scope.workspaceId ||
      held.scope.principalId !== scope.principalId
    )
      return null;
    this.suspended.set(null);
    return structuredClone(held.record);
  }
  discardSuspended(): void {
    this.suspended.set(null);
  }
  lock(): void {
    this.clear();
    void this.injector.get(Router).navigateByUrl('/workspace-access');
  }
  private clear(): void {
    this.epochState.update((v) => v + 1);
    this.credential = '';
    this.grant.set(null);
  }
}
