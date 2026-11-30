import { provideTestWorkspaceAccess } from '../workspace-access/access.testing';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { defer, of } from 'rxjs';
import { LoadWorkflowLibrary } from './persistence/load-workflow-library';
import { SaveAgentPersona } from './persistence/save-agent-persona';
import type { AgentPersona } from './agent-persona';
import { provideRouter } from '@angular/router';
import { agentPersonaSchema } from './agent-persona.schema';
import { personaFormSchema } from './persona-form.schema';
import { WorkflowEditor } from './workflow-editor';

const valid = {
  id: 'stable-id',
  name: 'Analyst',
  role: 'Analysis',
  instructions: 'Produce a plan.',
  modelProfile: { provider: 'demo', model: 'demo-model' },
};

beforeEach(() => localStorage.clear());
afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('Persona contracts', () => {
  it('preserves the base Artifact contract without adding nonblank constraints', () => {
    expect(agentPersonaSchema.safeParse({ ...valid, name: '' }).success).toBe(true);
    expect(personaFormSchema.safeParse({ ...valid, name: '  ' }).success).toBe(false);
  });
  it('accepts omitted temperature but rejects wrong types and nonfinite values', () => {
    expect(agentPersonaSchema.parse(valid).modelProfile.temperature).toBeUndefined();
    for (const temperature of ['0.5', NaN, Infinity]) {
      expect(
        agentPersonaSchema.safeParse({
          ...valid,
          modelProfile: { ...valid.modelProfile, temperature },
        }).success,
      ).toBe(false);
    }
  });
  it('trims form fields without inventing a provider-specific temperature range', () => {
    const result = personaFormSchema.parse({
      ...valid,
      name: ' Analyst ',
      modelProfile: { ...valid.modelProfile, temperature: 3 },
    });
    expect(result.name).toBe('Analyst');
    expect(result.modelProfile.temperature).toBe(3);
  });
});

describe('Persona editing', () => {
  let stored: AgentPersona[];
  beforeEach(() => {
    stored = [];
    TestBed.configureTestingModule({
      imports: [WorkflowEditor],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        {
          provide: LoadWorkflowLibrary,
          useValue: {
            execute: () => defer(() => of({ personas: structuredClone(stored), workflows: [] })),
          },
        },
        {
          provide: SaveAgentPersona,
          useValue: {
            execute: (persona: AgentPersona) =>
              defer(() => {
                stored = [...stored.filter((item) => item.id !== persona.id), persona];
                return of(persona);
              }),
          },
        },
      ],
    });
  });

  async function setup() {
    const fixture = TestBed.createComponent(WorkflowEditor);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const click = async (text: string) => {
      const button = [...el.querySelectorAll('button')].find((b) => b.textContent?.trim() === text);
      if (!button) throw new Error('Missing button: ' + text);
      button.click();
      await fixture.whenStable();
    };
    const fill = (field: string, value: string) => {
      const input = el.querySelector<HTMLInputElement | HTMLTextAreaElement>('#persona-' + field)!;
      input.value = value;
      input.dispatchEvent(new Event('input', { bubbles: true }));
    };
    const submit = async () => {
      el.querySelector('form')!.dispatchEvent(
        new Event('submit', { bubbles: true, cancelable: true }),
      );
      await fixture.whenStable();
    };
    const fillValid = () => {
      fill('name', ' Analyst ');
      fill('role', 'Analysis');
      fill('instructions', 'Produce a plan.');
      fill('provider', 'demo');
      fill('model', 'demo-model');
    };
    return { fixture, el, click, fill, submit, fillValid };
  }

  it('retains invalid input and publishes no persona', async () => {
    const { el, click, fill, submit, fixture } = await setup();
    await click('New Persona');
    fill('instructions', 'Keep this draft.');
    await submit();
    expect(el.querySelector('[role="alert"]')).not.toBeNull();
    expect(el.querySelector<HTMLInputElement>('#persona-name')?.getAttribute('aria-invalid')).toBe(
      'true',
    );
    expect(el.querySelector<HTMLTextAreaElement>('#persona-instructions')?.value).toBe(
      'Keep this draft.',
    );
    expect(el.querySelectorAll('[data-persona-id]')).toHaveLength(0);
    await click('Cancel');
    expect(document.activeElement).toBe(el.querySelector('#personas-heading'));
    fixture.destroy();
  });

  it('rejects a blank role alone without calling persistence and retains every entered field', async () => {
    const { el, click, fill, submit, fillValid } = await setup();
    await click('New Persona');
    fillValid();
    fill('role', '   ');
    const save = vi.spyOn(TestBed.inject(SaveAgentPersona), 'execute');
    const before = structuredClone(stored);
    await submit();
    expect(el.querySelector('#role-error')?.textContent).toContain('nonblank');
    expect(el.querySelector('#persona-role')?.getAttribute('aria-invalid')).toBe('true');
    for (const [field, value] of Object.entries({
      name: ' Analyst ',
      role: '   ',
      instructions: 'Produce a plan.',
      provider: 'demo',
      model: 'demo-model',
    })) {
      expect(
        el.querySelector<HTMLInputElement | HTMLTextAreaElement>('#persona-' + field)?.value,
      ).toBe(value);
    }
    expect(
      el.querySelectorAll('input[aria-invalid="true"], textarea[aria-invalid="true"]'),
    ).toHaveLength(1);
    expect(save).not.toHaveBeenCalled();
    expect(stored).toEqual(before);
    expect(el.querySelectorAll('[data-persona-id]')).toHaveLength(0);
    expect(el.querySelector('app-persona-form')).not.toBeNull();
  });

  it('creates, edits without changing identity, and cancels without mutating the collection', async () => {
    const { el, click, fill, submit, fillValid } = await setup();
    await click('New Persona');
    fillValid();
    await submit();
    const id = el.querySelector('[data-persona-id]')!.getAttribute('data-persona-id');
    expect(el.querySelectorAll('[data-persona-id]')).toHaveLength(1);
    await click('Analyst');
    fill('name', 'Reviewer');
    await submit();
    expect(el.querySelectorAll('[data-persona-id]')).toHaveLength(1);
    expect(el.querySelector('[data-persona-id]')!.getAttribute('data-persona-id')).toBe(id);
    await click('Reviewer');
    fill('name', 'Discard me');
    await click('Cancel');
    expect(el.querySelector('[data-persona-id]')?.textContent).toContain('Reviewer');
    expect(el.querySelector('[data-persona-id]')?.textContent).not.toContain('Discard me');
  });

  it('rejects nonnumeric temperature, permits omission, and reloads saved personas on remount', async () => {
    const { el, click, fill, submit, fillValid, fixture } = await setup();
    await click('New Persona');
    fillValid();
    fill('temperature', 'abc');
    await submit();
    expect(el.querySelector('#temperature-error')?.textContent).toContain('finite number');
    expect(el.querySelectorAll('[data-persona-id]')).toHaveLength(0);
    fill('temperature', '');
    await submit();
    await click('Analyst');
    expect(el.querySelector<HTMLInputElement>('#persona-temperature')?.value).toBe('');
    fixture.destroy();
    const next = TestBed.createComponent(WorkflowEditor);
    await next.whenStable();
    expect((next.nativeElement as HTMLElement).querySelectorAll('[data-persona-id]')).toHaveLength(
      1,
    );
  });
});

beforeEach(() => TestBed.configureTestingModule({ providers: [provideTestWorkspaceAccess()] }));
