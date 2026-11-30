import { ChangeDetectionStrategy, Component, inject, output } from '@angular/core';
import { DesktopDelivery } from './desktop-delivery';
@Component({
  selector: 'app-desktop-update-banner',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `@if (delivery.supported) {
    <section aria-label="Application updates">
      <h2>
        {{
          delivery.recoveryRequired()
            ? 'Application recovery required'
            : delivery.ready()
              ? 'An application update is ready'
              : 'Application updates'
        }}
      </h2>
      <p role="status" aria-live="polite">{{ delivery.notice() }}</p>
      @if (delivery.error()) {
        <p role="alert">{{ delivery.error() }}</p>
      }
      <button
        type="button"
        [disabled]="delivery.checking() || delivery.reloading()"
        (click)="delivery.check()"
      >
        {{ delivery.checking() ? 'Checking for updates…' : 'Check for updates' }}
      </button>
      @if (delivery.canReload()) {
        <button type="button" (click)="delivery.continueEditing()">Continue editing</button>
        <button type="button" (click)="reloadRequested.emit()">Protect and reload</button>
      }
      @if (delivery.deferred()) {
        <p>The reload choice remains available when your work is ready.</p>
      }
    </section>
  }`,
  styles: `
    section {
      max-width: 48rem;
      margin: 1rem 0;
      padding: 1rem;
      border: 1px solid #71877c;
      border-left: 4px solid #145c49;
      background: #fffef8;
      color: #1f302b;
      font:
        1rem/1.5 Arial,
        sans-serif;
    }
    h2 {
      margin: 0 0 0.5rem;
      font:
        600 1.3rem Georgia,
        serif;
    }
    button {
      margin: 0.25rem 0.5rem 0.25rem 0;
      padding: 0.5rem 0.75rem;
      border: 2px solid #145c49;
      background: #145c49;
      color: white;
      font: inherit;
      border-radius: 4px;
    }
    button:disabled {
      opacity: 0.6;
    }
    button:focus-visible {
      outline: 3px solid #916710;
      outline-offset: 3px;
    }
    [role='alert'] {
      color: #862719;
    }
  `,
})
export class DesktopUpdateBanner {
  protected readonly delivery = inject(DesktopDelivery);
  readonly reloadRequested = output<void>();
}
