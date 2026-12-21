import { type ActionError, GOOGLE_PROJECT_SETUP_URL } from '@alto/core';
import { useAlto, useAltoState } from '@alto/react';
import {
  AdwDialog,
  AdwHeaderBar,
  AdwStatusPage,
  AdwToolbarView,
  GtkBox,
  GtkButton,
  GtkLabel,
  GtkSpinner,
  GtkWindowTitle,
} from '@gtk-js/adwaita';
import { useEffect, useRef, useState } from 'react';
import { ProviderAvatar } from '../providers';
import { host, useRetained, useToast } from '../ui';
import { ErrorDialog } from './ErrorDialog';

/**
 * The one-time setup a Google Drive account needs before it syncs: making a
 * Google Cloud project of the user's own, which its requests count against.
 * Google's setup downloads a file with the project in it, which Alto picks up
 * from the Downloads folder (or the user chooses by hand).
 */
export function GoogleProjectDialog({ remote, onClosed }: { remote: string | null; onClosed(): void }) {
  const alto = useAlto();
  const toast = useToast();
  const shown = useRetained(remote);
  const account = useAltoState((s) => s.remotes.find((r) => r.name === shown)?.account ?? null);
  const [checking, setChecking] = useState(false);
  const [failure, setFailure] = useState<ActionError | null>(null);
  const current = useRef(remote);
  current.current = remote;

  const use = async (text: string | null) => {
    const name = current.current;
    if (text === null || name === null) return;
    setChecking(true);
    const result = await alto.setGoogleProject(name, text);
    setChecking(false);
    if (result.ok) toast(`${name} is set up`);
    else setFailure(result.error);
  };

  // Watch the Downloads folder while the dialog is open, and again after a
  // file that didn't work out.
  useEffect(() => {
    if (remote === null || checking || failure) return;
    let active = true;
    void host.waitForGoogleClientFile().then((text) => {
      if (active) void use(text);
    });
    return () => {
      active = false;
      host.stopWaitingForGoogleClientFile();
    };
  }, [remote, checking, failure]);

  const signInAs = account ? ` as ${account}` : '';
  return (
    <>
      <AdwDialog visible={remote !== null} title="Set Up Google Drive" contentWidth={460} onClosed={onClosed}>
        <AdwToolbarView
          topBars={<AdwHeaderBar titleWidget={<GtkWindowTitle title={shown ?? 'Google Drive'} />} />}
          content={
            <AdwStatusPage
              title="One-Time Setup"
              description={
                'Google limits how much each app can use Google Drive. So that your syncing isn’t slowed down ' +
                'by everyone else using Alto, it counts against a free Google Cloud project of your own.'
              }
            >
              <GtkBox orientation="vertical" spacing={18} halign="center">
                <ProviderAvatar provider="gdrive" size={64} />
                <GtkLabel
                  wrap
                  xalign={0}
                  label={
                    `1. Click Open Google Setup, and sign in${signInAs} if Google asks.\n` +
                    '2. Agree to the terms and click Continue.\n' +
                    '3. Click Download JSON. Alto picks up the file and finishes the rest.'
                  }
                />
                <GtkButton
                  className="pill suggested-action"
                  halign="center"
                  label="Open Google Setup"
                  disabled={checking}
                  onClicked={() => void host.openUrl(GOOGLE_PROJECT_SETUP_URL)}
                  data-action="google-setup"
                />
                <GtkBox spacing={8} halign="center">
                  <GtkSpinner spinning valign="center" />
                  <GtkLabel
                    className="dim-label"
                    label={checking ? 'Checking with Google…' : 'Waiting for the file from Google…'}
                  />
                </GtkBox>
                <GtkButton
                  className="flat"
                  halign="center"
                  label="Choose File…"
                  disabled={checking}
                  onClicked={() => void host.chooseGoogleClientFile().then(use)}
                />
              </GtkBox>
            </AdwStatusPage>
          }
        />
      </AdwDialog>
      <ErrorDialog error={failure} onClose={() => setFailure(null)} />
    </>
  );
}
