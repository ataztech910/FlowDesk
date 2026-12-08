import { DestroyRef, inject, Injectable, InjectionToken } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { catchError, defer, EMPTY, exhaustMap, Observable, Subject, throttleTime } from 'rxjs';
import { policyConfig } from './generated-policy-config';
export interface McpToolPort {
  invoke(tool: string, input: string): Observable<unknown>;
}
export const MCP_TOOL_PORT = new InjectionToken<McpToolPort>('Lesson-only MCP tool port');
@Injectable()
export class McpOrchestrator {
  private readonly port = inject(MCP_TOOL_PORT);
  private readonly commands = new Subject<string>();
  private readonly results = new Subject<unknown>();
  readonly results$ = this.results.asObservable();
  constructor() {
    const p = policyConfig.throttle;
    this.commands
      .pipe(
        throttleTime(p.windowMs, undefined, { leading: p.leading, trailing: p.trailing }),
        exhaustMap((input) =>
          defer(() => this.port.invoke(p.tool, input)).pipe(catchError(() => EMPTY)),
        ),
        takeUntilDestroyed(inject(DestroyRef)),
      )
      .subscribe((value) => this.results.next(value));
  }
  ingest(input: string): void {
    this.commands.next(input);
  }
}
