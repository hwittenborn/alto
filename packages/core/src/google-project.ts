import { getProvider } from './providers.ts';

/**
 * Google Drive requests are counted against a Google Cloud project of the
 * user's own, named in the `X-Goog-User-Project` header, rather than against
 * the project of Alto's OAuth client (which every Alto user would share).
 * Alto's client still signs in, with only the Drive scope.
 *
 * Google doesn't let an app create a project or learn its ID without access
 * to all of the user's Google Cloud resources, so the user makes one in
 * Google's "personal mode" setup: this link names it "Alto" and turns on the
 * Workspace APIs, Drive among them. The OAuth client that comes with it goes
 * unused: Alto only reads the project ID from the file it downloads.
 */
export const GOOGLE_PROJECT_SETUP_URL =
  'https://console.cloud.google.com/auth/overview/personal?clientType=desktop&projectName=Alto&apis=ws';

/**
 * The setup link for one Google account: a browser that's signed in to
 * several opens it as that one, and one that isn't signed in to it asks which
 * to use. (`authuser` on the setup link itself falls back to another account
 * without saying so.)
 */
export function googleProjectSetupUrl(email: string | null): string {
  if (!email) return GOOGLE_PROJECT_SETUP_URL;
  const params = new URLSearchParams({ Email: email, continue: GOOGLE_PROJECT_SETUP_URL });
  return `https://accounts.google.com/AccountChooser?${params}`;
}

/** Whose Drive a remote's access token is for. The Drive scope is enough to ask. */
export const GOOGLE_ACCOUNT_URL = 'https://www.googleapis.com/drive/v3/about?fields=user(emailAddress)';

/** The access token in a remote's configuration, and when it runs out. */
export function googleAccessToken(cfg: Record<string, string>): { token: string; expiry: number } | null {
  try {
    const json = JSON.parse(cfg.token ?? '') as { access_token?: unknown; expiry?: unknown } | null;
    if (typeof json?.access_token !== 'string' || json.access_token === '') return null;
    return { token: json.access_token, expiry: Date.parse(String(json.expiry)) || 0 };
  } catch {
    return null;
  }
}

export const GOOGLE_PROJECT_HEADER = 'X-Goog-User-Project';

// Google's rules for project IDs: 6–30 lowercase letters, digits and hyphens,
// starting with a letter and not ending with a hyphen.
const PROJECT_ID = /^[a-z][a-z0-9-]{4,28}[a-z0-9]$/;

/** The project ID in a client file downloaded from the Google Cloud console, or null if it has none. */
export function parseGoogleClientFile(text: string): string | null {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof json !== 'object' || json === null) return null;
  for (const kind of ['installed', 'web']) {
    const client = (json as Record<string, unknown>)[kind];
    const id = typeof client === 'object' && client !== null ? (client as Record<string, unknown>).project_id : null;
    if (typeof id === 'string' && PROJECT_ID.test(id)) return id;
  }
  return null;
}

/**
 * Whether a Google Drive remote signs in with Alto's OAuth client (or
 * rclone's, when it names none), and so needs a project of the user's own.
 * A custom client's requests already count against its own project, and so do
 * those of a service account (or of the environment's credentials), which
 * rclone uses instead of a client.
 */
export function usesSharedGoogleClient(cfg: Record<string, string>): boolean {
  if (cfg.service_account_file || cfg.service_account_credentials || cfg.env_auth === 'true') return false;
  const clientId = (cfg.client_id ?? '').trim();
  return clientId === '' || clientId === getProvider('gdrive').oauth!.clientId;
}

/** A friendly explanation of why Google turned down a project, or null when the error is about something else. */
export function googleProjectError(text: string): string | null {
  if (/SERVICE_DISABLED|accessNotConfigured|API has not been used in project/i.test(text)) {
    return 'Google Drive isn’t turned on there. Click Open Google Again and download a new file.';
  }
  if (
    /USER_PROJECT_DENIED|CONSUMER_INVALID|CONSUMER_SUSPENDED|required permission to use project|serviceUsageConsumer|Project '[^']*' not found or deleted/i.test(
      text,
    )
  ) {
    return 'That file may be from a different Google account than the one you added to Alto. If you only just downloaded it, wait a few minutes and choose it again.';
  }
  return null;
}

/** How long Google may take to let an account use a project it just made, and how often to ask. */
export const GOOGLE_PROJECT_WAIT = { timeout: 120_000, interval: 5_000 };
