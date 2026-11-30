import { signal } from '@angular/core';
import type { SavedWorkflow } from '../persistence/saved-workflow.schema';
import type { WorkflowRunRequest } from './workflow-run-request.schema';

// Per-editor, memory-only. Never serialize this owner into draft recovery.
export class WorkflowRunRetry {
  readonly submission = signal<{
    workflow: SavedWorkflow;
    request: WorkflowRunRequest;
    epoch: number;
  } | null>(null);
  readonly uncertain = signal(false);
  readonly postAttempts = signal(0);
  readonly getAttempts = signal(0);
  private inspectedId = '';
  begin(workflow: SavedWorkflow, request: WorkflowRunRequest, epoch: number): void {
    this.submission.set(structuredClone({ workflow, request, epoch }));
    this.postAttempts.set(0);
    this.uncertain.set(false);
  }
  attemptPost(epoch: number): boolean {
    if (!this.submission() || this.submission()!.epoch !== epoch || this.postAttempts() >= 2)
      return false;
    this.postAttempts.update((value) => value + 1);
    this.uncertain.set(false);
    return true;
  }
  inspect(id: string): void {
    this.inspectedId = id;
    this.getAttempts.set(0);
  }
  attemptGet(id: string): boolean {
    if (id !== this.inspectedId || this.getAttempts() >= 3) return false;
    this.getAttempts.update((value) => value + 1);
    return true;
  }
}
