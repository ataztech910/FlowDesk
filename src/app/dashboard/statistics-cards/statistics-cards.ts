import { ChangeDetectionStrategy, Component } from '@angular/core';

interface StatisticCard {
  readonly id: string;
  readonly label: string;
  readonly value: string;
}

@Component({
  selector: 'app-statistics-cards',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ul class="statistics-cards" aria-label="Key statistics">
      @for (stat of stats; track stat.id) {
        <li class="statistics-cards__item">
          <span class="statistics-cards__label">{{ stat.label }}</span>
          <span class="statistics-cards__value">{{ stat.value }}</span>
        </li>
      }
    </ul>
  `,
  styles: `
    .statistics-cards {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
      gap: 1rem;
      margin: 0;
      padding: 0;
      list-style: none;
    }

    .statistics-cards__item {
      display: flex;
      flex-direction: column;
      gap: 0.25rem;
      padding: 1rem;
      border-radius: 0.5rem;
      background: #f3f4f6;
    }

    .statistics-cards__label {
      font-size: 0.875rem;
      color: #4b5563;
    }

    .statistics-cards__value {
      font-size: 1.5rem;
      font-weight: 600;
      color: #111827;
    }
  `,
})
export class StatisticsCards {
  protected readonly stats: readonly StatisticCard[] = [
    { id: 'open-tasks', label: 'Open Tasks', value: '12' },
    { id: 'completed-today', label: 'Completed Today', value: '5' },
    { id: 'overdue', label: 'Overdue', value: '2' },
  ];
}
