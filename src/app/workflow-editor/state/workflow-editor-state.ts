import { applyWorkflowDescription } from './apply-workflow-description';
import type { EditingDecision } from './workflow-editing-transitions';
import { DesktopDraftStorage } from '../../desktop-pwa/desktop-draft-storage';
import { DesktopDraftHandoff } from '../../desktop-pwa/desktop-draft-reconnect';
import type { EditorServiceFeedback } from '../feedback/service-feedback';
import { WorkspaceAccess } from '../../workspace-access/workspace-access';
import { workflowDraftRecoverySchema } from './workflow-draft-recovery.schema';
import { computed, inject, Injectable, signal } from '@angular/core';
import type { AgentPersona } from '../agent-persona';
import type { SavedWorkflow } from '../persistence/saved-workflow.schema';
import type { WorkflowLibrary } from '../persistence/workflow-library.schema';
import type { WorkflowRun } from '../runs/workflow-run.schema';
import type { WorkflowRunReceipt } from '../runs/workflow-run-receipt.schema';
import { graphProblems, ports } from '../workflow-graph.rules';
import { workflowDemo } from '../workflow-demo';
import type { WorkflowDraft } from '../workflow-draft';
import {
  applyWorkflowEdit,
  sameDraft,
  type EditingSession,
  type WorkflowEdit,
} from './workflow-editing-transitions';
import { workflowEditingFrameSchema } from './workflow-editing-frame.schema';

import { WorkflowDraftRecoveryStorage, type RecoveryRead } from './workflow-draft-recovery-storage';
import type { WorkflowDraftRecovery } from './workflow-draft-recovery';
import { moveWorkflowHistory } from './workflow-history-transitions';

import { editorRequestContextSchema } from './editor-request-context.schema';
import {
  assessEditorCompletion,
  type CapturedRequest,
  type RequestExpectation,
  type ServiceOutcome,
  type SubmissionExpectation,
} from './editor-service-completion';

interface WorkspaceView {
  ready: boolean;
  busy: string;
  serviceError: string;
  serviceFeedback: EditorServiceFeedback | null;
  personaError: string;
  notice: string;
  graphError: string;
  workflows: SavedWorkflow[];
  personas: AgentPersona[];
  formOpen: boolean;
  editingPersona: AgentPersona | null;
  idea: string;
  runId: string;
  receipt: WorkflowRunReceipt | null;
  run: WorkflowRun | null;
  inspectorMode: 'none' | 'demo' | 'run';
  runStepId: string;
  demoStepId: string;
}
const emptyDraft: WorkflowDraft = { id: '', name: 'Untitled workflow', nodes: [], connections: [] };

