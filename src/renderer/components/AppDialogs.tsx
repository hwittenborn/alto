import { type LanguagePreference, LOCALE_LABELS, SUPPORTED_LOCALES } from '@alto/core';
import buildInfo from '@alto/node/build-info.json';
import { useAltoState } from '@alto/react';
import {
  AdwAboutDialog,
  AdwActionRow,
  AdwComboRow,
  AdwDialog,
  AdwHeaderBar,
  AdwPreferencesGroup,
  AdwPreferencesPage,
  AdwSwitchRow,
  AdwToolbarView,
  GtkWindowTitle,
} from '@gtk-js/adwaita';
import { useEffect, useState } from 'react';
import type { AppInfo } from '@/ipc-shared';
import { useI18n } from '../i18n';
import { host } from '../ui';

declare const ALTO_RELEASE_NOTES: string;

const LANGUAGE_OPTIONS: readonly LanguagePreference[] = ['system', ...SUPPORTED_LOCALES];
const CONCURRENCY_OPTIONS = [1, 2, 3, 4] as const;
const TRANSFER_CONCURRENCY_OPTIONS = [4, 6, 8, 12] as const;

export function AboutDialog({ visible, onClosed }: { visible: boolean; onClosed(): void }) {
  const { t } = useI18n();
  const rcloneVersion = useAltoState((s) => s.rcloneVersion);
  return (
    <AdwAboutDialog
      visible={visible}
      onClosed={onClosed}
      onOpenUrl={(url) => void host.openUrl(url)}
      applicationName="Alto"
      applicationIcon="ComHunterwittenbornAlto"
      developerName="Hunter Wittenborn"
      version={buildInfo.displayVersion}
      comments={t('about.comments')}
      website="https://github.com/hwittenborn/alto"
      supportUrl="https://github.com/hwittenborn/alto/discussions"
      issueUrl="https://github.com/hwittenborn/alto/issues"
      releaseNotes={ALTO_RELEASE_NOTES}
      releaseNotesVersion={buildInfo.version}
      debugInfo={`Alto ${buildInfo.displayVersion}\nrclone ${rcloneVersion ?? 'unknown'}\n${navigator.userAgent}`}
      copyright="© 2022-2026 Hunter Wittenborn"
      licenseType="GPL-3.0-or-later"
      developers={['Hunter Wittenborn https://hunterwittenborn.com']}
      creditSections={[{ name: t('about.appIconsBy'), people: ['Adrien Facélina'] }]}
      legalSections={[{ title: t('about.providerLogos'), copyright: 'selfh.st/icons', licenseType: 'CC-BY-4.0' }]}
    />
  );
}

export function PreferencesDialog({ visible, onClosed }: { visible: boolean; onClosed(): void }) {
  const { t, language, setLanguage } = useI18n();
  const [info, setInfo] = useState<AppInfo | null>(null);
  const rcloneVersion = useAltoState((s) => s.rcloneVersion);

  useEffect(() => {
    if (visible) void host.info().then(setInfo);
  }, [visible]);

  const languageItems = LANGUAGE_OPTIONS.map((option) =>
    option === 'system' ? t('preferences.languageSystem') : LOCALE_LABELS[option],
  );
  const selectedLanguageIndex = Math.max(0, LANGUAGE_OPTIONS.indexOf(language));

  return (
    <AdwDialog visible={visible} title={t('preferences.title')} contentWidth={480} contentHeight={460} onClosed={onClosed}>
      <AdwToolbarView
        style={{ height: '100%' }}
        topBars={<AdwHeaderBar titleWidget={<GtkWindowTitle title={t('preferences.title')} />} />}
        content={
          <AdwPreferencesPage>
            <AdwPreferencesGroup title={t('preferences.general')}>
              <AdwSwitchRow
                title={t('preferences.runInBackground')}
                subtitle={t('preferences.runInBackgroundSubtitle')}
                active={info?.autostart ?? false}
                onActiveChanged={(active) => {
                  void host.setAutostart(active).then((autostart) => setInfo((i) => (i ? { ...i, autostart } : i)));
                }}
              />
              <AdwComboRow
                title={t('preferences.language')}
                items={languageItems}
                selected={selectedLanguageIndex}
                onSelected={(index) => {
                  const chosen = LANGUAGE_OPTIONS[index];
                  if (chosen) void setLanguage(chosen);
                }}
              />
              <AdwComboRow
                title={t('preferences.folderConcurrency')}
                subtitle={t('preferences.folderConcurrencySubtitle')}
                items={CONCURRENCY_OPTIONS.map((n) => String(n))}
                selected={Math.max(0, CONCURRENCY_OPTIONS.indexOf((info?.folderConcurrency ?? 2) as 1 | 2 | 3 | 4))}
                onSelected={(index) => {
                  const chosen = CONCURRENCY_OPTIONS[index];
                  if (!chosen) return;
                  void host
                    .setFolderConcurrency(chosen)
                    .then((folderConcurrency) => setInfo((i) => (i ? { ...i, folderConcurrency } : i)));
                }}
              />
              <AdwComboRow
                title={t('preferences.transferConcurrency')}
                subtitle={t('preferences.transferConcurrencySubtitle')}
                items={TRANSFER_CONCURRENCY_OPTIONS.map((n) => String(n))}
                selected={Math.max(
                  0,
                  TRANSFER_CONCURRENCY_OPTIONS.indexOf((info?.transferConcurrency ?? 6) as 4 | 6 | 8 | 12),
                )}
                onSelected={(index) => {
                  const chosen = TRANSFER_CONCURRENCY_OPTIONS[index];
                  if (!chosen) return;
                  void host
                    .setTransferConcurrency(chosen)
                    .then((transferConcurrency) => setInfo((i) => (i ? { ...i, transferConcurrency } : i)));
                }}
              />
            </AdwPreferencesGroup>
            <AdwPreferencesGroup title="rclone">
              <AdwActionRow title={t('preferences.version')} subtitle={rcloneVersion ?? '—'} className="property" />
              <AdwActionRow title={t('preferences.program')} subtitle={info?.rclonePath ?? '—'} className="property" />
              <AdwActionRow
                title={t('preferences.configuration')}
                subtitle={info ? `${info.configDir}/rclone.conf` : '—'}
                className="property"
              />
            </AdwPreferencesGroup>
          </AdwPreferencesPage>
        }
      />
    </AdwDialog>
  );
}
