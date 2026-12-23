import {
  baseName,
  folderStatusIcon,
  folderStatusText,
  formatBytes,
  type FolderView,
  progressFraction,
} from '@alto/core';
import { useAlto, useAltoState, useFolders, useRemotes } from '@alto/react';
import {
  Column,
  Icon,
  IconButton,
  LinearProgressIndicator,
  ListItem,
  Text,
  useMaterialColors,
} from '@expo/ui/jetpack-compose';
import { clickable, fillMaxWidth, padding } from '@expo/ui/jetpack-compose/modifiers';
import add from '@expo/material-symbols/add.xml';
import settings from '@expo/material-symbols/settings.xml';
import sync from '@expo/material-symbols/sync.xml';
import { useRouter } from 'expo-router';
import { Screen, SectionHeader } from '../components/Screen';
import { StatusIcon } from '../components/StatusIcon';

function FolderRow({ folder }: { folder: FolderView }) {
  const router = useRouter();
  const { phase, progress } = folder.runtime;
  return (
    <Column modifiers={[clickable(() => router.push({ pathname: '/folder/[id]', params: { id: folder.id } }))]}>
      <ListItem>
        <ListItem.LeadingContent>
          <StatusIcon status={folderStatusIcon(folder)} />
        </ListItem.LeadingContent>
        <ListItem.HeadlineContent>
          <Text>{baseName(folder.localPath)}</Text>
        </ListItem.HeadlineContent>
        <ListItem.SupportingContent>
          <Text maxLines={1} overflow="ellipsis">
            {folderStatusText(folder)}
          </Text>
        </ListItem.SupportingContent>
      </ListItem>
      {phase === 'syncing' && progress && (
        <LinearProgressIndicator
          progress={progressFraction(progress)}
          modifiers={[fillMaxWidth(), padding(16, 0, 16, 8)]}
        />
      )}
    </Column>
  );
}

function AddRow({ label, onClick }: { label: string; onClick(): void }) {
  const colors = useMaterialColors();
  return (
    <ListItem modifiers={[clickable(onClick)]}>
      <ListItem.LeadingContent>
        <Icon source={add} tint={colors.primary} contentDescription="" />
      </ListItem.LeadingContent>
      <ListItem.HeadlineContent>
        <Text color={colors.primary}>{label}</Text>
      </ListItem.HeadlineContent>
    </ListItem>
  );
}

function PreviewNote() {
  const colors = useMaterialColors();
  return (
    <Text color={colors.onSurfaceVariant} style={{ typography: 'bodySmall' }} modifiers={[padding(16, 24, 16, 0)]}>
      Preview with sample data. Nothing is synced.
    </Text>
  );
}

export default function Home() {
  const alto = useAlto();
  const router = useRouter();
  const remotes = useRemotes();
  const folders = useFolders();
  const overall = useAltoState((s) => s.overall);
  return (
    <Screen
      title="Alto"
      actions={
        <>
          <IconButton onClick={() => void alto.syncNow()}>
            <Icon source={sync} contentDescription="Sync now" />
          </IconButton>
          <IconButton onClick={() => router.push('/settings')}>
            <Icon source={settings} contentDescription="Settings" />
          </IconButton>
        </>
      }
    >
      <Text style={{ typography: 'bodyLarge' }} modifiers={[padding(16, 8, 16, 0)]}>
        {remotes.length === 0 ? 'Add an account to start syncing.' : overall.message}
      </Text>
      {remotes.flatMap((remote) => {
        const { used, total } = remote.usage ?? {};
        const usage =
          used !== undefined && total !== undefined ? `${formatBytes(used)} of ${formatBytes(total)}` : null;
        return [
          <SectionHeader key={remote.name}>{[remote.name, usage].filter(Boolean).join(' · ')}</SectionHeader>,
          ...folders.filter((f) => f.remote === remote.name).map((f) => <FolderRow key={f.id} folder={f} />),
          <AddRow
            key={`${remote.name}/add`}
            label="Add folder"
            onClick={() => router.push({ pathname: '/add-folder', params: { remote: remote.name } })}
          />,
        ];
      })}
      <SectionHeader>Accounts</SectionHeader>
      <AddRow label="Add account" onClick={() => router.push('/account')} />
      <PreviewNote />
    </Screen>
  );
}
