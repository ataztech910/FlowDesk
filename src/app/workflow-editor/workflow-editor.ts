import { normalizeWorkflowDescription } from './workflow-description.schema';
import { DesktopDelivery } from '../desktop-pwa/desktop-delivery';
import { DesktopUpdateBanner } from '../desktop-pwa/desktop-update-banner';
import { classifyServiceFeedback } from './feedback/service-feedback';
import { WorkflowRunRetry } from './runs/workflow-run-retry';
import { WorkspaceAccess } from '../workspace-access/workspace-access';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  signal,
  inject,
  DestroyRef,
  ElementRef,
  viewChild,
} from '@angular/core';
import { JsonPipe } from '@angular/common';
import { z } from 'zod';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Observable, take } from 'rxjs';
import { LoadWorkflowLibrary } from './persistence/load-workflow-library';
import { SaveAgentPersona } from './persistence/save-agent-persona';
import { SaveWorkflowDefinition } from './persistence/save-workflow-definition';
import { SavedWorkflow } from './persistence/saved-workflow.schema';
import { SubmitWorkflowRun } from './runs/submit-workflow-run';
import { GetWorkflowRun } from './runs/get-workflow-run';
import { WorkflowRun } from './runs/workflow-run.schema';
import { WorkflowRunReceipt } from './runs/workflow-run-receipt.schema';
import { RunServiceFailure } from './runs/run-service-error.schema';
import { RouterLink } from '@angular/router';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import type { AgentPersona } from './agent-persona';
import { PersonaForm } from './persona-form';
import type { WorkflowDraft, WorkflowNode } from './workflow-draft';
import { workflowDraftSchema } from './workflow-draft.schema';
import { connectionProblem, graphProblems, ports } from './workflow-graph.rules';
import { WorkflowCanvas } from './workflow-canvas';
import { workflowDemo } from './workflow-demo';
import { WorkflowEditorState } from './state/workflow-editor-state';
import type { RequestExpectation } from './state/editor-service-completion';
import { workflowRunRequestSchema } from './runs/workflow-run-request.schema';

@Component({
  selector: 'app-workflow-editor',
  imports: [
    RouterLink,
    PersonaForm,
    ReactiveFormsModule,
    WorkflowCanvas,
    JsonPipe,
    DesktopUpdateBanner,
  ],
  templateUrl: './workflow-editor.html',
  styleUrl: './workflow-editor.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [WorkflowEditorState],
})
export class WorkflowEditor {
  private readonly delivery = inject(DesktopDelivery);
  protected readonly access = inject(WorkspaceAccess);
  private readonly destroyRef = inject(DestroyRef);
  private readonly loadLibraryService = inject(LoadWorkflowLibrary);
  private readonly savePersonaService = inject(SaveAgentPersona);
  private readonly saveWorkflowService = inject(SaveWorkflowDefinition);
  private readonly submitService = inject(SubmitWorkflowRun);
  private readonly getRunService = inject(GetWorkflowRun);
  private readonly personaHeading = viewChild<ElementRef<HTMLElement>>('personasHeading');
  private readonly canvasHeading = viewChild<ElementRef<HTMLElement>>('canvasHeading');
  protected readonly state = inject(WorkflowEditorState);
  protected readonly ready = this.state.ready;
  protected readonly busy = this.state.busy;
  protected readonly serviceError = this.state.serviceError;
  protected readonly personaError = this.state.personaError;
  protected readonly notice = this.state.notice;
  protected readonly workflows = this.state.workflows;
  protected readonly saved = this.state.saved;
  protected readonly dirty = this.state.dirty;
  protected readonly blocked = this.state.blocked;
  protected readonly idea = this.state.idea;
  protected readonly runId = this.state.runId;
  protected readonly receipt = this.state.receipt;
  protected readonly run = this.state.run;
  protected readonly inspectorMode = this.state.inspectorMode;
  protected readonly runStepId = this.state.runStepId;
  protected readonly runStep = this.state.runStep;
  protected readonly personas = this.state.personas;
  protected readonly formOpen = this.state.formOpen;
  protected readonly editingPersona = this.state.editingPersona;
  protected readonly hasDraft = this.state.hasDraft;
  protected readonly draft = this.state.draft;
  protected readonly selectedId = this.state.selectedId;
  protected readonly selectedNode = this.state.selectedNode;
  protected readonly graphError = this.state.graphError;
  protected readonly draftProblems = this.state.draftProblems;
  protected readonly sources = this.state.sources;
  protected readonly targets = this.state.targets;
  protected readonly nodeEdits = signal(false);
  protected readonly descriptionInput = signal('');
  protected readonly descriptionControl = new FormControl('', { nonNullable: true });
  protected readonly descriptionError = signal('');
  protected readonly descriptionEdits = computed(
    () => this.hasDraft() && this.descriptionInput() !== (this.draft().description ?? ''),
  );
  protected readonly nameInput = signal('Untitled workflow');
  protected readonly nameControl = new FormControl('Untitled workflow', { nonNullable: true });
  protected readonly nameEdits = computed(
    () => this.hasDraft() && this.nameInput() !== this.draft().name,
  );
  protected readonly retry = new WorkflowRunRetry();
  protected readonly canRun = computed(
    () =>
      !this.retry.uncertain() &&
      this.access.canRun() &&
      this.state.runReady() &&
      !this.nodeEdits() &&
      !(this.nameEdits() || this.descriptionEdits()),
  );
  protected readonly kinds = ['input', 'agent', 'condition', 'output'] as const;
  protected readonly nodeForm = new FormGroup({
    label: new FormControl('', { nonNullable: true }),
    operation: new FormControl<'plan' | 'review'>('plan', { nonNullable: true }),
    personaId: new FormControl('', { nonNullable: true }),
  });
  protected readonly connectionForm = new FormGroup({
    source: new FormControl('', { nonNullable: true }),
    target: new FormControl('', { nonNullable: true }),
  });
  protected readonly demo = workflowDemo;
  protected readonly demoVisible = computed(() => this.inspectorMode() === 'demo');
  protected readonly demoStepId = this.state.demoStepId;
  protected readonly demoStep = this.state.demoStep;

