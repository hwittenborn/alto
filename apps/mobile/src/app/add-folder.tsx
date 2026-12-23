import { type ActionError, baseName, formatRemotePath, joinPath, parentPath } from '@alto/core';
import { useAlto, useHomeDir } from '@alto/react';
import { Button, Icon, LinearProgressIndicator, ListItem, Text, useMaterialColors } from '@expo/ui/jetpack-compose';
import { clickable, fillMaxWidth, padding } from '@expo/ui/jetpack-compose/modifiers';
import arrowUpward from '@expo/material-symbols/arrow_upward.xml';
import createNewFolder from '@expo/material-symbols/create_new_folder.xml';
import folderIcon from '@expo/material-symbols/folder.xml';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { NameDialog } from '../components/NameDialog';
import { Screen } from '../components/Screen';
import { listLocalFolders } from '../preview-alto';

/** The folders inside `path`, or null while they load. */
function useListing(list: (path: string) => Promise<string[]>, path: string) {
  const [listing, setListing] = useState<{ path: string; names: string[] } | null>(null);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let cancelled = false;
    void list(path).then((names) => {
      if (!cancelled) setListing({ path, names });
    });
    return () => {
      cancelled = true;
    };
  }, [list, path, version]);
  return { names: listing?.path === path ? listing.names : null, reload: () => setVersion((v) => v + 1) };
}

function PlaceRow({ icon, label, onClick }: { icon: typeof folderIcon; label: string; onClick(): void }) {
  return (
    <ListItem modifiers={[clickable(onClick)]}>
      <ListItem.LeadingContent>
        <Icon source={icon} contentDescription="" />
      </ListItem.LeadingContent>
      <ListItem.HeadlineContent>
        <Text>{label}</Text>
      </ListItem.HeadlineContent>
    </ListItem>
  );
}

/** Picks a folder on the phone, then the one on the server to keep it in sync with. */
export default function AddFolder() {
  const { remote } = useLocalSearchParams<{ remote: string }>();
  const alto = useAlto();
  const router = useRouter();
  const home = useHomeDir();
  const colors = useMaterialColors();
  const [step, setStep] = useState<'local' | 'remote'>('local');
  // Both relative to their root: the phone's storage, and the account.
  const [local, setLocal] = useState('');
  const [server, setServer] = useState('');
  const [busy, setBusy] = useState(false);
  const [naming, setNaming] = useState(false);
  const [failure, setFailure] = useState<ActionError | null>(null);

  const onPhone = step === 'local';
  const path = onPhone ? local : server;
  const setPath = onPhone ? setLocal : setServer;
  const list = useCallback(
    (p: string) => (onPhone ? listLocalFolders(p === '' ? home : `${home}/${p}`) : alto.listRemoteFolders(remote, p)),
    [alto, home, onPhone, remote],
  );
  const { names, reload } = useListing(list, path);

  const submit = async () => {
    setBusy(true);
    const result = await alto.addFolder({ remote, localPath: `${home}/${local}`, remotePath: server });
    setBusy(false);
    if (result.ok) router.dismissTo('/');
    else setFailure(result.error);
  };

  const createFolder = async (name: string) => {
    const result = await alto.createRemoteFolder(remote, joinPath(server, name));
    if (!result.ok) return setFailure(result.error);
    reload();
    setServer(result.value.path);
  };

  return (
    <Screen
      title={onPhone ? 'Choose a folder to sync' : `Choose where on ${remote}`}
      back
      dialog={
        failure ? (
          <ConfirmDialog title={failure.message} text={failure.body} onClose={() => setFailure(null)} />
        ) : naming ? (
          <NameDialog
            title="New folder"
            label="Name"
            confirm="Create"
            validate={(name) =>
              name.includes('/')
                ? 'Folder names can’t contain “/”.'
                : names?.includes(name)
                  ? 'A folder with that name already exists.'
                  : null
            }
            onConfirm={(name) => void createFolder(name)}
            onClose={() => setNaming(false)}
          />
        ) : null
      }
    >
      <Text color={colors.onSurfaceVariant} modifiers={[padding(16, 8, 16, 8)]}>
        {onPhone ? `This phone${path && ` › ${path.replaceAll('/', ' › ')}`}` : formatRemotePath(path)}
      </Text>
      <Button
        enabled={!busy && (!onPhone || path !== '')}
        onClick={() => (onPhone ? setStep('remote') : void submit())}
        modifiers={[fillMaxWidth(), padding(16, 0, 16, 8)]}
      >
        <Text>
          {onPhone
            ? path === ''
              ? 'Open a folder to choose it'
              : `Use '${baseName(path)}'`
            : `Sync '${baseName(local)}' with ${path === '' ? 'the whole account' : `'${baseName(path)}'`}`}
        </Text>
      </Button>
      {path !== '' && <PlaceRow icon={arrowUpward} label="Up one folder" onClick={() => setPath(parentPath(path))} />}
      {!onPhone && <PlaceRow icon={createNewFolder} label="New folder" onClick={() => setNaming(true)} />}
      {names === null && <LinearProgressIndicator modifiers={[fillMaxWidth(), padding(16, 8, 16, 8)]} />}
      {names?.map((name) => (
        <PlaceRow key={name} icon={folderIcon} label={name} onClick={() => setPath(joinPath(path, name))} />
      ))}
      {!onPhone && (
        <PlaceRow icon={arrowUpward} label="Choose a different folder on this phone" onClick={() => setStep('local')} />
      )}
    </Screen>
  );
}