@Injectable()
export class WorkflowEditorState {
  private readonly access = inject(WorkspaceAccess);
  private readonly activeRequest = signal<CapturedRequest | null>(null);
  private submission: SubmissionExpectation | undefined;
  private followupRunId = '';
  private readonly pendingUpdateRun = signal<string | null>(null);
  readonly updatePendingRunId = this.pendingUpdateRun.asReadonly();
  readonly updateHasPendingRun = computed(() => this.pendingUpdateRun() !== null);
  readonly snapshotDiffers = computed(() => {
    const run = this.run();
    return (
      !!run &&
      (!this.hasDraft() ||
        !sameDraft(run.snapshot.workflow.draft, this.draft()) ||
        this.saved()?.revision !== run.snapshot.workflow.revision)
    );
  });
  startRequest(label: string, expectation: RequestExpectation): CapturedRequest | null {
    if (this.busy()) return null;
    const operation = expectation.operation;
    const identifiers =
      operation === 'save-workflow'
        ? { workflowId: expectation.draft.id }
        : operation === 'save-persona'
          ? { personaId: expectation.persona.id }
          : operation === 'submit-run'
            ? {
                workflowId: expectation.request.workflowId,
                workflowRevision: expectation.request.workflowRevision,
              }
            : operation === 'load-run'
              ? {
                  runId: expectation.runId,
                  ...(expectation.submission
                    ? {
                        workflowId: expectation.submission.request.workflowId,
                        workflowRevision: expectation.submission.request.workflowRevision,
                      }
                    : {}),
                }
              : {};
    const context = editorRequestContextSchema.parse({
      requestId: crypto.randomUUID(),
      accessEpoch: this.access.epoch(),
      editingSessionId: this.sessionState().id,
      operation,
      ...identifiers,
    });
    const origin = { context, expectation: structuredClone(expectation) };
    this.activeRequest.set(structuredClone(origin));
    this.requestStarted(label);
    return origin;
  }
  finishRequest(origin: CapturedRequest, outcome: ServiceOutcome, alive = true) {
    if (origin.context.accessEpoch !== this.access.epoch()) return { kind: 'ignored' as const };
    const decision = assessEditorCompletion(
      this.activeRequest(),
      origin,
      outcome,
      this.sessionState().id,
      alive,
    );
    if (decision.kind !== 'ignored') {
      this.activeRequest.set(null);
      this.requestFinished();
    }
    return decision;
  }
  retrievalExpectation(id: string): RequestExpectation {
    return {
      operation: 'load-run',
      runId: id,
      ...(id === this.followupRunId && this.submission
        ? { submission: structuredClone(this.submission) }
        : {}),
    };
  }

  private readonly desktop = inject(DesktopDraftStorage);
  readonly desktopNotice = signal('');
  readonly desktopError = signal(false);
  private desktopHandoff = false;
  private readonly recovery = inject(WorkflowDraftRecoveryStorage);
  private readonly recoveryOfferState = signal<RecoveryRead | null>(null);
  private readonly recoveryErrorState = signal('');
  private readonly recoveryProtectedState = signal(false);
  private readonly recoveryUnreadState = signal(false);
  private readonly pendingRemoval = signal(false);
  private rememberedSaved: SavedWorkflow | undefined;
  private restored = false;
  readonly recoveryOffer = this.recoveryOfferState.asReadonly();
  readonly recoveryError = this.recoveryErrorState.asReadonly();
  readonly recoveryProtected = this.recoveryProtectedState.asReadonly();
  readonly hasRecoveryOffer = computed(() => this.recoveryOfferState() !== null);
  readonly offeredRecord = computed(() => {
    const offer = this.recoveryOfferState();
    return offer?.kind === 'valid' ? offer.record : null;
  });
  readonly canUndo = computed(() => this.sessionState().undo.length > 0);
  readonly canRedo = computed(() => this.sessionState().redo.length > 0);
  readonly needsOverwrite = computed(() => {
    this.sessionState();
    if (!this.restored) return false;
    const saved = this.workflows().find((w) => w.draft.id === this.draft().id);
    return !!saved && (!this.rememberedSaved || saved.revision !== this.rememberedSaved.revision);
  });
  constructor() {
    const handedOff = inject(DesktopDraftHandoff).take();
    this.desktopHandoff = !!handedOff;
    const suspended = workflowDraftRecoverySchema.safeParse(
      handedOff ?? this.access.takeSuspended(),
    );
    if (suspended.success) this.recoveryOfferState.set({ kind: 'valid', record: suspended.data });
    else this.readRecovery();
  }

