import { applyWorkflowDescription } from '../workflow-editor/state/apply-workflow-description';
import { normalizeWorkflowDescription } from '../workflow-editor/workflow-description.schema';
import type { EditingDecision } from '../workflow-editor/state/workflow-editing-transitions';
import { DesktopDelivery } from './desktop-delivery';
import { DesktopUpdateBanner } from './desktop-update-banner';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DestroyRef } from '@angular/core';
import { WorkspaceAccess } from '../workspace-access/workspace-access';
import { WorkflowCanvas } from '../workflow-editor/workflow-canvas';
import { ports } from '../workflow-editor/workflow-graph.rules';
import {
  applyWorkflowEdit,
  type EditingSession,
  type WorkflowEdit,
} from '../workflow-editor/state/workflow-editing-transitions';
import { moveWorkflowHistory } from '../workflow-editor/state/workflow-history-transitions';
import type { WorkflowNode } from '../workflow-editor/workflow-draft';
import { DesktopDraftStorage, type DesktopEntry } from './desktop-draft-storage';
import type { DesktopDraft } from './desktop-draft';
import { DesktopDraftHandoff, DesktopDraftReconnect } from './desktop-draft-reconnect';
@Component({
  selector: 'app-desktop-local-workspace',
  imports: [ReactiveFormsModule, RouterLink, WorkflowCanvas, DesktopUpdateBanner],
  templateUrl: './desktop-local-workspace.html',
  styleUrl: './desktop-local-workspace.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DesktopLocalWorkspace {
  private readonly delivery = inject(DesktopDelivery);
  private readonly storage = inject(DesktopDraftStorage);
  private readonly reconnectService = inject(DesktopDraftReconnect);
  private readonly handoffService = inject(DesktopDraftHandoff);
  private readonly access = inject(WorkspaceAccess);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly listing = signal(this.storage.list());
  protected readonly record = signal<DesktopDraft | null>(null);
  protected readonly session = signal<EditingSession>({
    id: crypto.randomUUID(),
    frame: null,
    baseline: null,
    undo: [],
    redo: [],
  });
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  protected readonly notice = signal('');
  protected readonly protectedLocally = signal(false);
  protected readonly review = signal<{ epoch: number; message: string } | null>(null);
  protected readonly descriptionControl = new FormControl('', { nonNullable: true });
  protected readonly descriptionError = signal('');
  protected readonly nameControl = new FormControl('', { nonNullable: true });
  protected readonly labelControl = new FormControl('', { nonNullable: true });
  protected readonly credential = new FormControl('', { nonNullable: true });
  protected readonly sourceControl = new FormControl('', { nonNullable: true });
  protected readonly targetControl = new FormControl('', { nonNullable: true });
  protected readonly selected = computed(
    () =>
      this.session().frame?.draft.nodes.find(
        (n) => n.id === this.session().frame?.selectedNodeId,
      ) ?? null,
  );
  protected readonly blocked = computed(() => this.busy() || !!this.review());
  protected readonly kinds = ['input', 'agent', 'condition', 'output'] as const;
  protected readonly sources = computed(
    () =>
      this.session().frame?.draft.nodes.flatMap((n) =>
        ports(n).outputs.map((p) => ({ value: n.id + ':' + p.id, label: n.label + ' / ' + p.id })),
      ) ?? [],
  );
  protected readonly targets = computed(
    () =>
      this.session().frame?.draft.nodes.flatMap((n) =>
        ports(n).inputs.map((p) => ({ value: n.id + ':' + p.id, label: n.label + ' / ' + p.id })),
      ) ?? [],
  );
  private handingOff = false;
  constructor() {
    this.access.enterLocalMode();
  }
  protected refresh(): void {
    this.listing.set(this.storage.list());
  }
  private resetInputs(): void {
    this.nameControl.setValue(this.session().frame?.draft.name ?? '');
    this.descriptionControl.setValue(this.session().frame?.draft.description ?? '');
    this.descriptionError.set('');
    this.labelControl.setValue(this.selected()?.label ?? '');
    this.sourceControl.setValue('');
    this.targetControl.setValue('');
  }
  private resolveInput(except: 'name' | 'description' | 'label' | 'ports' | null = null): boolean {
    const frame = this.session().frame;
    const dirty =
      !!frame &&
      ((except !== 'description' &&
        this.descriptionControl.value !== (frame.draft.description ?? '')) ||
        (except !== 'name' && this.nameControl.value !== frame.draft.name) ||
        (except !== 'label' &&
          !!this.selected() &&
          this.labelControl.value !== this.selected()?.label) ||
        (except !== 'ports' && (!!this.sourceControl.value || !!this.targetControl.value)));
    if (!dirty) return true;
    if (!window.confirm('Discard unapplied local form input? Applied edits will remain.'))
      return false;
    this.resetInputs();
    return true;
  }
  protected open(entry: DesktopEntry): void {
    const read = this.storage.read(entry.key);
    if (read.kind !== 'valid') {
      this.error.set(read.kind === 'empty' ? 'The local copy no longer exists.' : read.message);
      return;
    }
    if (
      !window.confirm(
        'Open this local copy? Anyone using this browser profile can read, edit or remove it without a workspace credential.',
      )
    )
      return;
    this.record.set(read.record);
    this.session.set({
      id: crypto.randomUUID(),
      frame: structuredClone(read.record.frame),
      baseline: null,
      undo: [],
      redo: [],
    });
    this.review.set(null);
    this.error.set('');
    this.notice.set('Local copy opened. No API access is active.');
    this.protectedLocally.set(true);
    this.resetInputs();
  }
  protected protect(): boolean {
    const record = this.record(),
      frame = this.session().frame;
    if (!record || !frame) return true;
    const next: DesktopDraft = {
      ...record,
      frame: structuredClone(frame),
      capturedAt: new Date().toISOString(),
    };
    this.record.set(next);
    const written = this.storage.write(next);
    this.protectedLocally.set(written.ok);
    this.error.set(written.ok ? '' : written.message);
    if (written.ok)
      this.notice.set('Applied edits protected in this browser. Server save is not confirmed.');
    return written.ok;
  }
  private apply(edit: WorkflowEdit): void {
    if (this.blocked()) return;
    this.commitOutcome(applyWorkflowEdit(this.session(), edit));
  }
  private commitOutcome(outcome: EditingDecision): void {
    if (outcome.kind === 'rejected') {
      this.error.set(outcome.message);
      return;
    }
    if (outcome.kind === 'accepted') {
      this.session.set(outcome.session);
      this.protect();
    }
    this.resetInputs();
  }
  protected describe(): void {
    if (this.blocked()) return;
    const raw = this.descriptionControl.value,
      normalized = normalizeWorkflowDescription(raw);
    if (!normalized.ok) {
      this.descriptionError.set(normalized.message);
      return;
    }
    if (!this.resolveInput('description')) return;
    this.descriptionControl.setValue(raw);
    this.commitOutcome(applyWorkflowDescription(this.session(), raw, { resolved: true }));
  }
  protected rename(): void {
    const name = this.nameControl.value;
    if (!this.resolveInput('name')) return;
    this.apply({ kind: 'rename', name });
  }
  protected configure(): void {
    const node = this.selected();
    if (!node) return;
    const label = this.labelControl.value;
    if (!this.resolveInput('label')) return;
    this.apply({ kind: 'configure-node', node: { ...node, label } });
  }
  protected select(id: string): void {
    if (
      this.blocked() ||
      !this.resolveInput() ||
      !this.session().frame?.draft.nodes.some((n) => n.id === id)
    )
      return;
    const frame = structuredClone(this.session().frame!);
    frame.selectedNodeId = id;
    this.session.update((s) => ({ ...s, frame }));
    this.protect();
    this.resetInputs();
  }
  protected add(kind: WorkflowNode['kind']): void {
    if (!this.resolveInput()) return;
    this.apply({
      kind: 'add-node',
      node: {
        id: crypto.randomUUID(),
        kind,
        label: 'New ' + kind,
        ...(kind === 'agent' ? { operation: 'plan' as const } : {}),
      },
    });
  }
  protected removeNode(): void {
    const node = this.selected();
    if (node && this.resolveInput()) this.apply({ kind: 'remove-node', id: node.id });
  }
  protected connect(): void {
    const source = this.sourceControl.value,
      target = this.targetControl.value;
    if (!this.resolveInput('ports')) return;
    const [sourceNodeId, sourcePort] = source.split(':');
    const [targetNodeId, targetPort] = target.split(':');
    this.apply({
      kind: 'connect',
      connection: { id: crypto.randomUUID(), sourceNodeId, sourcePort, targetNodeId, targetPort },
    });
  }
  protected removeConnection(id: string): void {
    if (this.resolveInput()) this.apply({ kind: 'remove-connection', id });
  }
  protected history(direction: 'undo' | 'redo'): void {
    if (this.blocked() || !this.resolveInput()) return;
    const result = moveWorkflowHistory(this.session(), direction);
    if (result.kind === 'accepted') {
      this.session.set(result.session);
      this.protect();
      this.resetInputs();
    } else if (result.kind === 'rejected') this.error.set(result.message);
  }
  protected discard(entry: DesktopEntry): void {
    if (!window.confirm('Remove only this desktop copy from this browser profile?')) return;
    const result = this.storage.remove(entry.key, true);
    this.error.set(result.ok ? '' : result.message);
    this.refresh();
  }
  protected closeDraft(): void {
    if (!this.canLeaveLocal()) return;
    this.record.set(null);
    this.session.set({ id: crypto.randomUUID(), frame: null, baseline: null, undo: [], redo: [] });
    this.review.set(null);
    this.refresh();
    this.notice.set('');
  }
  protected reloadForUpdate(): void {
    this.delivery.requestReload(() => this.prepareUpdateReload());
  }
  public prepareUpdateReload(): boolean {
    if (this.busy() || this.handingOff) return false;
    if (!window.confirm('Reload the application after protecting this local draft?')) return false;
    const frame = this.session().frame;
    const unapplied =
      !!frame &&
      (this.descriptionControl.value !== (frame.draft.description ?? '') ||
        this.nameControl.value !== frame.draft.name ||
        (!!this.selected() && this.labelControl.value !== this.selected()?.label) ||
        !!this.sourceControl.value ||
        !!this.targetControl.value ||
        !!this.credential.value);
    if (
      unapplied &&
      !window.confirm(
        'Discard unapplied local form input on reload? Only applied edits are recovered.',
      )
    )
      return false;
    const session = this.session(),
      epoch = this.access.epoch();
    if (!this.protect()) return false;
    const unchanged =
      session === this.session() &&
      epoch === this.access.epoch() &&
      !this.busy() &&
      !this.handingOff;
    if (!unchanged) {
      this.protectedLocally.set(false);
      this.error.set('The editing context changed. Protect the latest frame before reloading.');
    }
    return unchanged;
  }
  public canLeaveLocal(): boolean {
    if (this.handingOff) return true;
    if (this.busy() || !this.resolveInput() || !this.protect()) return false;
    this.access.enterLocalMode();
    this.handoffService.cancel();
    return true;
  }
  protected reconnect(): void {
    if (
      !this.record() ||
      this.blocked() ||
      !this.resolveInput() ||
      !this.protect() ||
      !this.credential.value
    )
      return;
    const credential = this.credential.value;
    this.credential.setValue('');
    this.busy.set(true);
    this.error.set('');
    this.reconnectService
      .verify(this.record()!, credential)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (review) => {
          this.busy.set(false);
          this.review.set(review);
          this.notice.set('Access verified. Review the handoff before any server save.');
        },
        error: (error: unknown) => {
          this.busy.set(false);
          this.error.set(
            error instanceof Error ? error.message : 'Reconnection could not be verified.',
          );
        },
      });
  }
  protected cancelReview(): void {
    this.review.set(null);
    this.access.enterLocalMode();
    this.notice.set('Continuing local editing. No API grant is active.');
  }
  protected handoff(): void {
    const review = this.review();
    if (!review || !this.protect()) return;
    if (
      !window.confirm(
        'Continue with this local frame in the verified editor? Existing scoped recovery for this same workflow will be replaced. No server save or run is submitted.',
      )
    )
      return;
    const result = this.handoffService.offer(this.record()!, review.epoch);
    if (!result.ok) {
      this.error.set(result.message);
      return;
    }
    this.handingOff = true;
    void this.router.navigateByUrl('/workflows').then((ok) => {
      if (!ok) {
        this.handingOff = false;
        this.handoffService.cancel();
        this.error.set('Navigation did not complete. Your local copy remains protected.');
      }
    });
  }
}
