import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { RouterLink, Router } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { WorkspaceAccess } from './workspace-access';
@Component({
  selector: 'app-workspace-access',
  imports: [ReactiveFormsModule, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<main>
    <p>FlowDesk / Workspace access</p>
    <h1>Verify workspace access</h1>
    <p>
      Use your local reader or operator credential. It stays in memory and is not saved in browser
      storage.
    </p>
    <p><a routerLink="/local-drafts">Open local drafts</a></p>
    <form (submit)="verify($event)">
      <label for="workspace-credential">Workspace credential</label>
      <input
        id="workspace-credential"
        type="password"
        autocomplete="off"
        spellcheck="false"
        [formControl]="credential"
      />
      <button type="submit" [disabled]="busy() || !hasCredential()">
        {{ busy() ? 'Verifying access…' : 'Verify access' }}
      </button>
    </form>
    <p role="status">{{ busy() ? 'Verifying the server grant.' : '' }}</p>
    @if (error()) {
      <p role="alert">{{ error() }}</p>
    }
    @if (access.hasSuspended()) {
      <section aria-labelledby="suspended-heading">
        <h2 id="suspended-heading">Suspended applied draft</h2>
        <p>
          Verify the same workspace and principal to recover accepted edits. Unapplied fields are
          not recovered.
        </p>
        <button type="button" [disabled]="busy()" (click)="discard()">
          Discard suspended draft
        </button>
      </section>
    }
  </main>`,
  styles: `
    :host {
      display: block;
      min-height: 100vh;
      background: #f6f4ed;
      color: #1f302b;
      padding: 2rem;
      box-sizing: border-box;
    }
    main {
      max-width: 42rem;
      margin: 3rem auto;
      background: #fffef8;
      padding: 2rem;
      border: 1px solid #aab5ae;
    }
    h1 {
      font:
        600 2rem Georgia,
        serif;
    }
    p,
    label,
    button,
    input {
      font:
        1rem/1.5 Arial,
        sans-serif;
    }
    label,
    input {
      display: block;
    }
    input {
      box-sizing: border-box;
      width: 100%;
      margin: 0.5rem 0 1rem;
      padding: 0.6rem;
      border: 1px solid #536b5f;
    }
    button {
      padding: 0.6rem 1rem;
      background: #145c49;
      color: white;
      border: 2px solid #145c49;
      border-radius: 4px;
    }
    button:disabled {
      opacity: 0.65;
    }
    input:focus-visible,
    button:focus-visible {
      outline: 3px solid #916710;
      outline-offset: 3px;
    }
    [role='alert'] {
      color: #862719;
    }
  `,
})
export class WorkspaceAccessPage {
  protected readonly access = inject(WorkspaceAccess);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly hasCredential = signal(false);
  constructor() {
    this.credential.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((value) => this.hasCredential.set(value.length > 0));
  }
  protected readonly credential = new FormControl('', { nonNullable: true });
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  protected verify(event: Event): void {
    event.preventDefault();
    if (this.busy()) return;
    const value = this.credential.value;
    this.credential.setValue('');
    this.busy.set(true);
    this.error.set('');
    this.access
      .verify(value)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.busy.set(false);
          void this.router.navigateByUrl('/workflows');
        },
        error: (error: unknown) => {
          this.busy.set(false);
          this.error.set(
            error instanceof Error && error.message.startsWith('Suspended edits')
              ? error.message
              : 'Access could not be verified. Check the credential and local API availability.',
          );
        },
      });
  }
  protected discard(): void {
    if (window.confirm('Discard the suspended applied draft?')) this.access.discardSuspended();
  }
}
