import {
  baseName,
  formatRemotePath,
  joinPath,
  OWN_DRIVE,
  parentPath,
  type SharedDrive,
  validateFolderName,
} from '@alto/core';
import { useAction, useAlto, useHomeDir, useLoaded } from '@alto/react';
import { ListItem } from '@expo/ui';
import { Button, Icon, Text, useMaterialColors } from '@expo/ui/jetpack-compose';
import { fillMaxWidth, padding } from '@expo/ui/jetpack-compose/modifiers';
import arrowUpward from '@expo/material-symbols/arrow_upward.xml';
import createNewFolder from '@expo/material-symbols/create_new_folder.xml';
import folderIcon from '@expo/material-symbols/folder.xml';
import driveIcon from '@expo/material-symbols/hard_drive.xml';
import { useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { ErrorDialog } from '../components/Dialog';
import { filesIntro, Intro } from '../components/Intro';
import { Loading } from '../components/Loading';
import { NameDialog } from '../components/NameDialog';
import { Screen } from '../components/Screen';
import { requestNotifications, useFilesAccess } from '../permissions';

function PlaceRow({ icon, label, onClick }: { icon: typeof folderIcon; label: string; onClick(): void }) {
  return (
    <ListItem leading={<Icon source={icon} contentDescription="" />} onPress={onClick}>
      {label}
    </ListItem>
  );
}

/** Picks a folder on the phone, then the one on the server to keep it in sync with. */
function FolderPicker({ remote }: { remote: string }) {
  const alto = useAlto();
  const router = useRouter();
  const navigation = useNavigation();
  const home = useHomeDir();
  const colors = useMaterialColors();
  const [onPhone, setOnPhone] = useState(true);
  // Both relative to their root: the phone's storage, and the account.
  const [local, setLocal] = useState('');
  const [server, setServer] = useState('');
  // The drive picked on an account that has several. Without `shared`, it's the account's own.
  const [picked, setPicked] = useState<{ shared?: SharedDrive } | null>(null);
  const [naming, setNaming] = useState(false);

  const [path, setPath] = onPhone ? [local, setLocal] : [server, setServer];
  const place = onPhone ? null : remote;
  const drive = picked?.shared;
  const [drives] = useLoaded(useCallback(() => alto.listDrives(remote), [alto, remote]));
  const [names] = useLoaded(useCallback(() => alto.listFolders(place, path, drive), [alto, place, path, drive]));

  const adding = useAction(
    () => alto.addFolder({ remote, localPath: `${home}/${local}`, remotePath: server, drive }),
    () => {
      void requestNotifications();
      if (!navigation.isFocused()) return;
      // To the account's page, whether this came from there or from adding the account.
      router.dismissTo('/');
      router.push({ pathname: '/remote/[name]', params: { name: remote } });
    },
  );
  const creating = useAction(
    (name: string) => alto.createFolder(place, joinPath(path, name), drive),
    (created) => setPath(created.path),
  );
  const failed = creating.failure ? creating : adding;

  if (!onPhone && !picked && drives?.length !== 0) {
    const pick = (shared?: SharedDrive) => {
      setServer('');
      setPicked({ shared });
    };
    return (
      <Screen title={`Choose a drive on ${remote}`} back>
        {drives === null ? (
          <Loading text="Loading drives…" />
        ) : (
          [undefined, ...drives].map((d) => (
            <PlaceRow key={d?.id ?? ''} icon={driveIcon} label={d?.name ?? OWN_DRIVE} onClick={() => pick(d)} />
          ))
        )}
        <PlaceRow icon={arrowUpward} label="Choose a different folder on this phone" onClick={() => setOnPhone(true)} />
      </Screen>
    );
  }

  return (
    <Screen
      title={onPhone ? 'Choose a folder to sync' : `Choose where on ${remote}`}
      back
      dialog={
        naming ? (
          <NameDialog
            title="New folder"
            label="Name"
            confirm="Create"
            validate={(name) => validateFolderName(name, names ?? [])}
            onConfirm={(name) => void creating.run(name)}
            onClose={() => setNaming(false)}
          />
        ) : (
          <ErrorDialog error={failed.failure} onClose={failed.clearFailure} />
        )
      }
    >
      <Text color={colors.onSurfaceVariant} modifiers={[padding(16, 8, 16, 8)]}>
        {onPhone
          ? `This phone${path && ` › ${path.replaceAll('/', ' › ')}`}`
          : `${drive?.name ?? ''}${formatRemotePath(path)}`}
      </Text>
      <Button
        enabled={!adding.busy && (!onPhone || path !== '')}
        onClick={() => (onPhone ? setOnPhone(false) : void adding.run())}
        modifiers={[fillMaxWidth(), padding(16, 0, 16, 8)]}
      >
        <Text>
          {onPhone
            ? path === ''
              ? 'Open a folder to choose it'
              : `Use '${baseName(path)}'`
            : `Sync '${baseName(local)}' with ${path === '' && !picked ? 'the whole account' : `'${baseName(path) || (drive?.name ?? OWN_DRIVE)}'`}`}
        </Text>
      </Button>
      {path !== '' && <PlaceRow icon={arrowUpward} label="Up one folder" onClick={() => setPath(parentPath(path))} />}
      <PlaceRow icon={createNewFolder} label="New folder" onClick={() => setNaming(true)} />
      {names === null && <Loading text="Loading folders…" />}
      {names?.map((name) => (
        <PlaceRow key={name} icon={folderIcon} label={name} onClick={() => setPath(joinPath(path, name))} />
      ))}
      {!onPhone && picked && (
        <PlaceRow icon={driveIcon} label="Choose a different drive" onClick={() => setPicked(null)} />
      )}
      {!onPhone && (
        <PlaceRow icon={arrowUpward} label="Choose a different folder on this phone" onClick={() => setOnPhone(true)} />
      )}
    </Screen>
  );
}

export default function AddFolder() {
  const { remote } = useLocalSearchParams<{ remote: string }>();
  if (useFilesAccess()) return <FolderPicker remote={remote} />;
  return (
    <Screen title="Choose a folder to sync" back fill>
      <Intro {...filesIntro(folderIcon)} />
    </Screen>
  );
}
