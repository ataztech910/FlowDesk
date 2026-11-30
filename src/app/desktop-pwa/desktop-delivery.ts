import { computed, inject, Injectable, InjectionToken, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { SwUpdate, type VersionReadyEvent } from '@angular/service-worker';
export const DESKTOP_RELOAD = new InjectionToken<() => void>('Desktop full-page reload', {
  providedIn: 'root',
  factory: () => () => window.location.reload(),
});
@Injectable({ providedIn: 'root' })
export class DesktopDelivery {
  private readonly updates = inject(SwUpdate, { optional: true });
  private readonly reloadPage = inject(DESKTOP_RELOAD);
  readonly supported = this.updates?.isEnabled === true;
  readonly ready = signal<VersionReadyEvent | null>(null);
  readonly checking = signal(false);
  readonly deferred = signal(false);
  readonly recoveryRequired = signal(false);
  readonly error = signal('');
  readonly notice = signal('');
  readonly reloading = signal(false);
  readonly canReload = computed(
    () => this.supported && (this.ready() !== null || this.recoveryRequired()) && !this.reloading(),
  );
  constructor() {
    if (!this.supported || !this.updates) return;
    this.updates.versionUpdates.pipe(takeUntilDestroyed()).subscribe((event) => {
      switch (event.type) {
        case 'VERSION_DETECTED':
          this.notice.set('Downloading an application update. Keep editing while it completes.');
          break;
        case 'VERSION_READY':
          this.ready.set(event);
          this.deferred.set(false);
          this.error.set('');
          this.notice.set('A complete application update is ready.');
          break;
        case 'NO_NEW_VERSION_DETECTED':
          if (!this.ready()) this.notice.set('No new application version was found.');
          break;
        case 'VERSION_INSTALLATION_FAILED':
          this.ready.set(null);
          this.error.set(
            'The update could not be installed. Your current editing session is retained.',
          );
          break;
      }
    });
    this.updates.unrecoverable.pipe(takeUntilDestroyed()).subscribe(() => this.requireRecovery());
  }
  private requireRecovery(): void {
    this.ready.set(null);
    this.recoveryRequired.set(true);
    this.error.set(
      'This application version cannot continue reliably. Protect your work before reloading.',
    );
  }
  async check(): Promise<void> {
    if (!this.supported || !this.updates || this.checking() || this.reloading()) return;
    this.checking.set(true);
    if (!this.recoveryRequired()) this.error.set('');
    try {
      await this.updates.checkForUpdate();
    } catch {
      this.error.set('Updates could not be checked. Your current work is retained.');
    } finally {
      this.checking.set(false);
    }
  }
  continueEditing(): void {
    this.deferred.set(true);
    this.notice.set(
      this.recoveryRequired()
        ? 'Reload is deferred. This version may fail; protect current work as soon as possible.'
        : 'Continuing with the current version. You can reload when your work is protected.',
    );
  }
  rejectReload(message: string): false {
    this.error.set(message);
    return false;
  }
  requestReload(prepare: () => boolean): boolean {
    if (!this.canReload()) return false;
    const version = this.ready()?.latestVersion.hash;
    const priorError = this.error();
    if (!prepare()) {
      if (this.error() === priorError)
        this.error.set('Reload was blocked or cancelled. Your current session is retained.');
      return false;
    }
    if (!this.canReload() || this.ready()?.latestVersion.hash !== version) {
      this.error.set('Update readiness changed. Review the reload decision again.');
      return false;
    }
    this.reloading.set(true);
    this.reloadPage();
    return true;
  }
}
