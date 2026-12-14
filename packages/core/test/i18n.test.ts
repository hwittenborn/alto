import { describe, expect, it } from 'vitest';
import { AttentionTracker } from '../src/attention.ts';
import { describeIssue, folderStatusText, lastCheckedText, overallStatus } from '../src/describe.ts';
import { validateExclusionPattern } from '../src/exclusions.ts';
import {
  en,
  es,
  fr,
  matchLocale,
  ptBR,
  resolveLocale,
  SUPPORTED_LOCALES,
  t,
  type Locale,
  type MessageKey,
} from '../src/i18n/index.ts';
import { type AltoState, type FolderView, initialState } from '../src/state.ts';
import { validateLoginForm } from '../src/validation.ts';

function sampleFolder(overrides: Partial<FolderView> = {}): FolderView {
  return {
    id: 'docs',
    remote: 'nas',
    localPath: '/home/me/Documents',
    remotePath: 'Documents',
    addedAt: 1,
    runtime: { phase: 'idle', message: null, lastCheckedAt: 1000, progress: null, issues: [] },
    ...overrides,
  };
}

describe('i18n locale resolution', () => {
  it('matches BCP-47 and POSIX locale tags', () => {
    expect(matchLocale('pt-BR')).toBe('pt-BR');
    expect(matchLocale('pt_BR.UTF-8')).toBe('pt-BR');
    expect(matchLocale('pt-PT')).toBe('pt-BR');
    expect(matchLocale('es_ES.UTF-8')).toBe('es');
    expect(matchLocale('es-MX')).toBe('es');
    expect(matchLocale('fr_FR@euro')).toBe('fr');
    expect(matchLocale('fr-CA')).toBe('fr');
    expect(matchLocale('en_US.UTF-8')).toBe('en');
    expect(matchLocale('C')).toBeNull();
    expect(matchLocale('POSIX')).toBeNull();
    expect(matchLocale('de-DE')).toBeNull();
  });

  it('resolves system preference and falls back to English', () => {
    expect(resolveLocale('system', ['de-DE', 'pt_BR.UTF-8'])).toBe('pt-BR');
    expect(resolveLocale('system', ['es-AR', 'en-US'])).toBe('es');
    expect(resolveLocale('system', ['fr'])).toBe('fr');
    expect(resolveLocale('system', ['ja-JP', 'C'])).toBe('en');
    expect(resolveLocale('fr', ['pt-BR'])).toBe('fr');
    expect(resolveLocale('pt-BR', ['en-US'])).toBe('pt-BR');
  });
});

describe('i18n catalogs', () => {
  const catalogs: Record<Locale, Record<MessageKey, string>> = {
    en,
    'pt-BR': ptBR,
    es,
    fr,
  };

  it('contains all keys with non-empty translations and matching placeholders', () => {
    const enKeys = Object.keys(en) as MessageKey[];
    const placeholderRe = /\{([a-zA-Z0-9_]+)\}/g;

    for (const locale of SUPPORTED_LOCALES) {
      const catalog = catalogs[locale];
      for (const key of enKeys) {
        expect(catalog[key], `Missing ${key} in ${locale}`).toBeTypeOf('string');
        expect(catalog[key].trim().length, `Empty ${key} in ${locale}`).toBeGreaterThan(0);

        const expectedVars = [...en[key].matchAll(placeholderRe)].map((m) => m[1]).sort();
        const actualVars = [...catalog[key].matchAll(placeholderRe)].map((m) => m[1]).sort();
        expect(actualVars, `Placeholder mismatch for ${key} in ${locale}`).toEqual(expectedVars);
      }
    }
  });

  it('interpolates parameters cleanly', () => {
    expect(t('pt-BR', 'overall.syncingOne', { name: 'Documentos' })).toBe("Sincronizando 'Documentos'…");
    expect(t('es', 'overall.syncingMany', { count: 3 })).toBe('Sincronizando 3 carpetas…');
    expect(t('fr', 'tray.tooltip', { message: 'Tous les fichiers sont synchronisés.' })).toBe(
      'Alto — Tous les fichiers sont synchronisés.',
    );
  });
});

describe('localized core helpers', () => {
  it('translates folder and overall statuses', () => {
    const syncing = sampleFolder({
      runtime: { phase: 'syncing', message: null, lastCheckedAt: null, progress: null, issues: [] },
    });
    expect(folderStatusText(syncing, 'pt-BR')).toBe('Sincronizando…');
    expect(folderStatusText(syncing, 'es')).toBe('Sincronizando…');
    expect(folderStatusText(syncing, 'fr')).toBe('Synchronisation…');

    expect(overallStatus([sampleFolder()], 'pt-BR').message).toBe('Todos os arquivos estão sincronizados.');
    expect(overallStatus([sampleFolder()], 'es').message).toBe('Todos los archivos están sincronizados.');
    expect(overallStatus([sampleFolder()], 'fr').message).toBe('Tous les fichiers sont synchronisés.');
  });

  it('translates relative check timestamps', () => {
    const now = 1_000_000;
    expect(lastCheckedText(now - 5_000, now, 'en')).toBe('Last checked just now');
    expect(lastCheckedText(now - 5_000, now, 'pt-BR')).toBe('Última verificação agora mesmo');
    expect(lastCheckedText(now - 5_000, now, 'es')).toBe('Última comprobación ahora mismo');
    expect(lastCheckedText(now - 5_000, now, 'fr')).toBe('Dernière vérification à l’instant');
  });

  it('translates issues, notifications, and validation messages', () => {
    const folder = sampleFolder();
    const issue = {
      id: 'mass-deletion:local',
      kind: 'mass-deletion' as const,
      side: 'local' as const,
      count: 5,
      total: 10,
      detectedAt: 1,
    };
    expect(describeIssue(issue, folder, '/home/me', 'pt-BR').title).toBe('5 arquivos foram excluídos no servidor');
    expect(describeIssue(issue, folder, '/home/me', 'es').title).toBe('Se eliminaron 5 archivos en el servidor');
    expect(describeIssue(issue, folder, '/home/me', 'fr').title).toBe('5 fichiers ont été supprimés sur le serveur');

    const state: AltoState = {
      ...initialState('/home/me', 'laptop'),
      folders: [sampleFolder({ runtime: { phase: 'idle', message: null, lastCheckedAt: null, progress: null, issues: [issue] } })],
    };
    const [notice] = new AttentionTracker().update(state, 'pt-BR');
    expect(notice?.title).toBe('Confirmar exclusões');

    expect(validateExclusionPattern('', 'pt-BR')).toBe('O padrão não pode ficar vazio.');
    expect(validateLoginForm('webdav', '', {}, [], 'es').errors.name).toBe('Se requiere un nombre.');
    expect(validateLoginForm('webdav', '', {}, [], 'fr').errors.url).toBe('L’URL du serveur est requise.');
  });
});
