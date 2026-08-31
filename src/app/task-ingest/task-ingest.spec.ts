import { TestBed } from '@angular/core/testing';

import { TaskIdGenerator } from './task-id-generator';
import { TaskIngest } from './task-ingest';

describe('TaskIngest behavior', () => {
  let taskIngest: TaskIngest;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        TaskIngest,
        {
          provide: TaskIdGenerator,
          useValue: {
            generate: () => 'task-1',
          },
        },
      ],
    });

    taskIngest = TestBed.inject(TaskIngest);
  });

  it('rejects a task draft with an empty title', () => {
    expect(() => taskIngest.ingest({ title: '   ' })).toThrowError(
      'taskDraft.title must not be empty.',
    );
  });

  it('classifies bug tasks from the task title', () => {
    const task = taskIngest.ingest({ title: 'Fix login bug' });

    expect(task).toEqual({
      id: 'task-1',
      title: 'Fix login bug',
      category: 'bug',
    });
  });
});
