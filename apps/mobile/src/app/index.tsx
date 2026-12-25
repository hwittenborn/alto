import { attentionText, countProblems, overallStatus, progressTracker, type RemoteView } from '@alto/core';
import { useAlto, useAltoState, useFolders, useRemotes } from '@alto/react';
import { Icon, useMaterialColors } from '@expo/ui/jetpack-compose';
import cloud from '@expo/material-symbols/cloud.xml';
import cloudSync from '@expo/material-symbols/cloud_sync.xml';
import feedback from '@expo/material-symbols/feedback.xml';
import folderOpen from '@expo/material-symbols/folder_open.xml';
import add from '@expo/material-symbols/add.xml';
import settings from '@expo/material-symbols/settings.xml';
import sync from '@expo/material-symbols/sync.xml';
import systemUpdate from '@expo/material-symbols/system_update_alt.xml';
import { useRouter } from 'expo-router';
import Storage from 'expo-sqlite/kv-store';
import { type ComponentProps, useEffect, useState } from 'react';
import { BetaNotice } from '../components/BetaNotice';
import { filesIntro, folderIntro, Intro } from '../components/Intro';
import { Panel } from '../components/Panel';
import { ProviderAvatar } from '../components/ProviderAvatar';
import { IconAction, Screen } from '../components/Screen';
import { StatusIcon } from '../components/StatusIcon';
import { giveFeedback } from '../feedback';
import { native } from '../native';
import { useBackgroundAccess, useFilesAccess } from '../permissions';
import { installUpdate, progressText, useUpdates } from '../updates';

/** An account, and whether everything in it is synced. */
function CloudCard({ remote }: { remote: RemoteView }) {
  const router = useRouter();
  const folders = useFolders(remote.name);
  const [track] = useState(progressTracker);
  const { kind, message } = overallStatus(folders);
  // A sync says so, and what needs the user is back when it's over.
  const problems = kind === 'syncing' ? 0 : countProblems(folders);
  // Nothing is held off in an account without folders, or with only paused ones.
  const held = useAltoState((s) => s.held);
  const waiting = folders.length > 0 && kind !== 'paused' ? held : null;
  const status = folders.length === 0 ? 'loading' : problems > 0 ? 'warning' : waiting !== null ? 'offline' : kind;
  return (
    <Panel
      roomy
      onClick={() => router.push({ pathname: '/remote/[name]', params: { name: remote.name } })}
      start={<ProviderAvatar provider={remote.provider} size={44} />}
      title={remote.name}
      large
      detail={problems > 0 ? attentionText(problems) : (waiting ?? message)}
      progress={track(folders)}
      alarming={problems > 0}
      end={<StatusIcon status={status === 'loading' ? 'awaiting' : status === 'done' ? 'synced' : status} />}
    />
  );
}

/** A newer version of Alto. Tapping it installs it. */
function UpdateCard() {
  const colors = useMaterialColors();
  const { update, progress, error } = useUpdates();
  if (!update) return null;
  return (
    <Panel
      roomy
      onClick={() => void installUpdate()}
      start={<Icon source={systemUpdate} tint={colors.primary} size={24} />}
      title={
        progress !== null ? `${progressText(progress)} Alto ${update.version}` : `Alto ${update.version} is available`
      }
      detail={error ?? `Tap to update (${Math.round(update.size / 1e6)} MB)`}
      detailLines={3}
      alarming={error !== null}
      progress={progress}
    />
  );
}

const ASKED = 'asked-background';

/** Every account. Until there's something to sync, the next step to get there. */
export default function Home() {
  const alto = useAlto();
  const router = useRouter();
  const remotes = useRemotes();
  const ready = useAltoState((s) => s.ready);
  const error = useAltoState((s) => s.error);
  const syncs = useAltoState((s) => s.folders.length > 0);
  const files = useFilesAccess();
  const background = useBackgroundAccess();
  const [asked, setAsked] = useState(() => Storage.getItemSync(ASKED) !== null);
  // Once allowed, it's worth asking again if that's ever taken back.
  useEffect(() => {
    if (!background) return;
    Storage.removeItemSync(ASKED);
    setAsked(false);
  }, [background]);

  const mainActions = (
    <>
      <IconAction icon={feedback} label="Give feedback" onClick={giveFeedback} />
      <IconAction icon={settings} label="Settings" onClick={() => router.push('/settings')} />
    </>
  );
  const step = (props: ComponentProps<typeof Intro>) => (
    <Screen title="Alto" fill actions={mainActions} dialog={<BetaNotice />}>
      <Intro {...props} />
    </Screen>
  );

  if (error === null) {
    if (!files) return step(filesIntro(folderOpen));
    // Not a step yet: which one is next isn't known.
    if (!ready) return <Screen title="Alto" actions={mainActions} dialog={<BetaNotice />} children={null} />;
    const [first] = remotes;
    if (!first) {
      return step({
        icon: cloud,
        title: 'Add your first account',
        text: 'Sign in to the cloud storage your files are in. Alto talks to it directly, from this phone.',
        action: { label: 'Add account', onClick: () => router.push('/account') },
      });
    }
    if (!syncs && remotes.length === 1) {
      const { name } = first;
      return step(
        folderIntro(name, () => router.push({ pathname: '/add-folder', params: { remote: name } }), {
          label: `Open ${name}`,
          onClick: () => router.push({ pathname: '/remote/[name]', params: { name } }),
        }),
      );
    }
    if (syncs && !background && !asked) {
      const done = () => {
        Storage.setItemSync(ASKED, 'yes');
        setAsked(true);
      };
      return step({
        icon: cloudSync,
        title: 'Keep syncing in the background',
        text: 'Let Alto run while you’re not using it, so your files are up to date when you need them. It only wakes your phone when there may be something to sync.',
        action: {
          label: 'Allow',
          onClick: () => {
            done();
            native.requestUnrestricted();
          },
        },
        other: { label: 'Not now', onClick: done },
      });
    }
  }

  return (
    <Screen
      title="Alto"
      dialog={<BetaNotice />}
      actions={
        <>
          <IconAction icon={sync} label="Sync now" onClick={() => void alto.syncNow()} />
          <IconAction icon={add} label="Add account" onClick={() => router.push('/account')} />
          {mainActions}
        </>
      }
    >
      {error !== null && (
        <Panel start={<StatusIcon status="error" />} title="Alto couldn’t start" detail={error} detailLines={6} />
      )}
      <UpdateCard />
      {remotes.map((remote) => (
        <CloudCard key={remote.name} remote={remote} />
      ))}
    </Screen>
  );
}
