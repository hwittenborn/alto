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
import { host, useRetained, useToast } from '../ui';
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
  /** The Google account to make the project with, when it's known. */
  email: string | null;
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
            <AdwActionRow
              title="Click Open Google below"
              subtitle={`Use ${email ?? 'the same Google account'}. If you’re asked to accept the Terms of Service, tick the box and click Agree and continue.`}
              prefixWidget={<GtkLabel className="heading" label="1" />}
              tabIndex={-1}
            />
            <AdwActionRow
              title="Tick the bottom box, then click Continue"
              subtitle="Ignore any free trial offers. You don’t need a credit card."
              prefixWidget={<GtkLabel className="heading" label="2" />}
              tabIndex={-1}
            />
            <AdwActionRow
              title="Click Download JSON"
              subtitle="That’s it. Alto does the rest."
              prefixWidget={<GtkLabel className="heading" label="3" />}
              tabIndex={-1}
            />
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
  // It takes the place of what had the focus.
  const done = useRef<HTMLButtonElement>(null);
  useEffect(() => done.current?.focus(), []);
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
        ref={done}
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
 * Setting up a Google Drive account: signing in to it, then making a Google
 * Cloud project of the user's own, which its requests count against. Google's
 * setup downloads a file with the project in it, which Alto picks up from the
 * Downloads folder (or the user chooses by hand). An account that's already
 * signed in only needs the project.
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
  // The account whose project is being checked, or was accepted: it no longer
  // needs one then, but the dialog stays on it until the user closes it.
  const [held, setHeld] = useState<string | null>(null);
  const [finished, setFinished] = useState(false);
  // Closed by the user, until the dialog has animated out.
  const [closed, setClosed] = useState(false);
  const closedRef = useRef(closed);
  const target = held ?? remote;
  const shown = useRetained(target);
  const email = useAltoState((s) => s.remotes.find((r) => r.name === shown)?.googleEmail ?? null);
  const hasFolders = useAltoState((s) => s.folders.some((f) => f.remote === shown));
  // Kept until the dialog has animated out: whether it started with signing
  // in, and whether it got to the project.
  const [signedInHere, setSignedInHere] = useState(signIn);
  const [atProject, setAtProject] = useState(remote !== null);
  if (signIn && !signedInHere) setSignedInHere(true);
  if (remote !== null && !atProject) setAtProject(true);
  // A fresh flow each time the dialog opens.
  const [flow, setFlow] = useState(0);
  const [position, setPosition] = useState(0);
  // Accounts whose project is being checked. That goes on when the dialog is
  // closed, and opening it again shows it.
  const [checking, setChecking] = useState<string[]>([]);
  const checkingRef = useRef(checking);
  checkingRef.current = checking;
  const [failure, setFailure] = useState<ActionError | null>(null);
  const current = useRef(remote);
  current.current = remote;
  const heldRef = useRef(held);
  heldRef.current = held;

  const use = async (text: string | null) => {
    const name = current.current;
    if (text === null || name === null || checkingRef.current.includes(name)) return;
    setHeld(name);
    setChecking((names) => [...names, name]);
    const result = await alto.setGoogleProject(name, text).catch((err: unknown) => ({
      ok: false as const,
      error: {
        code: 'unknown',
        message: 'Unable to finish the setup',
        detail: err instanceof Error ? err.message : String(err),
      },
    }));
    setChecking((names) => names.filter((n) => n !== name));
    // It may have been closed since, or be on another account.
    const open = heldRef.current === name && !closedRef.current;
    if (result.ok && open) {
      // Someone who has just signed in goes on to their account.
      if (signedInHere) {
        toast(`${name} is set up`);
        setClosed(true);
      } else {
        setFinished(true);
      }
      return;
    }
    setHeld((h) => (h === name ? null : h));
    if (result.ok) toast(`${name} is set up`);
    else setFailure(result.error);
  };

  // Opened again during its check: stay on it, as when it's started here.
  useEffect(() => {
    if (remote !== null && held === null && checking.includes(remote)) setHeld(remote);
  }, [remote, held, checking]);

  // Watch the Downloads folder while an account needs its project, and again
  // after a file that didn't work out.
  useEffect(() => {
    if (remote === null || held !== null || checking.includes(remote) || failure) return;
    let active = true;
    void host.waitForGoogleClientFile().then((text) => {
      if (active) void use(text);
    });
    return () => {
      active = false;
      host.stopWaitingForGoogleClientFile();
    };
  }, [remote, held, checking, failure]);

  const close = () => {
    closedRef.current = true;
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
      checking={shown !== null && checking.includes(shown)}
      onChooseFile={() => void host.chooseGoogleClientFile().then(use)}
    />
  );
  return (
    <>
      <AdwDialog
        visible={!closed && (signIn || target !== null)}
        title="Set Up Google Drive"
        contentWidth={460}
        contentHeight={620}
        onClosed={close}
        onHidden={() => {
          closedRef.current = false;
          setClosed(false);
          setHeld(null);
          setFinished(false);
          setSignedInHere(false);
          setAtProject(false);
          setPosition(0);
          setFlow((n) => n + 1);
        }}
      >
        <AdwToolbarView
          style={{ height: '100%' }}
          topBars={
            <AdwHeaderBar titleWidget={<GtkWindowTitle title={(atProject ? shown : null) ?? 'Google Drive'} />} />
          }
          content={
            signedInHere ? (
              <GtkBox key={flow} orientation="vertical" style={{ height: '100%' }}>
                {/* Not swiped: signing in is what leads to the project. */}
                <AdwCarousel
                  style={{ flex: '1 1 0', minHeight: 0 }}
                  page={atProject ? 1 : 0}
                  interactive={false}
                  onPositionChanged={setPosition}
                >
                  <Page current={!atProject}>
                    <LoginFlow only="gdrive" onLoggedIn={onLoggedIn} onFailed={setFailure} />
                  </Page>
                  <Page current={atProject}>{projectPage}</Page>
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
