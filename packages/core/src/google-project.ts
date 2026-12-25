import { getProvider } from './providers.ts';

/**
 * Google Drive requests count against a Google Cloud project of the user's
 * own rather than Alto's, which every Alto user would share. Only the user can
 * make one: an app would need access to all of their Google Cloud resources.
 * This names it "Alto" and turns on Drive.
 */
const SETUP_URL = 'https://console.cloud.google.com/auth/overview/personal?clientType=desktop&projectName=Alto&apis=ws';

/** The setup link, opened as one Google account. (With `authuser`, Google may silently use another.) */
export function googleProjectSetupUrl(email?: string): string {
  if (!email) return SETUP_URL;
  return `https://accounts.google.com/AccountChooser?${new URLSearchParams({ Email: email, continue: SETUP_URL })}`;
}

export const GOOGLE_PROJECT_HEADER = 'X-Goog-User-Project';

// Google's rules for project IDs: 6–30 lowercase letters, digits and hyphens,
// starting with a letter and not ending with a hyphen.
const PROJECT_ID = /^[a-z][a-z0-9-]{4,28}[a-z0-9]$/;

/** The project ID in a client file downloaded from the Google Cloud console, or null if it has none. */
export function parseGoogleClientFile(text: string): string | null {
  try {
    const json = JSON.parse(text);
    const id: unknown = (json.installed ?? json.web)?.project_id;
    return typeof id === 'string' && PROJECT_ID.test(id) ? id : null;
  } catch {
    return null;
  }
}

/** Whether a Google Drive remote's requests count against a project shared by every user: Alto's or rclone's. */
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
