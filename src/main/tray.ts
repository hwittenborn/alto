import { type AltoState, DEFAULT_LOCALE, lastCheckedText, type Locale, overallStatus, t } from '@alto/core';

import { Menu, nativeImage, Tray } from 'electron';
import { assetPath } from './paths';

export interface TrayActions {
  open(): void;
  syncNow(): void;
  togglePauseAll?(paused: boolean): void;
  quit(): void;
}

/** How often "Last checked …" is brought up to date. */
const REFRESH_INTERVAL = 30_000;

/** Status icon in the panel (StatusNotifierItem), mirroring the overall sync status. */
export class AltoTray {
  private tray: Tray | null = null;
  private state: AltoState | null = null;
  private locale: Locale;
  private lastKey = '';
  private readonly refresh = setInterval(() => this.render(), REFRESH_INTERVAL);

  constructor(
    private readonly actions: TrayActions,
    locale: Locale = DEFAULT_LOCALE,
  ) {
    this.locale = locale;
  }

  setLocale(locale: Locale): void {
    if (this.locale === locale) return;
    this.locale = locale;
    this.render();
  }

  update(state: AltoState): void {
    this.state = state;
    this.render();
  }

  private render(): void {
    const state = this.state;
    if (!state) return;
    const overall = overallStatus(state.folders, this.locale);
    const icon = state.error ? 'warning' : overall.kind;
    const message = state.error
      ? t(this.locale, 'status.errorFallback')
      : overall.message || t(this.locale, 'overall.awaiting');
    const checked =
      overall.lastCheckedAt === null ? null : lastCheckedText(overall.lastCheckedAt, Date.now(), this.locale);
    const hasFolders = state.folders.length > 0;
    const allPaused = hasFolders && overall.kind === 'paused';
    const key = `${this.locale}|${icon}|${message}|${checked}|${hasFolders}|${allPaused}`;
    if (key === this.lastKey) return;
    this.lastKey = key;
    if (process.env.ALTO_DEBUG) console.debug(`Tray: ${icon}, ${message} (${checked ?? 'not checked yet'})`);

    const image = nativeImage.createFromPath(assetPath('tray', `${icon}.png`));
    if (!this.tray) {
      try {
        this.tray = new Tray(image);
      } catch {
        return; // No status notifier host (e.g. headless sessions).
      }
      this.tray.on('click', () => this.actions.open());
    } else {
      this.tray.setImage(image);
    }
    this.tray.setToolTip(t(this.locale, 'tray.tooltip', { message }));
    this.tray.setContextMenu(
      Menu.buildFromTemplate([
        { label: message, enabled: false },
        ...(checked ? [{ label: checked, enabled: false }] : []),
        { type: 'separator' },
        { label: t(this.locale, 'common.open'), click: () => this.actions.open() },
        { label: t(this.locale, 'common.syncNow'), click: () => this.actions.syncNow() },
        ...(hasFolders && this.actions.togglePauseAll
          ? [
              {
                label: t(this.locale, allPaused ? 'tray.resumeAll' : 'tray.pauseAll'),
                click: () => this.actions.togglePauseAll?.(!allPaused),
              },
            ]
          : []),
        { type: 'separator' },
        { label: t(this.locale, 'common.quit'), click: () => this.actions.quit() },
      ]),
    );
  }

  destroy(): void {
    clearInterval(this.refresh);
    this.tray?.destroy();
    this.tray = null;
  }
}
