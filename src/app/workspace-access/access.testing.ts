import { computed, signal } from '@angular/core';
import { WorkspaceAccess } from './workspace-access';
import type { WorkspaceAccessContext } from './access-context.schema';
import { scopedWorkflowRecoveryKey } from '../workflow-editor/state/workflow-draft-recovery-storage';
export const testRecoveryKey = scopedWorkflowRecoveryKey('test-workspace', 'local-operator');
// Explicit verified grant for historical component/state regression tests only.
export const provideTestWorkspaceAccess = () => ({
  provide: WorkspaceAccess,
  useFactory: () => {
    const context = signal<WorkspaceAccessContext | null>({
      workspaceId: 'test-workspace',
      principalId: 'local-operator',
      canWrite: true,
      canRun: true,
    });
    return {
      context: context.asReadonly(),
      epoch: signal(0),
      active: computed(() => context() !== null),
      canWrite: computed(() => context()?.canWrite === true),
      canRun: computed(() => context()?.canRun === true),
      takeSuspended: () => null,
      registerLossHandler: () => () => {},
      lock: () => context.set(null),
    };
  },
});
