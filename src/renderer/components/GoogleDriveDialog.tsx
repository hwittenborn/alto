import { type ActionError, googleProjectSetupUrl } from '@alto/core';
import { useAlto, useAltoState } from '@alto/react';
import {
  AdwActionRow,
  AdwCarousel,
  AdwCarouselIndicatorDots,
  AdwClamp,
  AdwDialog,
  AdwHeaderBar,
  AdwPreferencesGroup,
  AdwToolbarView,
  GtkBox,
  GtkButton,
  GtkImage,
  GtkLabel,
  GtkMenuButton,
  GtkScrolledWindow,
  GtkSpinner,
  GtkWindowTitle,
} from '@gtk-js/adwaita';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { ProviderAvatar } from '../providers';
import { host, useToast } from '../ui';
import { ErrorDialog } from './ErrorDialog';
import { LoginFlow } from './LoginDialog';

/** A page of the carousel. Pages out of view can't be focused or clicked. */
function Page({ current, children }: { current: boolean; children: ReactNode }) {
  return (
    <GtkBox orientation="vertical" hexpand style={{ height: '100%' }} inert={!current}>
      {children}
    </GtkBox>
  );
}

/** Making the Google Cloud project: opening Google's setup, then waiting for the file it downloads. */
function ProjectPage({
  email,
  signedInHere,
  checking,
  onChooseFile,
}: {
  email?: string;
  /** Whether they have just signed in, rather than had the account all along. */
  signedInHere: boolean;
  checking: boolean;
  onChooseFile(): void;
}) {
  const [opened, setOpened] = useState(false);
  // The dialog focuses its first button when it opens, which only explains things.
  const open = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const frame = requestAnimationFrame(() => open.current?.focus({ preventScroll: true }));
    return () => cancelAnimationFrame(frame);
  }, []);
  const openSetup = () => {
    void host.openUrl(googleProjectSetupUrl(email));
    setOpened(true);
  };
  return (
    <GtkScrolledWindow hscrollbarPolicy="never" style={{ height: '100%' }}>
      <AdwClamp maximumSize={440}>
        <GtkBox orientation="vertical" spacing={18} valign="center" className="alto-dialog-content">
          <GtkBox orientation="vertical" spacing={12}>
            <ProviderAvatar provider="gdrive" size={48} />
            <GtkLabel
              className="title-1"
              label={signedInHere ? 'One More Step' : 'Google Drive Needs One More Step'}
              wrap
              justify="center"
            />
            <GtkBox spacing={6} halign="center">
              <GtkLabel
                wrap
                justify="center"
                label="Google Drive can slow down when lots of people use Alto. This step keeps Alto fast for you."
              />
              <GtkMenuButton
                iconName="HelpAbout"
                className="circular"
                hasFrame={false}
                valign="center"
                tooltipText="Technical Details"
                data-action="google-why"
                popover={
                  <GtkLabel
                    wrap
                    xalign={0}
                    style={{ width: 300, padding: 6 }}
                    label={
                      'Google Drive’s API quota is counted per Google Cloud project, and by default every Alto user ' +
                      'shares Alto’s.\n\n' +
                      'This creates a project in your own Google account. Alto sends its ID with each Drive request ' +
                      '(the X-Goog-User-Project header), so your requests use your own quota.\n\n' +
                      'Alto only keeps the project ID from the downloaded file. The OAuth client in it isn’t used, ' +
                      'and what Alto can access doesn’t change.'
                    }
                  />
                }
              />
            </GtkBox>
          </GtkBox>
          {/* Only to read, so focus goes to the button. */}
          <AdwPreferencesGroup>
            {[
              [
                'Click Open Google below',
                `Use ${email ?? 'the same Google account'}. If you’re asked to accept the Terms of Service, tick the box and click Agree and continue.`,
              ],
              [
                'Tick the bottom box, then click Continue',
                'Ignore any free trial offers. You don’t need a credit card.',
              ],
              ['Click Download JSON', 'That’s it. Alto does the rest.'],
            ].map(([title, subtitle], i) => (
              <AdwActionRow
                key={title}
                title={title}
                subtitle={subtitle}
                prefixWidget={<GtkLabel className="heading" label={`${i + 1}`} />}
                tabIndex={-1}
              />
            ))}
          </AdwPreferencesGroup>
          {opened || checking ? (
            <GtkBox orientation="vertical" spacing={12} halign="center">
              <GtkBox spacing={8} halign="center">
                <GtkSpinner spinning valign="center" />
                <GtkLabel
                  className="dim-label"
                  label={
                    checking ? 'Checking with Google. This can take a minute…' : 'Waiting for the file from Google…'
                  }
                />
              </GtkBox>
              <GtkButton className="pill" label="Open Google Again" disabled={checking} onClicked={openSetup} />
              <GtkButton className="pill" label="Choose File…" disabled={checking} onClicked={onChooseFile} />
            </GtkBox>
          ) : (
            <GtkButton
              ref={open}
              className="pill suggested-action"
              halign="center"
              label="Open Google"
              onClicked={openSetup}
              data-action="google-setup"
            />
          )}
        </GtkBox>
      </AdwClamp>
    </GtkScrolledWindow>
  );
}

