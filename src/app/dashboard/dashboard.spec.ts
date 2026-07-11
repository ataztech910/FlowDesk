import { TestBed } from '@angular/core/testing';
import { Dashboard } from './dashboard';

describe('Dashboard', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Dashboard],
    }).compileComponents();
  });

  it('should create the dashboard', () => {
    const fixture = TestBed.createComponent(Dashboard);
    const dashboard = fixture.componentInstance;
    expect(dashboard).toBeTruthy();
  });

  it('should render the statistics, task list, and activity sections', async () => {
    const fixture = TestBed.createComponent(Dashboard);
    await fixture.whenStable();
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('app-statistics-cards')).toBeTruthy();
    expect(compiled.querySelector('app-task-list')).toBeTruthy();
    expect(compiled.querySelector('app-activity-feed')).toBeTruthy();
  });

  it('should emit createTask when the New Task button is clicked', () => {
    const fixture = TestBed.createComponent(Dashboard);
    const dashboard = fixture.componentInstance;
    const onCreateTask = vi.fn();
    dashboard.createTask.subscribe(onCreateTask);

    fixture.nativeElement.querySelector('button').click();

    expect(onCreateTask).toHaveBeenCalled();
  });
});
