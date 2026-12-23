import { RETURN_URL } from '../sign-in-page';

/** Coming back from the browser mustn't leave the sign-in screen: that cancels it. */
export function redirectSystemPath({ path, initial }: { path: string; initial: boolean }): string | null {
  if (!path.startsWith(RETURN_URL)) return path;
  return initial ? '/' : null;
}
