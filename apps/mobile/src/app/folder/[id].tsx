import {
  baseName,
  describeIssue,
  folderStatusIcon,
  folderStatusText,
  folderTitle,
  type FolderView,
  lastCheckedText,
  progressBytesText,
  progressFraction,
  type SyncIssue,
  validateExclusionPattern,
} from '@alto/core';
import { useAlto, useFolder, useHomeDir } from '@alto/react';
import {
  Button,
  Icon,
  IconButton,
  LinearProgressIndicator,
  ListItem,
  Switch,
  Text,
  TextButton,
} from '@expo/ui/jetpack-compose';
import { clickable, fillMaxWidth, padding } from '@expo/ui/jetpack-compose/modifiers';
import chevronRight from '@expo/material-symbols/chevron_right.xml';
import deleteIcon from '@expo/material-symbols/delete.xml';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { IssueDialog } from '../../components/IssueDialog';
import { NameDialog } from '../../components/NameDialog';
import { Screen, SectionHeader } from '../../components/Screen';
import { StatusIcon } from '../../components/StatusIcon';

function Row({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <ListItem>
      <ListItem.HeadlineContent>
        <Text>{title}</Text>
      </ListItem.HeadlineContent>
      {subtitle !== undefined && (
        <ListItem.SupportingContent>
          <Text>{subtitle}</Text>
        </ListItem.SupportingContent>
      )}
    </ListItem>
  );
}

function StatusRow({ folder }: { folder: FolderView }) {
  const { phase, progress, message, lastCheckedAt } = folder.runtime;
  const failed = phase === 'offline' || phase === 'error';
  const detail = failed
    ? message
    : phase === 'syncing' && progress
      ? progressBytesText(progress)
      : lastCheckedAt !== null
        ? lastCheckedText(lastCheckedAt)
        : null;
  return (
    <ListItem>
      <ListItem.LeadingContent>
        <StatusIcon status={folderStatusIcon(folder)} />
      </ListItem.LeadingContent>
      <ListItem.HeadlineContent>
        <Text maxLines={1} overflow="ellipsis">
          {folderStatusText(folder)}
        </Text>
      </ListItem.HeadlineContent>
      {detail && (
        <ListItem.SupportingContent>
          <Text>{detail}</Text>
        </ListItem.SupportingContent>
      )}
    </ListItem>
  );
}

function FolderDetails({ folder }: { folder: FolderView }) {
  const alto = useAlto();
  const home = useHomeDir();
  const [exclusions, setExclusions] = useState<string[]>([]);
  const [open, setOpen] = useState<SyncIssue | null>(null);
  const [asking, setAsking] = useState<'exclusion' | 'remove' | null>(null);
  const router = useRouter();
  useEffect(() => {
    alto.getExclusions(folder.id).then(setExclusions, () => setExclusions([]));
  }, [alto, folder.id]);

  const saveExclusions = (patterns: string[]) => {
    setExclusions(patterns);
    void alto.setExclusions(folder.id, patterns);
  };

  const { phase, progress, issues } = folder.runtime;
  const paused = phase === 'paused';
  const { local, remote } = folderTitle(folder, home);
  return (
    <Screen
      title={baseName(folder.localPath)}
      back
      dialog={
        open ? (
          <IssueDialog folder={folder} issue={open} onClose={() => setOpen(null)} />
        ) : asking === 'exclusion' ? (
          <NameDialog
            title="Add exclusion"
            label="Pattern, like *.tmp or build/"
            confirm="Add"
            validate={(text) =>
              exclusions.includes(text) ? 'This pattern is already there.' : validateExclusionPattern(text)
            }
            onConfirm={(text) => saveExclusions([...exclusions, text])}
            onClose={() => setAsking(null)}
          />
        ) : asking === 'remove' ? (
          <ConfirmDialog
            title={`Stop syncing '${baseName(folder.localPath)}'?`}
            text="The files stay on this phone and on the server."
            confirm="Stop syncing"
            onConfirm={() => {
              router.back();
              void alto.removeFolder(folder.id);
            }}
            onClose={() => setAsking(null)}
          />
        ) : null
      }
    >
      <StatusRow folder={folder} />
      {phase === 'syncing' && progress && (
        <LinearProgressIndicator
          progress={progressFraction(progress)}
          modifiers={[fillMaxWidth(), padding(16, 0, 16, 8)]}
        />
      )}
      <ListItem>
        <ListItem.HeadlineContent>
          <Text>Sync this folder</Text>
        </ListItem.HeadlineContent>
        <ListItem.TrailingContent>
          <Switch value={!paused} onCheckedChange={(on) => void alto.setFolderPaused(folder.id, !on)} />
        </ListItem.TrailingContent>
      </ListItem>
      <Button
        enabled={phase === 'idle'}
        onClick={() => void alto.syncNow(folder.id)}
        modifiers={[fillMaxWidth(), padding(16, 8, 16, 8)]}
      >
        <Text>Sync now</Text>
      </Button>
      {issues.length > 0 && <SectionHeader>Needs your attention</SectionHeader>}
      {issues.map((issue) => {
        const { title, subtitle } = describeIssue(issue, folder, home, 'phone');
        return (
          <ListItem key={issue.id} modifiers={[clickable(() => setOpen(issue))]}>
            <ListItem.LeadingContent>
              <StatusIcon status={issue.kind === 'error' ? 'error' : 'warning'} />
            </ListItem.LeadingContent>
            <ListItem.HeadlineContent>
              <Text>{title}</Text>
            </ListItem.HeadlineContent>
            <ListItem.SupportingContent>
              <Text>{subtitle}</Text>
            </ListItem.SupportingContent>
            <ListItem.TrailingContent>
              <Icon source={chevronRight} contentDescription="Open" />
            </ListItem.TrailingContent>
          </ListItem>
        );
      })}
      <SectionHeader>Exclusions</SectionHeader>
      {exclusions.length === 0 && <Row title="Everything in this folder is synced" />}
      {exclusions.map((pattern) => (
        <ListItem key={pattern}>
          <ListItem.HeadlineContent>
            <Text>{pattern}</Text>
          </ListItem.HeadlineContent>
          <ListItem.TrailingContent>
            <IconButton onClick={() => saveExclusions(exclusions.filter((p) => p !== pattern))}>
              <Icon source={deleteIcon} contentDescription={`Remove ${pattern}`} />
            </IconButton>
          </ListItem.TrailingContent>
        </ListItem>
      ))}
      <TextButton onClick={() => setAsking('exclusion')} modifiers={[padding(8, 0, 8, 0)]}>
        <Text>Add exclusion</Text>
      </TextButton>
      <SectionHeader>Details</SectionHeader>
      <Row title="On this phone" subtitle={local} />
      <Row title={`On ${folder.remote}`} subtitle={remote} />
      <TextButton onClick={() => setAsking('remove')} modifiers={[padding(8, 16, 8, 0)]}>
        <Text>Stop syncing this folder</Text>
      </TextButton>
    </Screen>
  );
}

export default function Folder() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const folder = useFolder(id);
  return folder && <FolderDetails folder={folder} />;
}
