import {
  activeProgress,
  baseName,
  describeIssue,
  folderStatusIcon,
  folderStatusText,
  progressFraction,
  type RemoteView,
  usageText,
} from '@alto/core';
import { useAlto, useAltoState, useFolders, useHomeDir, useRemote } from '@alto/react';
import { Column, Row, Text, TextButton, useMaterialColors } from '@expo/ui/jetpack-compose';
import { fillMaxWidth, padding, weight } from '@expo/ui/jetpack-compose/modifiers';
import add from '@expo/material-symbols/add.xml';
import sync from '@expo/material-symbols/sync.xml';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { type ReactNode, useState } from 'react';
import { Dialog } from '../../components/Dialog';
import { folderIntro, Intro } from '../../components/Intro';
import { IssueDialog } from '../../components/IssueDialog';
import { Panel } from '../../components/Panel';
import { IconAction, Screen, SectionHeader } from '../../components/Screen';
import { StatusIcon } from '../../components/StatusIcon';
import { StorageRing } from '../../components/StorageRing';

/** Whose account it is, and how full. */
function Provider({ remote }: { remote: RemoteView }) {
  const colors = useMaterialColors();
  const usage = usageText(remote);
  return (
    <Row
      verticalAlignment="center"
      horizontalArrangement={{ spacedBy: 16 }}
      modifiers={[fillMaxWidth(), padding(20, 0, 16, 16)]}
    >
      <StorageRing remote={remote} />
      <Column modifiers={[weight(1)]}>
        <Text color={colors.onSurface} style={{ typography: 'bodyLarge' }} maxLines={1} overflow="ellipsis">
          {remote.account ?? remote.name}
        </Text>
        {usage && (
          <Text color={colors.onSurfaceVariant} style={{ typography: 'bodySmall' }}>
            {usage}
          </Text>
        )}
      </Column>
    </Row>
  );
}

/** An account: its storage, then what needs the user, then its folders. */
export default function RemotePage() {
  const { name } = useLocalSearchParams<{ name: string }>();
  const alto = useAlto();
  const router = useRouter();
  const homeDir = useHomeDir();
  const remote = useRemote(name);
  const folders = useFolders(name);
  const held = useAltoState((s) => s.held);
  const [dialog, setDialog] = useState<ReactNode>(null);
  const close = () => setDialog(null);
  if (!remote) return null;

  const addFolder = () => router.push({ pathname: '/add-folder', params: { remote: remote.name } });
  const askToRemove = () =>
    setDialog(
      <Dialog
        title={`Remove '${remote.name}'?`}
        text="Its folders will stop syncing. No files are deleted, on this phone or on the server."
        actions={[
          {
            label: 'Remove',
            run: () => {
              router.dismissTo('/');
              void alto.deleteRemote(remote.name);
            },
          },
        ]}
        onClose={close}
      />,
    );
  if (folders.length === 0) {
    return (
      <Screen title={remote.name} back fill dialog={dialog}>
        <Provider remote={remote} />
        <Intro {...folderIntro(remote.name, addFolder, { label: 'Remove account', onClick: askToRemove })} />
      </Screen>
    );
  }

  const issues = folders.flatMap((folder) => folder.runtime.issues.map((issue) => ({ folder, issue })));
  return (
    <Screen
      title={remote.name}
      back
      actions={
        <>
          <IconAction icon={sync} label="Sync now" onClick={() => void alto.syncRemote(remote.name)} />
          <IconAction icon={add} label="Add folder" onClick={addFolder} />
        </>
      }
      dialog={dialog}
    >
      <Provider remote={remote} />

      {remote.needsGoogleProject && (
        <Panel
          onClick={() => router.push({ pathname: '/google-setup', params: { remote: remote.name } })}
          start={<StatusIcon status="warning" />}
          title="Needs a one-time setup"
          detail="Its folders don’t sync until it’s done. Tap to start."
          detailLines={3}
        />
      )}
      {issues.map(({ folder, issue }, index) => {
        const { title, subtitle } = describeIssue(issue, folder, homeDir, 'phone');
        return (
          <Panel
            key={`${folder.id}/${issue.id}`}
            row={{ index, count: issues.length }}
            onClick={() => setDialog(<IssueDialog folder={folder} issue={issue} onClose={close} />)}
            start={<StatusIcon status={issue.kind === 'error' ? 'error' : 'warning'} />}
            label={baseName(folder.localPath)}
            title={title}
            detail={subtitle}
            detailLines={3}
          />
        );
      })}

      <SectionHeader>Folders</SectionHeader>
      {folders.map((folder, index) => {
        const progress = activeProgress(folder);
        return (
          <Panel
            key={folder.id}
            row={{ index, count: folders.length }}
            onClick={() => router.push({ pathname: '/folder/[id]', params: { id: folder.id } })}
            start={<StatusIcon status={folderStatusIcon(folder, held)} />}
            title={baseName(folder.localPath)}
            detail={folderStatusText(folder, held)}
            progress={progress && progressFraction(progress)}
          />
        );
      })}
      <TextButton onClick={askToRemove} modifiers={[padding(8, 16, 8, 0)]}>
        <Text>Remove account</Text>
      </TextButton>
    </Screen>
  );
}
