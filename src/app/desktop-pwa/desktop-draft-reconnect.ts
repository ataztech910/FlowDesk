import { inject, Injectable } from '@angular/core';
import { catchError, map, switchMap, throwError } from 'rxjs';
import { WorkspaceAccess } from '../workspace-access/workspace-access';
import { LoadWorkflowLibrary } from '../workflow-editor/persistence/load-workflow-library';
import type { WorkflowLibrary } from '../workflow-editor/persistence/workflow-library.schema';
import { WorkflowDraftRecoveryStorage } from '../workflow-editor/state/workflow-draft-recovery-storage';
import { workflowDraftRecoverySchema } from '../workflow-editor/state/workflow-draft-recovery.schema';
import type { WorkflowDraftRecovery } from '../workflow-editor/state/workflow-draft-recovery';
import type { DesktopDraft } from './desktop-draft';
import { desktopDraftSchema } from './desktop-draft.schema';
@Injectable({ providedIn: 'root' })
export class DesktopDraftReconnect {
  private readonly access = inject(WorkspaceAccess);
  private readonly library = inject(LoadWorkflowLibrary);
  verify(record: DesktopDraft, credential: string) {
    let ownerEpoch = this.access.epoch();
    return this.access.verify(credential).pipe(
      switchMap((scope) => {
        ownerEpoch = this.access.epoch();
        if (
          !scope.canWrite ||
          scope.workspaceId !== record.workspaceId ||
          scope.principalId !== record.principalId
        )
          throw Error('Scope mismatch: verify the same workspace and operator as the local copy.');
        const epoch = this.access.epoch();
        return this.library.execute().pipe(
          map((library) => {
            if (epoch !== this.access.epoch()) throw Error('Access changed while reconnecting.');
            return { library, epoch, message: this.review(record, library) };
          }),
        );
      }),
      catchError((error: unknown) => {
        if (ownerEpoch === this.access.epoch()) this.access.enterLocalMode();
        return throwError(() => error);
      }),
    );
  }
  review(record: DesktopDraft, library: WorkflowLibrary): string {
    const current = library.workflows.find((w) => w.draft.id === record.frame.draft.id);
    if (!current)
      return 'The workflow is absent from the current library. Review before explicit saving.';
    if (!record.rememberedSaved || current.revision !== record.rememberedSaved.revision)
      return 'The saved revision changed or its provenance is missing. Review before explicit saving.';
    return 'The remembered revision matches. Your local edits still require an explicit save.';
  }
}

@Injectable({ providedIn: 'root' })
export class DesktopDraftHandoff {
  private readonly access = inject(WorkspaceAccess);
  private readonly recovery = inject(WorkflowDraftRecoveryStorage);
  private pending: { record: WorkflowDraftRecovery; epoch: number } | null = null;
  offer(record: DesktopDraft, epoch: number): { ok: boolean; message: string } {
    const parsed = desktopDraftSchema.safeParse(record),
      scope = this.access.context();
    if (
      !parsed.success ||
      !scope?.canWrite ||
      epoch !== this.access.epoch() ||
      scope.workspaceId !== record.workspaceId ||
      scope.principalId !== record.principalId
    )
      return { ok: false, message: 'The verified context changed. Reconnect again.' };
    const previous = this.recovery.read();
    if (
      previous.kind !== 'empty' &&
      (previous.kind !== 'valid' || previous.record.frame.draft.id !== record.frame.draft.id)
    )
      return {
        ok: false,
        message:
          'Another scoped recovery record needs resolution in the verified editor first. Your desktop copy is retained.',
      };
    const { formatVersion: _format, enabledAt: _enabled, ...data } = parsed.data;
    const recovery = workflowDraftRecoverySchema.parse({ ...data, formatVersion: 'v2' });
    const written = this.recovery.write(recovery);
    if (!written.ok) return written;
    const confirmed = this.recovery.read();
    if (confirmed.kind !== 'valid' || JSON.stringify(confirmed.record) !== JSON.stringify(recovery))
      return {
        ok: false,
        message: 'Scoped recovery could not be confirmed; the desktop copy remains.',
      };
    this.pending = { record: structuredClone(recovery), epoch };
    return { ok: true, message: '' };
  }
  take(): WorkflowDraftRecovery | null {
    const pending = this.pending;
    this.pending = null;
    const scope = this.access.context();
    return pending &&
      scope?.canWrite &&
      pending.epoch === this.access.epoch() &&
      scope.workspaceId === pending.record.workspaceId &&
      scope.principalId === pending.record.principalId
      ? structuredClone(pending.record)
      : null;
  }
  cancel(): void {
    this.pending = null;
  }
}
