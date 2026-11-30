import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  effect,
  ElementRef,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import type { AgentPersona } from './agent-persona';
import { personaFormSchema } from './persona-form.schema';

@Component({
  selector: 'app-persona-form',
  imports: [ReactiveFormsModule],
  templateUrl: './persona-form.html',
  styleUrl: './persona-form.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PersonaForm {
  readonly persona = input<AgentPersona | null>(null);
  readonly busy = input(false);
  readonly saveError = input('');
  private creationId: string = crypto.randomUUID();
  readonly applied = output<AgentPersona>();
  readonly cancelled = output<void>();
  protected readonly errors = signal<Partial<Record<string, string>>>({});
  private readonly firstInput = viewChild.required<ElementRef<HTMLInputElement>>('firstInput');

  protected readonly form = new FormGroup({
    name: new FormControl('', { nonNullable: true }),
    role: new FormControl('', { nonNullable: true }),
    instructions: new FormControl('', { nonNullable: true }),
    provider: new FormControl('', { nonNullable: true }),
    model: new FormControl('', { nonNullable: true }),
    temperature: new FormControl('', { nonNullable: true }),
  });

  constructor() {
    effect(() => {
      const p = this.persona();
      this.creationId = p?.id ?? crypto.randomUUID();
      this.form.reset({
        name: p?.name ?? '',
        role: p?.role ?? '',
        instructions: p?.instructions ?? '',
        provider: p?.modelProfile.provider ?? '',
        model: p?.modelProfile.model ?? '',
        temperature: p?.modelProfile.temperature?.toString() ?? '',
      });
      this.errors.set({});
    });
    afterNextRender(() => this.firstInput().nativeElement.focus());
  }

  protected submit(): void {
    if (this.busy()) return;
    const values = this.form.getRawValue();
    const temperature = values.temperature.trim();
    const result = personaFormSchema.safeParse({
      id: this.creationId,
      name: values.name,
      role: values.role,
      instructions: values.instructions,
      modelProfile: {
        provider: values.provider,
        model: values.model,
        ...(temperature === '' ? {} : { temperature: Number(temperature) }),
      },
    });
    if (!result.success) {
      const errors: Partial<Record<string, string>> = {};
      for (const issue of result.error.issues) {
        const key = String(issue.path.at(-1));
        errors[key] ??=
          key === 'temperature' ? 'Enter a finite number or leave blank.' : issue.message;
      }
      this.errors.set(errors);
      return;
    }
    this.errors.set({});
    this.applied.emit(result.data);
  }
}
