import {
  activeProgress,
  baseName,
  describeIssue,
  folderStatusIcon,
  folderStatusText,
  folderTitle,
  isBusy,
  type FolderView,
  lastCheckedText,
  progressBytesText,
  progressCountText,
  progressFraction,
  validateExclusionPattern,
} from '@alto/core';
import { useAlto, useExclusions, useFolder, useHomeDir } from '@alto/react';
import { ListItem } from '@expo/ui';
import { Button, Icon, Switch, Text, TextButton } from '@expo/ui/jetpack-compose';
import { fillMaxWidth, padding } from '@expo/ui/jetpack-compose/modifiers';
import chevronRight from '@expo/material-symbols/chevron_right.xml';
import deleteIcon from '@expo/material-symbols/delete.xml';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { type ReactNode, useState } from 'react';
import { Alert } from 'react-native';
import { Dialog } from '../../components/Dialog';
import { IssueDialog } from '../../components/IssueDialog';
import { NameDialog } from '../../components/NameDialog';
import { Panel } from '../../components/Panel';
import { IconAction, Screen, SectionHeader } from '../../components/Screen';
import { StatusIcon } from '../../components/StatusIcon';

function StatusRow({ folder }: { folder: FolderView }) {
  const { phase, message, lastCheckedAt } = folder.runtime;
  const progress = activeProgress(folder);
  const failed = phase === 'offline' || phase === 'error';
  return (
    <Panel
      start={<StatusIcon status={folderStatusIcon(folder)} />}
      // How much is done stays readable, unlike the names of the files flying by.
      title={progress ? (progressBytesText(progress) ?? progressCountText(progress)) : folderStatusText(folder)}
      detail={failed ? message : lastCheckedAt !== null ? lastCheckedText(lastCheckedAt) : 'Not checked yet'}
      progress={progress && progressFraction(progress)}
      detailLines={3}
    />
  );
}

function Exclusions(props: { folder: FolderView; setDialog(dialog: ReactNode): void; deviceOnly?: boolean }) {
  const { folder, setDialog, deviceOnly = false } = props;
  const { patterns, change } = useExclusions(folder.id, deviceOnly);
  const exclude = (old: string | null, pattern: string | null) =>
    void change(old, pattern).catch((err: Error) => Alert.alert('Unable to save the exclusions', err.message));

  return (
    <>
      <SectionHeader>{deviceOnly ? 'Exclusions on this phone' : 'Exclusions'}</SectionHeader>
      <ListItem>
        {deviceOnly
          ? 'Only this phone skips these. They stay in the cloud and on your other devices, even if you delete them here.'
          : 'Shared with every device syncing this folder. Subfolders can have their own .altoignore file.'}
      </ListItem>
      {patterns?.map((pattern) => (
        <ListItem
          key={pattern}
          trailing={<IconAction icon={deleteIcon} label={`Remove ${pattern}`} onClick={() => exclude(pattern, null)} />}
        >
          {pattern}
        </ListItem>
      ))}
      {patterns && (
        <TextButton
          onClick={() =>
            setDialog(
              <NameDialog
                title="Add exclusion"
                label="Pattern, like *.tmp or build/"
                confirm="Add"
                validate={(text) =>
                  patterns.includes(text) ? 'This pattern is already there.' : validateExclusionPattern(text)
                }
                onConfirm={(text) => exclude(null, text)}
                onClose={() => setDialog(null)}
              />,
            )
          }
          modifiers={[padding(8, 0, 8, 0)]}
        >
          <Text>Add exclusion</Text>
        </TextButton>
      )}
    </>
  );
}

function FolderDetails({ folder }: { folder: FolderView }) {
  const alto = useAlto();
  const home = useHomeDir();
  const [dialog, setDialog] = useState<ReactNode>(null);
  const close = () => setDialog(null);
  const router = useRouter();

  const { phase, issues } = folder.runtime;
  const paused = phase === 'paused';
  const { local, remote } = folderTitle(folder, home);
  return (
    <Screen title={baseName(folder.localPath)} back dialog={dialog}>
      <StatusRow folder={folder} />
      <ListItem
        trailing={<Switch value={!paused} onCheckedChange={(on) => void alto.setFolderPaused(folder.id, !on)} />}
      >
        Sync this folder
      </ListItem>
      <Button
        enabled={!paused && !isBusy(folder)}
        onClick={() => void alto.syncNow(folder.id)}
        modifiers={[fillMaxWidth(), padding(16, 8, 16, 8)]}
      >
        <Text>Sync now</Text>
      </Button>
      {issues.length > 0 && <SectionHeader>Needs your attention</SectionHeader>}
      {issues.map((issue) => {
        const { title, subtitle } = describeIssue(issue, folder, home, 'phone');
        return (
          <ListItem
            key={issue.id}
            leading={<StatusIcon status={issue.kind === 'error' ? 'error' : 'warning'} />}
            supportingText={subtitle}
            trailing={<Icon source={chevronRight} contentDescription="Open" />}
            onPress={() => setDialog(<IssueDialog folder={folder} issue={issue} onClose={close} />)}
          >
            {title}
          </ListItem>
        );
      })}
      <Exclusions folder={folder} setDialog={setDialog} />
      <Exclusions folder={folder} setDialog={setDialog} deviceOnly />
      <SectionHeader>Details</SectionHeader>
      <ListItem supportingText={local}>On this phone</ListItem>
      <ListItem supportingText={remote}>{`On ${folder.remote}`}</ListItem>
      <TextButton
        onClick={() =>
          setDialog(
            <Dialog
              title={`Stop syncing '${baseName(folder.localPath)}'?`}
              text="The files stay on this phone and on the server."
              actions={[
                {
                  label: 'Stop syncing',
                  run: () => {
                    router.back();
                    void alto.removeFolder(folder.id);
                  },
                },
              ]}
              onClose={close}
            />,
          )
        }
        modifiers={[padding(8, 16, 8, 0)]}
      >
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