  private readonly sessionState = signal<EditingSession>({
    id: crypto.randomUUID(),
    frame: null,
    baseline: null,
    undo: [],
    redo: [],
  });
  private readonly view = signal<WorkspaceView>({
    ready: false,
    busy: '',
    serviceError: '',
    serviceFeedback: null,
    personaError: '',
    notice: '',
    graphError: '',
    workflows: [],
    personas: [],
    formOpen: false,
    editingPersona: null,
    idea: '',
    runId: '',
    receipt: null,
    run: null,
    inspectorMode: 'none',
    runStepId: '',
    demoStepId: 'input',
  });
  readonly session = this.sessionState.asReadonly();
  readonly ready = computed(() => this.view().ready);
  readonly busy = computed(() => this.view().busy);
  readonly serviceFeedback = computed(() => this.view().serviceFeedback);
  readonly serviceError = computed(() => this.view().serviceError);
  readonly personaError = computed(() => this.view().personaError);
  readonly notice = computed(() => this.view().notice);
  readonly graphError = computed(() => this.view().graphError);
  readonly workflows = computed(() => this.view().workflows);
  readonly personas = computed(() => this.view().personas);
  readonly formOpen = computed(() => this.view().formOpen);
  readonly editingPersona = computed(() => this.view().editingPersona);
  readonly saved = computed(() => this.sessionState().baseline);
  readonly draft = computed(() => this.sessionState().frame?.draft ?? emptyDraft);
  readonly hasDraft = computed(() => this.sessionState().frame !== null);
  readonly selectedId = computed(() => this.sessionState().frame?.selectedNodeId ?? null);
  readonly selectedNode = computed(
    () => this.draft().nodes.find((n) => n.id === this.selectedId()) ?? null,
  );
  readonly dirty = computed(
    () => this.hasDraft() && (!this.saved() || !sameDraft(this.draft(), this.saved()!.draft)),
  );
  readonly blocked = computed(
    () => !this.access.active() || !this.ready() || !!this.busy() || this.hasRecoveryOffer(),
  );
  readonly draftProblems = computed(() => graphProblems(this.draft(), this.personas()));
  readonly sources = computed(() =>
    this.draft().nodes.flatMap((node) =>
      ports(node).outputs.map((port) => ({
        value: node.id + ':' + port.id,
        label: node.label + ' / ' + port.id + ' (' + port.contract + ')',
      })),
    ),
  );
  readonly targets = computed(() =>
    this.draft().nodes.flatMap((node) =>
      ports(node).inputs.map((port) => ({
        value: node.id + ':' + port.id,
        label: node.label + ' / ' + port.id + ' (' + port.contract + ')',
      })),
    ),
  );
  readonly idea = computed(() => this.view().idea);
  readonly runId = computed(() => this.view().runId);
  readonly receipt = computed(() => this.view().receipt);
  readonly run = computed(() => this.view().run);
  readonly inspectorMode = computed(() => this.view().inspectorMode);
  readonly runStepId = computed(() => this.view().runStepId);
  readonly runStep = computed(() =>
    this.run()?.nodeResults.find((step) => step.nodeId === this.runStepId()),
  );
  readonly demoStepId = computed(() => this.view().demoStepId);
  readonly demoStep = computed(() =>
    workflowDemo.steps.find((step) => step.id === this.demoStepId())!,
  );
  readonly runReady = computed(
    () =>
      !this.blocked() &&
      !this.formOpen() &&
      !!this.saved() &&
      !this.dirty() &&
      !this.draftProblems().length &&
      !!this.idea().trim(),
  );

