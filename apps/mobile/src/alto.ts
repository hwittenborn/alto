/** The real Alto, on the phone: the engine, over the rclone that comes with the app. */
import { Alto, errorText, type LocalFs, progressTracker, RcloneClient, delay } from '@alto/core';
import { AppRegistry, AppState } from 'react-native';
import { openStorage } from './database';
import { native } from './native';
import { createNotices } from './notices';
import { onForeground } from './permissions';
import { SIGN_IN_PAGE } from './sign-in-page';

const RCLONE_START_TIMEOUT = 20_000;
const JUST_STARTED = 10_000;
/** Between updates of the status notification: Android drops faster ones. */
const STATUS_INTERVAL = 1000;
/**
 * Android doesn't animate the progress bar in a notification, and rclone counts
 * large pieces at once (48 MB with Dropbox). So it goes there in steps: this
 * often, and by this much of what's left.
 */
const PROGRESS_INTERVAL = 500;
const STEP = 0.12;
const MIN_STEP = 0.004;
/** Between updates of how full accounts are, when Alto is opened. */
const USAGE_INTERVAL = 5 * 60_000;

function phoneFs(): LocalFs {
  const listeners = new Map<number, (relPath?: string) => void>();
  native.addListener('onFileChange', ({ watcher, path }) => listeners.get(watcher)?.(path));
  return {
    homeDir: native.homeDir,
    caseInsensitive: true,
    stat: (path) => native.stat(path),
    readTextFile: (path) => native.readTextFile(path),
    writeTextFile: (path, content) => native.writeTextFile(path, content),
    watch: (path, onChange) => {
      const watcher = native.watch(path);
      listeners.set(watcher, onChange);
      return () => {
        listeners.delete(watcher);
        native.unwatch(watcher);
      };
    },
  };
}

/**
 * Runs the background service while there's something for it to do, and keeps
 * its notification up to date. Returns whether that still has something to say.
 */
function driveService(alto: Alto): () => boolean {
  const track = progressTracker();
  let service = '';
  let progress: number | null = null;
  /** What the progress bar says: on its way to `progress`. */
  let shown = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const showStatus = () => {
    timer = null;
    const { held, overall } = alto.store.getState();
    shown = progress === null ? 0 : Math.min(progress, shown + Math.max(MIN_STEP, (progress - shown) * STEP));
    native.setStatus(held ?? overall.message, progress === null ? null : Math.round(shown * 1000));
    if (progress !== null && shown < progress) timer = setTimeout(showStatus, PROGRESS_INTERVAL);
  };
  alto.store.subscribe(({ ready, folders, logins, held }) => {
    if (!ready) return;
    const combined = track(folders);
    progress = held === null ? combined : null;
    const keep = folders.length > 0;
    // Signing in happens in the browser: without the service, Android would
    // freeze Alto behind it.
    const run = keep || logins.some((login) => login.authUrl !== null);
    if (service !== `${run} ${keep}`) {
      service = `${run} ${keep}`;
      native.setService(run, keep);
    }
    if (run) timer ??= setTimeout(showStatus, progress === null ? STATUS_INTERVAL : PROGRESS_INTERVAL);
  });
  return () => timer !== null;
}

/** Come back from the browser once rclone has what it needs from it. */
function returnAfterSignIn(alto: Alto): void {
  let waiting = false;
  alto.store.subscribe(({ logins }) => {
    const was = waiting;
    waiting = logins.some((login) => login.status === 'waiting');
    if (was && !waiting && AppState.currentState !== 'active') native.returnToAlto();
  });
}

function createAlto(): Alto {
  let endpoint = { url: 'http://127.0.0.1:1/', user: '', password: '' };
  let failure: string | null = null;
  try {
    endpoint = native.startRclone();
  } catch (err) {
    failure = errorText(err);
  }

  const rclone = new RcloneClient({ url: endpoint.url, user: endpoint.user, pass: endpoint.password });
  const alto = new Alto({
    rclone,
    storage: openStorage(),
    platform: {
      localFs: phoneFs(),
      hostName: native.deviceName,
      openAuthUrl: (url) => native.openSignIn(url),
      signInPage: SIGN_IN_PAGE,
      log: (level, message, ...data) => {
        if (level === 'error' || level === 'warn') console[level](message, ...data);
      },
    },
  });

  /** Follow what the user allows. Returns once syncing has stopped or started. */
  const applyConditions = () => {
    const waiting = native.getWaitingFor();
    return alto.setHeld(waiting?.reason ?? null, waiting?.skippable);
  };
  void applyConditions();

  /** When everything was last looked at in full. */
  let checked = 0;
  let notifying = () => false;
  const start = async () => {
    if (failure) throw new Error(failure);
    await rclone.waitUntilReady(RCLONE_START_TIMEOUT);
    notifying = driveService(alto);
    returnAfterSignIn(alto);
    alto.store.subscribe(createNotices());
    await alto.start();
    checked = Date.now();
  };
  const started = start().catch((err: unknown) => {
    alto.store.setState({ ready: false, error: errorText(err) });
  });

  native.addListener('onConditionsChange', () => void applyConditions());

  let usageChecked = Date.now();
  onForeground(() => {
    void started.then(applyConditions).then(() => {
      // Not syncNow(), which is for when someone asks: that doesn't wait for the battery.
      alto.engine.syncAll();
      if (Date.now() - usageChecked < USAGE_INTERVAL) return;
      usageChecked = Date.now();
      for (const remote of alto.store.getState().remotes) void alto.refreshRemoteUsage(remote.name);
    });
  });

  // Work.kt runs this whenever there may be something to do, and lets the
  // phone sleep again when it returns.
  AppRegistry.registerHeadlessTask('AltoWork', () => async (data: { reason: 'check' | 'change' }) => {
    await started;
    await applyConditions();
    // Starting looks at everything already, and also asks for this.
    if (data.reason === 'check' && Date.now() - checked > JUST_STARTED) alto.engine.syncAll();
    do await delay(500);
    while (alto.engine.active || notifying() || alto.store.getState().logins.length > 0);
  });

  return alto;
}

/** One for the whole app: the screens and the background service share it. */
export const alto = createAlto();
