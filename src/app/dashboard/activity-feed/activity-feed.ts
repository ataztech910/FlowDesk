import { ChangeDetectionStrategy, Component } from '@angular/core';

interface ActivityEntry {
  readonly id: string;
  readonly message: string;
  readonly timestamp: string;
}

@Component({
  selector: 'app-activity-feed',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2 class="activity-feed__title">Activity</h2>
    <ol class="activity-feed">
      @for (entry of entries; track entry.id) {
        <li class="activity-feed__item">
          <span class="activity-feed__message">{{ entry.message }}</span>
          <time class="activity-feed__time">{{ entry.timestamp }}</time>
        </li>
      }
    </ol>
  `,
  styles: `
    .activity-feed__title {
      margin: 0 0 0.75rem;
      font-size: 1rem;
      font-weight: 600;
      color: #111827;
    }

    .activity-feed {
      display: flex;
      flex-direction: column;
      gap: 0.75rem;
      margin: 0;
      padding: 0;
      list-style: none;
    }

    .activity-feed__item {
      display: flex;
      flex-direction: column;
      gap: 0.125rem;
    }

    .activity-feed__message {
      color: #111827;
    }

    .activity-feed__time {
      font-size: 0.8125rem;
      color: #6b7280;
    }
  `,
})
export class ActivityFeed {
  protected readonly entries: readonly ActivityEntry[] = [
    { id: 'a1', message: 'Priya completed "Update project roadmap"', timestamp: '2h ago' },
    { id: 'a2', message: 'New comment on "Review pull request"', timestamp: '4h ago' },
    { id: 'a3', message: 'Task "Sync with design team" was created', timestamp: 'Yesterday' },
  ];
}