  private patchView(value: Partial<WorkspaceView>): void {
    this.view.update((v) => ({ ...v, ...value }));
  }
  requestStarted(label: string): void {
    this.patchView({ busy: label, serviceError: '', serviceFeedback: null, notice: '' });
  }
  requestFinished(): void {
    this.patchView({ busy: '' });
  }
  requestFailed(message: string, feedback: EditorServiceFeedback | null = null): void {
    this.patchView({ busy: '', serviceError: message, serviceFeedback: feedback });
  }
  announce(message: string): void {
    this.patchView({ notice: message });
  }
  showGraphFinding(message: string): void {
    this.patchView({ graphError: message });
  }
  clearGraphFinding(): void {
    this.patchView({ graphError: '' });
  }
  consumeDesktopHandoff(): boolean {
    if (!this.desktopHandoff) return false;
    this.desktopHandoff = false;
    return this.restoreRecovery();
  }
  makeAvailableLocally(consent: boolean, replace = false): boolean {
    if (this.blocked() || !this.hasDraft()) return false;
    const result = this.desktop.prepare(
      this.session().frame!,
      this.saved() ?? this.rememberedSaved,
      consent,
      replace,
    );
    this.desktopNotice.set(
      result.ok ? 'Desktop copy available to this browser profile.' : result.message,
    );
    this.desktopError.set(!result.ok);
    return result.ok;
  }
  libraryLoaded(library: WorkflowLibrary): void {
    this.patchView({
      ready: true,
      personas: structuredClone(library.personas),
      workflows: structuredClone(library.workflows),
    });
  }
  prepareReplacement(): boolean {
    if (this.hasRecoveryOffer()) return false;
    if (this.hasDraft()) {
      const result = this.recovery.remove(this.draft().id);
      if (!result.ok) {
        this.pendingRemoval.set(true);
        this.recoveryErrorState.set(result.message);
        return false;
      }
    }
    this.rememberedSaved = undefined;
    this.restored = false;
    this.recoveryErrorState.set('');
    this.recoveryProtectedState.set(false);
    return true;
  }
  openWorkflow(saved: SavedWorkflow): void {
    const frame = workflowEditingFrameSchema.parse({ draft: saved.draft });
    this.sessionState.set({
      id: crypto.randomUUID(),
      frame,
      baseline: structuredClone(saved),
      undo: [],
      redo: [],
    });
  }
  createWorkflow(): void {
    this.sessionState.set({
      id: crypto.randomUUID(),
      frame: {
        draft: { id: crypto.randomUUID(), name: 'Untitled workflow', nodes: [], connections: [] },
      },
      baseline: null,
      undo: [],
      redo: [],
    });
    this.protectDraft();
  }
  selectNode(id: string | null): boolean {
    const session = this.sessionState();
    if (!session.frame || (id !== null && !session.frame.draft.nodes.some((n) => n.id === id)))
      return false;
    const frame = structuredClone(session.frame);
    if (id === null) delete frame.selectedNodeId;
    else frame.selectedNodeId = id;
    this.sessionState.set({ ...session, frame });
    this.protectDraft();
    return true;
  }
  applyEdit(edit: WorkflowEdit): boolean {
    return this.commitEditResult(applyWorkflowEdit(this.sessionState(), edit));
  }
  applyDescription(description: string, inputDecision: { resolved: boolean }): boolean {
    return this.commitEditResult(
      applyWorkflowDescription(this.sessionState(), description, inputDecision),
    );
  }
  private commitEditResult(result: EditingDecision): boolean {
    if (result.kind === 'rejected') {
      this.showGraphFinding(result.message);
      return false;
    }
    if (result.kind === 'accepted') {
      this.sessionState.set(result.session);
      this.protectDraft();
    }
    this.clearGraphFinding();
    return true;
  }
  moveHistory(direction: 'undo' | 'redo'): boolean {
    const result = moveWorkflowHistory(this.sessionState(), direction);
    if (result.kind === 'rejected') {
      this.showGraphFinding(result.message);
      return false;
    }
    if (result.kind !== 'accepted') return false;
    this.sessionState.set(result.session);
    this.clearGraphFinding();
    this.protectDraft();
    return true;
  }
  exportAppliedRecovery(): WorkflowDraftRecovery | null {
    const scope = this.access.context();
    if (!scope || !this.hasDraft() || !this.dirty()) return null;
    const baseline = this.saved() ?? this.rememberedSaved;
    return workflowDraftRecoverySchema.parse({
      formatVersion: 'v2',
      workspaceId: scope.workspaceId,
      principalId: scope.principalId,
      capturedAt: new Date().toISOString(),
      frame: structuredClone(this.session().frame!),
      ...(baseline ? { rememberedSaved: structuredClone(baseline) } : {}),
    });
  }
  prepareAccessLock(): boolean {
    if (this.hasRecoveryOffer()) {
      this.recoveryErrorState.set('Resolve the offered recovery record before locking.');
      return false;
    }
    this.protectDraft();
    return !this.recoveryError() && !this.desktopError();
  }
  protectForUpdate(): boolean {
    if (!this.access.active() || this.hasRecoveryOffer()) {
      this.recoveryErrorState.set(
        'Resolve workspace access and offered recovery before reloading.',
      );
      return false;
    }
    this.protectDraft();
    if (this.recoveryError() || this.desktopError()) return false;
    if (!this.dirty()) return true;
    const record = this.recovery.read();
    const baseline = this.saved() ?? this.rememberedSaved;
    const confirmed =
      record.kind === 'valid' &&
      JSON.stringify(record.record.frame) === JSON.stringify(this.session().frame) &&
      JSON.stringify(record.record.rememberedSaved) === JSON.stringify(baseline);
    if (!confirmed)
      this.recoveryErrorState.set('Applied edits could not be confirmed for update recovery.');
    return confirmed;
  }
  claimLegacyRecovery(): void {
    const outcome = this.recovery.claimLegacy();
    this.readRecovery();
    if (!outcome.ok) this.recoveryErrorState.set(outcome.message);
  }
  private readRecovery(): void {
    const offer = this.recovery.read();
    this.recoveryUnreadState.set(offer.kind === 'unavailable');
    this.recoveryOfferState.set(
      offer.kind === 'valid' || offer.kind === 'invalid' || offer.kind === 'legacy' ? offer : null,
    );
    this.recoveryErrorState.set(
      offer.kind === 'unavailable' || offer.kind === 'invalid' || offer.kind === 'legacy'
        ? offer.message
        : '',
    );
  }
  private protectDraft(): void {
    if (
      !this.access.active() ||
      !this.hasDraft() ||
      this.hasRecoveryOffer() ||
      this.recoveryUnreadState()
    )
      return;
    const baseline = this.saved() ?? this.rememberedSaved;
    const result = this.dirty()
      ? this.recovery.write({
          formatVersion: 'v2',
          workspaceId: this.access.context()!.workspaceId,
          principalId: this.access.context()!.principalId,
          capturedAt: new Date().toISOString(),
          frame: structuredClone(this.sessionState().frame!),
          ...(baseline ? { rememberedSaved: structuredClone(baseline) } : {}),
        })
      : this.recovery.remove(this.draft().id);
    this.recoveryProtectedState.set(result.ok && this.dirty());
    this.recoveryErrorState.set(result.ok ? '' : result.message);
    this.pendingRemoval.set(!result.ok && !this.dirty());
    const desktop = this.desktop.sync(this.access.context()!, this.session().frame!, baseline);
    this.desktopNotice.set(
      desktop
        ? desktop.ok
          ? 'Desktop copy updated in this browser; server persistence is separate.'
          : desktop.message
        : '',
    );
    this.desktopError.set(!!desktop && !desktop.ok);
  }
  retryRecovery(): void {
    if (this.pendingRemoval()) {
      if (this.hasRecoveryOffer()) {
        this.discardRecovery();
        return;
      }
      const result = this.recovery.remove(this.draft().id);
      this.pendingRemoval.set(!result.ok);
      this.recoveryErrorState.set(result.ok ? '' : result.message);
      return;
    }
    if (this.recoveryUnreadState()) this.readRecovery();
    if (!this.hasRecoveryOffer()) this.protectDraft();
  }
  restoreRecovery(): boolean {
    const record = this.offeredRecord();
    if (!record || this.busy()) return false;
    this.rememberedSaved = structuredClone(record.rememberedSaved);
    this.restored = true;
    this.sessionState.set({
      id: crypto.randomUUID(),
      frame: structuredClone(record.frame),
      baseline: null,
      undo: [],
      redo: [],
    });
    this.recoveryOfferState.set(null);
    this.recoveryErrorState.set('');
    this.recoveryProtectedState.set(true);
    this.announce('Local draft restored. Save explicitly before running.');
    return true;
  }
  discardRecovery(): boolean {
    const offer = this.recoveryOfferState();
    const result = this.recovery.remove(
      offer?.kind === 'valid' ? offer.record.frame.draft.id : undefined,
    );
    if (!result.ok) {
      this.pendingRemoval.set(true);
      this.recoveryErrorState.set(result.message);
      return false;
    }
    this.pendingRemoval.set(false);
    this.recoveryOfferState.set(null);
    this.recoveryErrorState.set('');
    this.recoveryProtectedState.set(false);
    return true;
  }
  workflowSaved(saved: SavedWorkflow): void {
    const session = this.sessionState();
    const selection = session.frame?.selectedNodeId;
    const frame = workflowEditingFrameSchema.parse({
      draft: saved.draft,
      ...(saved.draft.nodes.some((n) => n.id === selection) ? { selectedNodeId: selection } : {}),
    });
    this.sessionState.set({
      ...session,
      frame,
      baseline: structuredClone(saved),
      undo: [],
      redo: [],
    });
    this.patchView({
      workflows: [
        ...this.workflows().filter((w) => w.draft.id !== saved.draft.id),
        structuredClone(saved),
      ],
      notice: 'Workflow saved.',
    });
    this.rememberedSaved = undefined;
    this.restored = false;
    this.protectDraft();
  }
  openPersona(persona: AgentPersona | null): void {
    this.patchView({ formOpen: true, editingPersona: structuredClone(persona), personaError: '' });
  }
  personaSaved(persona: AgentPersona): void {
    this.patchView({
      personas: [...this.personas().filter((p) => p.id !== persona.id), structuredClone(persona)],
      formOpen: false,
      notice: 'Persona saved.',
    });
  }
  personaFailed(message: string): void {
    this.patchView({ personaError: message });
  }
  cancelPersona(): void {
    this.patchView({ formOpen: false, personaError: '', serviceError: '' });
  }
  updateIdea(value: string): void {
    this.patchView({ idea: value });
  }
  updateRunId(value: string): void {
    this.patchView({ runId: value });
  }
  viewDemo(): void {
    this.patchView({ inspectorMode: 'demo' });
  }
  selectDemoStep(value: string): void {
    if (workflowDemo.steps.some((s) => s.id === value)) this.patchView({ demoStepId: value });
  }
  selectRunStep(value: string): void {
    if (this.run()?.nodeResults.some((s) => s.nodeId === value))
      this.patchView({ runStepId: value });
  }
  beginSubmission(): void {
    this.submission = undefined;
    this.patchView({ inspectorMode: 'run', run: null, receipt: null, runId: '' });
  }
  receiptLoaded(
    receipt: WorkflowRunReceipt,
    submitted?: {
      workflow: SavedWorkflow;
      request: import('../runs/workflow-run-request.schema').WorkflowRunRequest;
    },
  ): void {
    this.followupRunId = receipt.runId;
    if (submitted)
      this.submission = structuredClone({ ...submitted, receipt, scope: this.access.context()! });
    this.patchView({ receipt: structuredClone(receipt), runId: receipt.runId });
  }
  submissionPending(id: string, submitted: Omit<SubmissionExpectation, 'receipt'>): void {
    this.followupRunId = id;
    this.pendingUpdateRun.set(id);
    this.submission = structuredClone({ ...submitted, scope: this.access.context()! });
    this.patchView({ inspectorMode: 'run', runId: id, receipt: null });
  }
  beginRetrieval(id: string): void {
    if (id !== this.followupRunId) this.submission = undefined;
    this.patchView({
      inspectorMode: 'run',
      runId: id,
      run: null,
      ...(id !== this.receipt()?.runId ? { receipt: null } : {}),
    });
  }
  runLoaded(run: WorkflowRun): void {
    if (run.id === this.pendingUpdateRun() && run.status !== 'running')
      this.pendingUpdateRun.set(null);
    this.patchView({
      run: structuredClone(run),
      runStepId: run.nodeResults[0]?.nodeId ?? '',
      notice: 'Recorded run loaded: ' + run.status + '.',
    });
  }
}
