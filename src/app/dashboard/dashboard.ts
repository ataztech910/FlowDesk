import { ChangeDetectionStrategy, Component, output } from '@angular/core';
import { ActivityFeed } from './activity-feed/activity-feed';
import { StatisticsCards } from './statistics-cards/statistics-cards';
import { TaskList } from './task-list/task-list';

@Component({
  selector: 'app-dashboard',
  imports: [StatisticsCards, TaskList, ActivityFeed],
  templateUrl: './dashboard.html',
  styleUrl: './dashboard.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Dashboard {
  protected readonly title = 'Dashboard';

  readonly createTask = output<void>();
}
