import { inject, Injectable } from '@angular/core';
import { WorkspaceAccess } from '../workspace-access/workspace-access';
import type { WorkflowEditingFrame } from '../workflow-editor/state/workflow-editing-frame';
import type { SavedWorkflow } from '../workflow-editor/persistence/saved-workflow.schema';
import type { WorkspaceAccessContext } from '../workspace-access/access-context.schema';
import { desktopDraftSchema } from './desktop-draft.schema';
import type { DesktopDraft } from './desktop-draft';
export const desktopPrefix = 'flowdesk.desktop-draft.v1:';
export const desktopKey = (workspace: string, principal: string) =>
  desktopPrefix + encodeURIComponent(workspace) + ':' + encodeURIComponent(principal);
export const desktopRecordLimit = 1024 * 1024;
export type DesktopRead =
  | { kind: 'valid'; record: DesktopDraft }
  | { kind: 'empty' }
  | { kind: 'invalid' | 'unavailable'; message: string };
export type DesktopWrite = { ok: true } | { ok: false; message: string };
export interface DesktopEntry {
  key: string;
  result: DesktopRead;
}
@Injectable({ providedIn: 'root' })
export class DesktopDraftStorage {
  private readonly access = inject(WorkspaceAccess);
  read(key: string): DesktopRead {
    if (!key.startsWith(desktopPrefix))
      return { kind: 'invalid', message: 'This is not a desktop-copy key.' };
    try {
      const raw = localStorage.getItem(key);
      if (raw === null) return { kind: 'empty' };
      if (new TextEncoder().encode(raw).byteLength > desktopRecordLimit)
        return { kind: 'invalid', message: 'Local record exceeds the 1 MiB limit.' };
      const parsed = desktopDraftSchema.safeParse(JSON.parse(raw));
      if (!parsed.success || desktopKey(parsed.data.workspaceId, parsed.data.principalId) !== key)
        return {
          kind: 'invalid',
          message: 'The local record has an invalid format, graph or scope.',
        };
      return { kind: 'valid', record: parsed.data };
    } catch (error) {
      return error instanceof SyntaxError
        ? { kind: 'invalid', message: 'The local record contains invalid JSON.' }
        : { kind: 'unavailable', message: 'Browser storage could not be read.' };
    }
  }
  list(): { entries: DesktopEntry[]; error: string } {
    try {
      const keys: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key?.startsWith(desktopPrefix)) keys.push(key);
      }
      return { entries: keys.sort().map((key) => ({ key, result: this.read(key) })), error: '' };
    } catch {
      return {
        entries: [],
        error: 'Browser storage is unavailable. Local copies cannot be listed.',
      };
    }
  }
  write(record: DesktopDraft, replaceWorkflow = false): DesktopWrite {
    const parsed = desktopDraftSchema.safeParse(record);
    if (!parsed.success)
      return { ok: false, message: 'The applied frame could not be prepared for local storage.' };
    const key = desktopKey(record.workspaceId, record.principalId);
    const existing = this.read(key);
    if (existing.kind === 'invalid' || existing.kind === 'unavailable')
      return { ok: false, message: existing.message };
    if (
      existing.kind === 'valid' &&
      existing.record.frame.draft.id !== record.frame.draft.id &&
      !replaceWorkflow
    )
      return {
        ok: false,
        message: 'Another workflow uses this local-copy slot. Confirm replacement deliberately.',
      };
    try {
      const raw = JSON.stringify(parsed.data);
      if (new TextEncoder().encode(raw).byteLength > desktopRecordLimit)
        return { ok: false, message: 'Applied edits exceed the 1 MiB local-copy limit.' };
      localStorage.setItem(key, raw);
      if (localStorage.getItem(key) !== raw || this.read(key).kind !== 'valid')
        throw Error('Readback failed');
      return { ok: true };
    } catch {
      return {
        ok: false,
        message:
          'Local copy not confirmed. Latest applied edits remain in memory; retry before leaving.',
      };
    }
  }
  prepare(
    frame: WorkflowEditingFrame,
    rememberedSaved: SavedWorkflow | undefined,
    consent: boolean,
    replaceWorkflow = false,
  ): DesktopWrite {
    const scope = this.access.context();
    if (!scope?.canWrite || !consent)
      return {
        ok: false,
        message: 'Verified operator access and explicit local-copy consent are required.',
      };
    const current = this.read(desktopKey(scope.workspaceId, scope.principalId));
    const now = new Date().toISOString();
    return this.write(
      {
        formatVersion: 'desktop-v1',
        workspaceId: scope.workspaceId,
        principalId: scope.principalId,
        enabledAt:
          current.kind === 'valid' && current.record.frame.draft.id === frame.draft.id
            ? current.record.enabledAt
            : now,
        capturedAt: now,
        frame: structuredClone(frame),
        ...(rememberedSaved ? { rememberedSaved: structuredClone(rememberedSaved) } : {}),
      },
      replaceWorkflow,
    );
  }
  sync(
    scope: WorkspaceAccessContext,
    frame: WorkflowEditingFrame,
    rememberedSaved?: SavedWorkflow,
  ): DesktopWrite | null {
    const existing = this.read(desktopKey(scope.workspaceId, scope.principalId));
    if (existing.kind === 'empty') return null;
    if (existing.kind !== 'valid') return { ok: false, message: existing.message };
    if (existing.record.frame.draft.id !== frame.draft.id) return null;
    return this.write({
      ...existing.record,
      frame: structuredClone(frame),
      capturedAt: new Date().toISOString(),
      ...(rememberedSaved ? { rememberedSaved: structuredClone(rememberedSaved) } : {}),
    });
  }
  remove(key: string, confirmed: boolean): DesktopWrite {
    if (!confirmed || !key.startsWith(desktopPrefix))
      return { ok: false, message: 'Select a desktop copy and confirm removal.' };
    try {
      localStorage.removeItem(key);
      if (localStorage.getItem(key) !== null) throw Error('Removal not confirmed');
      return { ok: true };
    } catch {
      return { ok: false, message: 'The local copy could not be removed. Retry deliberately.' };
    }
  }
}