/** The project works: the user closes the dialog when they've seen it. */
function DonePage({ hasFolders, onDone }: { hasFolders: boolean; onDone(): void }) {
  return (
    <GtkBox
      orientation="vertical"
      spacing={24}
      valign="center"
      className="alto-dialog-content"
      style={{ height: '100%', boxSizing: 'border-box', justifyContent: 'center' }}
    >
      <GtkImage iconName="ObjectSelect" pixelSize={96} halign="center" className="success" />
      <GtkBox orientation="vertical" spacing={12}>
        <GtkLabel className="title-1" label="You’re All Set" wrap justify="center" />
        <GtkLabel
          label={hasFolders ? 'Your folders can sync again.' : 'You can now add folders to sync.'}
          wrap
          justify="center"
        />
      </GtkBox>
      <GtkButton
        autoFocus
        className="pill suggested-action"
        halign="center"
        label="Done"
        onClicked={onDone}
        data-action="google-done"
      />
    </GtkBox>
  );
}

/**
 * Setting up a Google Drive account: signing in, unless it already is, then
 * making the Google Cloud project that its requests count against.
 */
export function GoogleDriveDialog({
  signIn,
  remote,
  onLoggedIn,
  onClosed,
}: {
  /** Sign in to a new account. */
  signIn: boolean;
  /** The account that needs a project. */
  remote: string | null;
  onLoggedIn(name: string): void;
  onClosed(): void;
}) {
  const alto = useAlto();
  const toast = useToast();
  // The account on show. It stays while its project is checked or was accepted,
  // and until the dialog has animated out.
  const [shown, setShown] = useState<string | null>(null);
  const [finished, setFinished] = useState(false);
  const [closed, setClosed] = useState(false);
  const [signedInHere, setSignedInHere] = useState(false);
  const [position, setPosition] = useState(0);
  // Checks go on when the dialog is closed; opening it again shows them.
  const [checking, setChecking] = useState<string[]>([]);
  const [failure, setFailure] = useState<ActionError | null>(null);
  const isChecking = shown !== null && checking.includes(shown);
  const stay = closed || finished || isChecking;
  if (signIn && !signedInHere) setSignedInHere(true);
  if (!stay && remote !== null && remote !== shown) setShown(remote);
  const email = useAltoState((s) => s.remotes.find((r) => r.name === shown)?.googleEmail);
  const hasFolders = useAltoState((s) => s.folders.some((f) => f.remote === shown));
  const waitingFor = stay || failure ? null : remote;
  const latest = useRef({ waitingFor, shown, closed });
  latest.current = { waitingFor, shown, closed };

  const use = async (text: string | null) => {
    const name = latest.current.waitingFor;
    if (text === null || name === null) return;
    setChecking((names) => [...names, name]);
    const result = await alto.setGoogleProject(name, text).catch((err: unknown) => ({
      ok: false as const,
      error: { code: 'unknown', message: 'Unable to finish the setup', detail: String(err) },
    }));
    setChecking((names) => names.filter((n) => n !== name));
    // It may have been closed since, or be on another account.
    const open = latest.current.shown === name && !latest.current.closed;
    if (!result.ok) setFailure(result.error);
    else if (open && !signedInHere) setFinished(true);
    else {
      toast(`${name} is set up`);
      if (open) setClosed(true);
    }
  };

  // Watch the Downloads folder while an account needs its project.
  useEffect(() => {
    if (waitingFor === null) return;
    let active = true;
    void host.waitForGoogleClientFile().then((text) => {
      if (active) void use(text);
    });
    return () => {
      active = false;
      host.stopWaitingForGoogleClientFile();
    };
  }, [waitingFor]);

  const close = () => {
    setClosed(true);
    // Once it's set up there's nothing to put off.
    if (!finished) onClosed();
  };

  const projectPage = finished ? (
    <DonePage hasFolders={hasFolders} onDone={close} />
  ) : (
    <ProjectPage
      key={shown ?? ''}
      email={email}
      signedInHere={signedInHere}
      checking={isChecking}
      onChooseFile={() => void host.chooseGoogleClientFile().then(use)}
    />
  );
  return (
    <>
      <AdwDialog
        visible={!closed && (signIn || remote !== null || stay)}
        title="Set Up Google Drive"
        contentWidth={460}
        contentHeight={620}
        onClosed={close}
        onHidden={() => {
          setClosed(false);
          setFinished(false);
          setSignedInHere(false);
          setShown(null);
          setPosition(0);
        }}
      >
        <AdwToolbarView
          style={{ height: '100%' }}
          topBars={<AdwHeaderBar titleWidget={<GtkWindowTitle title={shown ?? 'Google Drive'} />} />}
          content={
            signedInHere ? (
              <GtkBox orientation="vertical" style={{ height: '100%' }}>
                {/* Not swiped: signing in is what leads to the project. */}
                <AdwCarousel
                  style={{ flex: '1 1 0', minHeight: 0 }}
                  page={shown ? 1 : 0}
                  interactive={false}
                  onPositionChanged={setPosition}
                >
                  <Page current={!shown}>
                    <LoginFlow only="gdrive" onLoggedIn={onLoggedIn} onFailed={setFailure} />
                  </Page>
                  <Page current={shown !== null}>{projectPage}</Page>
                </AdwCarousel>
                <AdwCarouselIndicatorDots nPages={2} position={position} style={{ padding: '12px 0 18px' }} />
              </GtkBox>
            ) : (
              projectPage
            )
          }
        />
      </AdwDialog>
      <ErrorDialog error={failure} onClose={() => setFailure(null)} />
    </>
  );
}
