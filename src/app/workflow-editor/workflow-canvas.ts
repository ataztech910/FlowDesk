import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import type { WorkflowDraft } from './workflow-draft';
import { ports } from './workflow-graph.rules';

@Component({
  selector: 'app-workflow-canvas',
  templateUrl: './workflow-canvas.html',
  styleUrl: './workflow-canvas.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkflowCanvas {
  readonly draft = input.required<WorkflowDraft>();
  readonly selectedId = input<string | null>(null);
  readonly blocked = input(false);
  readonly selected = output<string>();
  protected readonly ports = ports;
  protected readonly height = computed(() => Math.max(180, this.draft().nodes.length * 120));
  protected readonly links = computed(() =>
    this.draft().connections.map((edge) => {
      const a = this.draft().nodes.findIndex((n) => n.id === edge.sourceNodeId);
      const b = this.draft().nodes.findIndex((n) => n.id === edge.targetNodeId);
      const y1 = a * 120 + 48,
        y2 = b * 120 + 48;
      return { id: edge.id, d: 'M 240 ' + y1 + ' C 340 ' + y1 + ', 340 ' + y2 + ', 240 ' + y2 };
    }),
  );
}
