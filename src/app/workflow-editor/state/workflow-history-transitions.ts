import {
  boundedFrames,
  type EditingSession,
  type EditingDecision,
} from './workflow-editing-transitions';
import { workflowEditingFrameSchema } from './workflow-editing-frame.schema';

export function moveWorkflowHistory(
  session: EditingSession,
  direction: 'undo' | 'redo',
): EditingDecision {
  const source = session[direction];
  if (!session.frame || !source.length) return { kind: 'no-op' };
  const restored = workflowEditingFrameSchema.safeParse(source[source.length - 1]);
  if (!restored.success) return { kind: 'rejected', message: 'The history frame is invalid.' };
  const opposite = direction === 'undo' ? 'redo' : 'undo';
  return {
    kind: 'accepted',
    session: {
      ...session,
      frame: restored.data,
      [direction]: source.slice(0, -1),
      [opposite]: boundedFrames([...session[opposite], structuredClone(session.frame)]),
    },
  };
}