  constructor() {
    effect(() => {
      if (this.blocked() || this.formOpen()) this.nameControl.disable({ emitEvent: false });
      else this.nameControl.enable({ emitEvent: false });
    });
    effect(() => {
      if (this.blocked() || this.formOpen()) this.descriptionControl.disable({ emitEvent: false });
      else this.descriptionControl.enable({ emitEvent: false });
    });
    this.descriptionControl.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((value) => this.descriptionInput.set(value));
    this.nameControl.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((value) => this.nameInput.set(value));
    this.nodeForm.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      const node = this.selectedNode();
      const value = this.nodeForm.getRawValue();
      this.nodeEdits.set(
        !!node &&
          (value.label !== node.label ||
            (node.kind === 'agent' &&
              (value.operation !== node.operation || value.personaId !== (node.personaId ?? '')))),
      );
    });
    const unregister = this.access.registerLossHandler(() => this.state.exportAppliedRecovery());
    this.destroyRef.onDestroy(unregister);
    this.loadLibrary();
  }

  private request<T>(
    label: string,
    operation: Observable<T>,
    expectation: RequestExpectation,
    success: (value: T) => void,
    failure?: (message: string, error?: unknown) => void,
  ): void {
    const origin = this.state.startRequest(label, expectation);
    if (!origin) return;
    operation.pipe(take(1), takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (value) => {
        const decision = this.state.finishRequest(
          origin,
          { kind: 'success', value },
          !this.destroyRef.destroyed,
        );
        if (decision.kind === 'ignored') return;
        if (decision.kind === 'invalid') {
          const message =
            (label.startsWith('Saving')
              ? 'Save not confirmed. Your input is retained. '
              : label === 'Submitting run'
                ? 'Submission not confirmed. A run may exist, but its ID is unknown. Do not resubmit automatically. '
                : '') + decision.message;
          this.state.requestFailed(
            message,
            classifyServiceFeedback(
              expectation.operation,
              new RunServiceFailure('invalid-response', decision.message),
            ),
          );
          failure?.(message);
          return;
        }
        success(value);
      },
      error: (error: unknown) => {
        const decision = this.state.finishRequest(
          origin,
          { kind: 'failure', error },
          !this.destroyRef.destroyed,
        );
        if (decision.kind === 'ignored') return;
        let message =
          error instanceof Error ? error.message : 'The operation could not be confirmed.';
        if (error instanceof RunServiceFailure && error.serverError?.code === 'stale-workflow')
          message =
            'The saved revision changed. Your draft is retained. Reload Library deliberately before another run.';
        if (
          label === 'Submitting run' &&
          (!(error instanceof RunServiceFailure) || error.kind !== 'server')
        )
          message =
            'Submission not confirmed. A run may exist, but its ID is unknown. Do not resubmit automatically. ' +
            message;
        if (label.startsWith('Saving'))
          message = 'Save not confirmed. Your input is retained. ' + message;
        this.state.requestFailed(message, classifyServiceFeedback(expectation.operation, error));
        failure?.(message, error);
      },
    });
  }

  protected loadLibrary(): void {
    if (
      this.busy() ||
      (this.ready() &&
        (this.dirty() || this.nodeEdits() || this.nameEdits() || this.descriptionEdits())) ||
      this.formOpen()
    )
      return;
    this.request(
      'Loading library',
      this.loadLibraryService.execute(),
      { operation: 'load-library' },
      (library) => {
        this.state.libraryLoaded(library);
        if (this.state.consumeDesktopHandoff()) {
          this.resetForms();
          this.state.announce('Desktop draft received. Save explicitly before running.');
          return;
        }
        const current = library.workflows.find((item) => item.draft.id === this.saved()?.draft.id);
        if (current) this.setDraft(current);
        this.state.announce('Library loaded.');
      },
    );
  }

  protected reloadForUpdate(): void {
    this.delivery.requestReload(() => this.prepareUpdateReload());
  }
  public prepareUpdateReload(): boolean {
    if (this.busy())
      return this.delivery.rejectReload(
        'Wait for the current operation to finish before reloading.',
      );
    if (this.retry.uncertain())
      return this.delivery.rejectReload('Resolve the unconfirmed submission before reloading.');
    if (this.state.updateHasPendingRun())
      return this.delivery.rejectReload(
        'Run ' +
          this.state.updatePendingRunId() +
          ' is still pending. Retrieve its terminal result before reloading.',
      );
    if (this.run()?.status === 'running')
      return this.delivery.rejectReload(
        'The inspected run is still running. Retrieve its terminal result before reloading.',
      );
    if (
      !window.confirm(
        'Reload the application after protecting applied edits? Workspace access must be verified again.',
      )
    )
      return false;
    const unapplied =
      this.formOpen() ||
      this.nodeEdits() ||
      this.nameEdits() ||
      this.descriptionEdits() ||
      !!this.connectionForm.controls.source.value ||
      !!this.connectionForm.controls.target.value ||
      !!this.idea().trim() ||
      !!this.runId().trim();
    if (
      unapplied &&
      !window.confirm(
        'Discard unapplied form and inspector input on reload? Only applied workflow edits are recovered.',
      )
    )
      return false;
    const session = this.state.session(),
      epoch = this.access.epoch();
    if (!this.state.protectForUpdate()) return false;
    return (
      session === this.state.session() &&
      epoch === this.access.epoch() &&
      !this.busy() &&
      !this.retry.uncertain() &&
      !this.state.updateHasPendingRun() &&
      this.run()?.status !== 'running'
    );
  }
  public canLeaveWorkspace(): boolean {
    if (!this.access.active()) return true;
    if (this.busy()) return false;
    if (
      (this.formOpen() || this.nodeEdits() || this.nameEdits() || this.descriptionEdits()) &&
      !window.confirm(
        'Discard unapplied form input before leaving? Applied edits will be protected locally.',
      )
    )
      return false;
    return this.state.prepareAccessLock();
  }
  protected lockWorkspace(): void {
    if (this.busy()) return;
    if (
      (this.formOpen() || this.nodeEdits() || this.nameEdits() || this.descriptionEdits()) &&
      !window.confirm(
        'Discard unapplied form input before locking? Applied edits will be protected locally.',
      )
    )
      return;
    if (!this.state.prepareAccessLock()) return;
    this.access.lock();
  }
  protected claimLegacyRecovery(): void {
    if (
      this.access.canWrite() &&
      window.confirm('Claim the legacy draft for this verified operator and workspace?')
    )
      this.state.claimLegacyRecovery();
  }

  private discardAllowed(): boolean {
    return (
      !(this.dirty() || this.nodeEdits() || this.nameEdits() || this.descriptionEdits()) ||
      window.confirm('Discard unsaved workflow and unapplied node edits?')
    );
  }

  private resetForms(): void {
    const node = this.selectedNode();
    this.nodeForm.reset({
      label: node?.label ?? '',
      operation: node?.operation ?? 'plan',
      personaId: node?.personaId ?? '',
    });
    this.nodeEdits.set(false);
    this.nameControl.setValue(this.draft().name);
    this.descriptionControl.setValue(this.draft().description ?? '');
    this.descriptionError.set('');
    this.state.clearGraphFinding();
  }

  private resolveInput(): boolean {
    if (!(this.nodeEdits() || this.nameEdits() || this.descriptionEdits())) return true;
    if (!window.confirm('Discard unapplied workflow name, description and node settings?'))
      return false;
    this.resetForms();
    return true;
  }

  private setDraft(saved: SavedWorkflow): void {
    this.state.openWorkflow(saved);
    this.resetForms();
    this.connectionForm.reset();
  }

  protected openWorkflow(saved: SavedWorkflow): void {
    if (this.blocked() || this.formOpen() || !this.discardAllowed()) return;
    if (!this.state.prepareReplacement()) return;
    this.setDraft(saved);
    this.canvasHeading()?.nativeElement.focus();
  }

  protected renameWorkflow(name: string): void {
    if (this.blocked() || this.formOpen()) return;
    if (this.state.applyEdit({ kind: 'rename', name }))
      this.nameControl.setValue(this.draft().name);
  }

  protected makeAvailableLocally(): void {
    if (
      !this.access.canWrite() ||
      this.blocked() ||
      this.formOpen() ||
      !this.hasDraft() ||
      !this.resolveInput()
    )
      return;
    if (
      !window.confirm(
        'Anyone using this browser profile can read, edit or remove this desktop copy without a credential. Make the applied draft available locally?',
      )
    )
      return;
    if (
      !this.state.makeAvailableLocally(true) &&
      this.state.desktopNotice().startsWith('Another workflow') &&
      window.confirm('Replace the other workflow desktop copy for this workspace and operator?')
    )
      this.state.makeAvailableLocally(true, true);
  }
  protected commitDescription(): void {
    if (this.blocked() || this.formOpen() || !this.hasDraft()) return;
    const raw = this.descriptionControl.value;
    const normalized = normalizeWorkflowDescription(raw);
    if (!normalized.ok) {
      this.descriptionError.set(normalized.message);
      return;
    }
    if (this.nodeEdits() || this.nameEdits()) {
      if (!window.confirm('Discard other unapplied form input before applying description?'))
        return;
      this.resetForms();
    }
    this.descriptionControl.setValue(raw);
    if (this.state.applyDescription(raw, { resolved: true })) {
      this.descriptionControl.setValue(this.draft().description ?? '');
      this.descriptionError.set('');
    }
  }
  private resolveDescriptionInput(): boolean {
    if (!this.descriptionEdits()) return true;
    if (!window.confirm('Discard unapplied workflow description?')) return false;
    this.descriptionControl.setValue(this.draft().description ?? '');
    this.descriptionError.set('');
    return true;
  }
  protected commitName(): void {
    this.renameWorkflow(this.nameInput());
  }
  protected discardName(): void {
    this.nameControl.setValue(this.draft().name);
  }

  protected saveWorkflow(): void {
    if (
      !this.access.canWrite() ||
      this.blocked() ||
      this.formOpen() ||
      this.nodeEdits() ||
      this.nameEdits() ||
      this.descriptionEdits() ||
      !this.hasDraft() ||
      !this.draft().name.trim()
    )
      return;
    if (
      this.state.needsOverwrite() &&
      !window.confirm('The saved workflow changed. Overwrite it with this restored draft?')
    )
      return;
    this.request(
      'Saving workflow',
      this.saveWorkflowService.execute(structuredClone(this.draft())),
      { operation: 'save-workflow', draft: structuredClone(this.draft()) },
      (saved) => {
        this.state.workflowSaved(saved);
        this.resetForms();
      },
    );
  }

  protected submitRun(): void {
    if (!this.canRun()) return;
    const saved = structuredClone(this.saved()!);
    const payload = workflowRunRequestSchema.parse({
      submissionId: crypto.randomUUID(),
      workflowId: saved.draft.id,
      workflowRevision: saved.revision,
      idea: this.idea(),
    });
    this.retry.begin(saved, payload, this.access.epoch());
    this.state.beginSubmission();
    this.sendSubmission();
  }
  protected recoverSubmission(): void {
    if (this.busy() || !this.retry.uncertain()) return;
    this.sendSubmission();
  }
  private sendSubmission(): void {
    if (!this.access.canRun() || !this.retry.attemptPost(this.access.epoch())) return;
    const frozen = this.retry.submission()!;
    const { workflow: saved, request: payload } = structuredClone(frozen);
    this.request(
      'Submitting run',
      this.submitService.execute(payload),
      { operation: 'submit-run', workflow: saved, request: payload },
      (receipt) => {
        this.state.receiptLoaded(receipt, { workflow: saved, request: payload });
        this.loadRun(receipt.runId);
      },
      (_message, error) => {
        if (
          error instanceof RunServiceFailure &&
          error.serverError?.code === 'submission-pending'
        ) {
          const id = error.serverError.runId!;
          this.state.submissionPending(id, { workflow: saved, request: payload });
          this.loadRun(id);
        } else {
          this.retry.uncertain.set(
            !(error instanceof RunServiceFailure) ||
              error.kind !== 'server' ||
              error.serverError?.code === 'storage-failure',
          );
        }
      },
    );
  }
  protected loadRun(id = this.runId(), retry = false): void {
    if (this.busy() || !this.access.active() || !id.trim()) return;
    id = id.trim();
    if (!z.uuid().safeParse(id).success) {
      this.state.requestFailed('Provide a valid run UUID.');
      return;
    }
    if (!retry) this.retry.inspect(id);
    if (!this.retry.attemptGet(id)) return;
    this.state.beginRetrieval(id);
    this.request(
      'Loading run',
      this.getRunService.execute(id),
      this.state.retrievalExpectation(id),
      (run) => {
        this.state.runLoaded(run);
      },
    );
  }

  protected runNodeLabel(id: string): string {
    return this.run()?.snapshot.workflow.draft.nodes.find((node) => node.id === id)?.label ?? id;
  }

  protected selectNode(id: string | null, force = false): void {
    if (!force && (this.blocked() || this.formOpen())) return;
    if (!force && !this.resolveInput()) return;
    if (!this.state.selectNode(id)) return;
    this.resetForms();
  }

  protected openPersona(persona: AgentPersona | null = null): void {
    if (!this.access.canWrite() || this.blocked() || this.formOpen()) return;
    this.state.openPersona(persona);
  }

  protected applyPersona(persona: AgentPersona): void {
    if (!this.access.canWrite() || this.blocked() || !this.formOpen()) return;
    this.state.personaFailed('');
    this.request(
      'Saving persona',
      this.savePersonaService.execute(persona),
      { operation: 'save-persona', persona: structuredClone(persona) },
      (saved) => {
        this.state.personaSaved(saved);
        this.personaHeading()?.nativeElement.focus();
      },
      (message) => this.state.personaFailed(message),
    );
  }

  protected cancelPersona(): void {
    if (this.busy()) return;
    this.state.cancelPersona();
    this.personaHeading()?.nativeElement.focus();
  }

  protected createWorkflow(): void {
    if (this.blocked() || this.formOpen() || !this.discardAllowed()) return;
    if (!this.state.prepareReplacement()) return;
    this.state.createWorkflow();
    this.resetForms();
    this.connectionForm.reset();
    this.canvasHeading()?.nativeElement.focus();
  }

  protected addNode(kind: WorkflowNode['kind']): void {
    if (
      this.blocked() ||
      this.formOpen() ||
      !this.hasDraft() ||
      this.nodeEdits() ||
      this.nameEdits() ||
      this.descriptionEdits()
    )
      return;
    const prefix = kind[0].toUpperCase() + kind.slice(1);
    const labels = new Set(this.draft().nodes.map((node) => node.label));
    let index = 1;
    while (labels.has(prefix + ' ' + index)) index++;
    const node: WorkflowNode = {
      id: crypto.randomUUID(),
      kind,
      label: prefix + ' ' + index,
      ...(kind === 'agent' ? ({ operation: 'plan' } as const) : {}),
    };
    if (this.state.applyEdit({ kind: 'add-node', node })) this.resetForms();
  }

  protected configureNode(): void {
    if (this.blocked() || this.formOpen() || !this.resolveDescriptionInput()) return;
    const current = this.selectedNode();
    if (!current) return;
    const value = this.nodeForm.getRawValue();
    if (!value.label.trim()) {
      this.state.showGraphFinding('Enter a nonblank node label.');
      return;
    }
    if (current.kind === 'agent' && !this.personas().some((p) => p.id === value.personaId)) {
      this.state.showGraphFinding('Select an existing persona for this Agent.');
      return;
    }
    const next: WorkflowNode = {
      id: current.id,
      kind: current.kind,
      label: value.label.trim(),
      ...(current.kind === 'agent'
        ? { operation: value.operation, personaId: value.personaId }
        : {}),
    };
    const nodes = this.draft().nodes.map((n) => (n.id === next.id ? next : n));
    for (const edge of this.draft().connections) {
      const error = connectionProblem(
        nodes,
        this.draft().connections.filter((e) => e.id !== edge.id),
        edge,
      );
      if (error) {
        this.state.showGraphFinding(
          'Settings would invalidate a connection. Remove affected connections first. ' + error,
        );
        return;
      }
    }
    if (this.state.applyEdit({ kind: 'configure-node', node: next })) this.resetForms();
  }

  protected connect(): void {
    if (this.blocked() || this.formOpen()) return;
    const { source, target } = this.connectionForm.getRawValue();
    const [sourceNodeId, sourcePort] = source.split(':');
    const [targetNodeId, targetPort] = target.split(':');
    if (!sourcePort || !targetPort) {
      this.state.showGraphFinding('Choose both connection ports.');
      return;
    }
    const edge = { id: crypto.randomUUID(), sourceNodeId, sourcePort, targetNodeId, targetPort };
    const error = connectionProblem(this.draft().nodes, this.draft().connections, edge);
    if (error) {
      this.state.showGraphFinding(error);
      return;
    }
    if (this.state.applyEdit({ kind: 'connect', connection: edge })) this.connectionForm.reset();
  }

  protected removeConnection(id: string): boolean {
    if (this.blocked() || this.formOpen()) return false;
    return this.state.applyEdit({ kind: 'remove-connection', id });
  }

  protected removeNode(): void {
    if (this.blocked() || this.formOpen() || !this.resolveInput()) return;
    const id = this.selectedId();
    if (!id || !this.state.applyEdit({ kind: 'remove-node', id })) return;
    this.resetForms();
    this.connectionForm.reset();
    this.canvasHeading()?.nativeElement.focus();
  }

  protected moveHistory(direction: 'undo' | 'redo'): void {
    if (this.blocked() || this.formOpen() || !this.resolveInput()) return;
    if (!this.state.moveHistory(direction)) return;
    this.resetForms();
    this.connectionForm.reset();
    this.canvasHeading()?.nativeElement.focus();
  }
  protected restoreRecovery(): void {
    if (this.busy() || this.formOpen() || !this.discardAllowed()) return;
    if (!this.state.restoreRecovery()) return;
    this.resetForms();
    this.connectionForm.reset();
    this.canvasHeading()?.nativeElement.focus();
  }
  protected discardRecovery(): void {
    if (this.busy()) return;
    if (this.state.discardRecovery()) this.canvasHeading()?.nativeElement.focus();
  }

  protected nodeLabel(id: string): string {
    return this.draft().nodes.find((n) => n.id === id)?.label ?? id;
  }
}
