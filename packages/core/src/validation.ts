import { DEFAULT_LOCALE, type Locale, t } from './i18n/index.ts';
import { getProvider, type ProviderFieldId, type ProviderId, type ProviderValues } from './providers.ts';

/** rclone remote names Alto accepts (see the message in `validateRemoteName`). */
const REMOTE_NAME_RE = /^[0-9a-zA-Z_.]([0-9a-zA-Z_. -]*[0-9a-zA-Z_.-])?$/;

/** Validate a remote (server) name. Returns an error message, or null when valid. */
export function validateRemoteName(
  name: string,
  existingNames: readonly string[],
  locale: Locale = DEFAULT_LOCALE,
): string | null {
  if (name === '') return t(locale, 'validation.remoteName.required');
  if (existingNames.includes(name)) return t(locale, 'validation.remoteName.exists');
  if (!REMOTE_NAME_RE.test(name)) {
    return t(locale, 'validation.remoteName.invalid');
  }
  return null;
}

/**
 * Validate a server URL. `disallowDavSuffix` rejects URLs that already
 * include Nextcloud/ownCloud's `/remote.php/...` WebDAV suffix.
 */
export function validateServerUrl(
  text: string,
  disallowDavSuffix = false,
  locale: Locale = DEFAULT_LOCALE,
): string | null {
  if (text.trim() === '') return t(locale, 'validation.serverUrl.required');
  let url: URL;
  try {
    url = new URL(text.trim());
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    return t(locale, 'validation.serverUrl.invalid', {
      reason: reason.replace(/^Invalid URL:?\s*/i, '') || t(locale, 'validation.serverUrl.invalidFallback'),
    });
  }
  if (!['http:', 'https:'].includes(url.protocol)) {
    return t(locale, 'validation.serverUrl.unknownScheme', { scheme: url.protocol.replace(/:$/, '') });
  }
  if (url.hostname === '') return t(locale, 'validation.serverUrl.noDomain');
  if (url.password !== '') return t(locale, 'validation.serverUrl.hasPassword');
  if (disallowDavSuffix) {
    const match = url.pathname.match(/\/remote\.php\/.*/);
    if (match) return t(locale, 'validation.serverUrl.davSuffix', { suffix: match[0] });
  }
  return null;
}

/** Validate a 6-digit TOTP code. Empty is allowed (the field is optional). */
export function validateTotp(code: string, locale: Locale = DEFAULT_LOCALE): string | null {
  if (code === '') return null;
  if (!/^\d*$/.test(code)) {
    return t(locale, 'validation.totp.digitsOnly');
  }
  if (code.length !== 6) return t(locale, 'validation.totp.length');
  return null;
}

/**
 * Validate a Jottacloud personal login token: base64url-encoded JSON naming
 * the service to sign in to. Empty is allowed (the browser is used then).
 */
export function validateJottacloudLoginToken(text: string, locale: Locale = DEFAULT_LOCALE): string | null {
  const token = text.replace(/\s+/g, '');
  if (token === '') return null;
  const invalid = t(locale, 'validation.jottacloudToken.invalid');
  if (!/^[A-Za-z0-9_-]+$/.test(token)) return invalid;
  try {
    const padded = token.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (token.length % 4)) % 4);
    const json: unknown = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(padded), (c) => c.charCodeAt(0))));
    const fields = json as { well_known_link?: unknown; auth_token?: unknown } | null;
    if (typeof fields?.well_known_link !== 'string' || typeof fields.auth_token !== 'string') return invalid;
  } catch {
    return invalid;
  }
  return null;
}

export interface LoginFormValidation {
  /** Per-field error messages (only fields with errors are present). */
  errors: Partial<Record<ProviderFieldId | 'name', string>>;
  /** Whether the form can be submitted. */
  valid: boolean;
}

/** Validate a whole login form for a provider. */
export function validateLoginForm(
  providerId: ProviderId,
  name: string,
  values: ProviderValues,
  existingNames: readonly string[],
  locale: Locale = DEFAULT_LOCALE,
): LoginFormValidation {
  const provider = getProvider(providerId);
  const errors: LoginFormValidation['errors'] = {};

  const nameError = validateRemoteName(name, existingNames, locale);
  if (nameError) errors.name = nameError;

  for (const field of provider.fields) {
    const value = values[field.id] ?? '';
    let error: string | null = null;
    switch (field.kind) {
      case 'url':
        error = validateServerUrl(value, providerId === 'nextcloud' || providerId === 'owncloud', locale);
        break;
      case 'totp':
        error = validateTotp(value, locale);
        break;
      case 'select':
        if (!field.options?.some((o) => o.value === value)) error = t(locale, 'validation.select.required');
        break;
      default:
        if (field.required && value === '') error = t(locale, 'validation.field.required');
    }
    if (!error && field.id === 'loginToken') error = validateJottacloudLoginToken(value, locale);
    if (error) errors[field.id] = error;
  }

  // A custom OAuth client needs both its ID and its secret. The error goes on
  // the half that was filled in.
  const clientId = (values.clientId ?? '').trim();
  const clientSecret = (values.clientSecret ?? '').trim();
  if (clientId !== '' && clientSecret === '') errors.clientId = t(locale, 'validation.oauth.missingSecret');
  if (clientSecret !== '' && clientId === '') errors.clientSecret = t(locale, 'validation.oauth.missingId');

  return { errors, valid: Object.keys(errors).length === 0 };
}
