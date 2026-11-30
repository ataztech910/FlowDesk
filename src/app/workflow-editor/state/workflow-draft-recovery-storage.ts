import { WorkspaceAccess } from '../../workspace-access/workspace-access';
import { inject, Injectable } from '@angular/core';
import {
  workflowDraftRecoverySchema,
  legacyWorkflowDraftRecoverySchema,
} from './workflow-draft-recovery.schema';
import type { WorkflowDraftRecovery } from './workflow-draft-recovery';

export const legacyWorkflowRecoveryKey = 'flowdesk.workflow-draft.v1';
export const scopedWorkflowRecoveryKey = (workspaceId: string, principalId: string) =>
  'flowdesk.workflow-draft.v2:' +
  encodeURIComponent(workspaceId) +
  ':' +
  encodeURIComponent(principalId);
export type RecoveryRead =
  | { kind: 'empty' }
  | { kind: 'legacy'; message: string }
  | { kind: 'valid'; record: WorkflowDraftRecovery }
  | { kind: 'invalid'; message: string }
  | { kind: 'unavailable'; message: string };
export type StorageOutcome = { ok: true } | { ok: false; message: string };

@Injectable({ providedIn: 'root' })
export class WorkflowDraftRecoveryStorage {
  private readonly access = inject(WorkspaceAccess);
  private key(): string | null {
    const scope = this.access.context();
    return scope ? scopedWorkflowRecoveryKey(scope.workspaceId, scope.principalId) : null;
  }
  claimLegacy(): StorageOutcome {
    const scope = this.access.context();
    const key = this.key();
    if (!scope?.canWrite || !key)
      return { ok: false, message: 'Only an operator may claim a legacy draft.' };
    try {
      const raw = localStorage.getItem(legacyWorkflowRecoveryKey);
      const parsed = legacyWorkflowDraftRecoverySchema.safeParse(raw ? JSON.parse(raw) : null);
      if (!parsed.success)
        return { ok: false, message: 'The legacy draft is invalid. Discard it deliberately.' };
      if (localStorage.getItem(key) !== null)
        return {
          ok: false,
          message: 'Resolve the scoped recovery record before claiming legacy work.',
        };
      const record = workflowDraftRecoverySchema.parse({
        ...parsed.data,
        formatVersion: 'v2',
        workspaceId: scope.workspaceId,
        principalId: scope.principalId,
      });
      localStorage.setItem(key, JSON.stringify(record));
      localStorage.removeItem(legacyWorkflowRecoveryKey);
      return { ok: true };
    } catch {
      return {
        ok: false,
        message: 'Legacy claim could not complete. Check recovery storage and retry deliberately.',
      };
    }
  }
  read(): RecoveryRead {
    const key = this.key();
    if (!key) return { kind: 'empty' };
    let raw: string | null;
    try {
      raw = window.localStorage.getItem(key);
    } catch {
      return {
        kind: 'unavailable',
        message: 'Local recovery unavailable. Browser storage could not be read.',
      };
    }
    if (raw === null) {
      try {
        if (this.access.canWrite() && localStorage.getItem(legacyWorkflowRecoveryKey) !== null)
          return {
            kind: 'legacy',
            message:
              'A legacy draft has no verified owner. Claim it explicitly for this operator or discard it.',
          };
      } catch {
        return { kind: 'unavailable', message: 'Legacy recovery could not be read.' };
      }
      return { kind: 'empty' };
    }
    try {
      const result = workflowDraftRecoverySchema.safeParse(JSON.parse(raw));
      if (
        result.success &&
        result.data.workspaceId === this.access.context()?.workspaceId &&
        result.data.principalId === this.access.context()?.principalId
      )
        return { kind: 'valid', record: result.data };
    } catch {
      /* Invalid JSON is rejected without deleting the record. */
    }
    return {
      kind: 'invalid',
      message:
        'The local recovery record is invalid or uses an unsupported format. Discard it deliberately to continue.',
    };
  }
  write(record: WorkflowDraftRecovery): StorageOutcome {
    const key = this.key();
    const scope = this.access.context();
    if (!key || !scope)
      return { ok: false, message: 'Verified access is required to protect a draft.' };
    const result = workflowDraftRecoverySchema.safeParse(record);
    if (
      !result.success ||
      result.data.workspaceId !== scope.workspaceId ||
      result.data.principalId !== scope.principalId
    )
      return { ok: false, message: 'The applied draft could not be prepared for local recovery.' };
    const existing = this.read();
    if (
      existing.kind === 'legacy' ||
      existing.kind === 'invalid' ||
      existing.kind === 'unavailable'
    )
      return { ok: false, message: existing.message };
    if (existing.kind === 'valid' && existing.record.frame.draft.id !== record.frame.draft.id)
      return {
        ok: false,
        message: 'Another local workflow record must be resolved before protecting this draft.',
      };
    try {
      window.localStorage.setItem(key, JSON.stringify(result.data));
      return { ok: true };
    } catch {
      return {
        ok: false,
        message: 'Local recovery could not be written. Latest applied edits are not protected.',
      };
    }
  }
  remove(workflowId?: string): StorageOutcome {
    const key = this.key();
    if (!key) return { ok: false, message: 'Verified access is required to remove a draft.' };
    const existing = this.read();
    if (existing.kind === 'legacy') {
      try {
        localStorage.removeItem(legacyWorkflowRecoveryKey);
        return { ok: true };
      } catch {
        return { ok: false, message: 'Legacy record could not be removed. Retry deliberately.' };
      }
    }
    if (existing.kind === 'empty') return { ok: true };
    if (existing.kind === 'unavailable') return { ok: false, message: existing.message };
    if (workflowId && (existing.kind !== 'valid' || existing.record.frame.draft.id !== workflowId))
      return {
        ok: false,
        message: 'The local record belongs to another editing context. Resolve it deliberately.',
      };
    try {
      window.localStorage.removeItem(key);
      return { ok: true };
    } catch {
      return {
        ok: false,
        message:
          'Local recovery could not be removed. An old record may be offered after reload; retry removal.',
      };
    }
  }
}
