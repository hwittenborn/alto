import { baseName, joinPath, normalizeRemotePath, parentPath, validateFolderName } from '@alto/core';
import { useAction, useAlto, useLoaded } from '@alto/react';
import {
  AdwActionRow,
  AdwAlertDialog,
  AdwDialog,
  AdwEntryRow,
  AdwHeaderBar,
  AdwPreferencesGroup,
  AdwToolbarView,
  GtkBox,
  GtkButton,
  GtkImage,
  GtkLabel,
  GtkSpinner,
  GtkStack,
  GtkStackPage,
  GtkWindowTitle,
} from '@gtk-js/adwaita';
import { useCallback, useState } from 'react';
import { host, useRetained, useToast } from '../ui';
import { ErrorDialog } from './ErrorDialog';

/** Split "/Documents/Wo" into the folder being browsed ("Documents") and the partial name ("Wo"). */
function splitRemoteInput(text: string): { dir: string; partial: string } {
  const trimmed = text.replace(/^\/+/, '');
  if (trimmed === '' || trimmed.endsWith('/')) return { dir: normalizeRemotePath(trimmed), partial: '' };
  return { dir: parentPath(trimmed), partial: baseName(trimmed) };
}

export function AddFolderDialog({
  remote,
  visible,
  onClosed,
  onAdded,
}: {
  remote: string;
  visible: boolean;
  onClosed(): void;
  onAdded(id: string): void;
}) {
  const alto = useAlto();
  const toast = useToast();
  const [localPath, setLocalPath] = useState('');
  const [remoteText, setRemoteText] = useState('/');
  // From opening until it has animated out.
  const [shown, setShown] = useState(visible);
  if (visible && !shown) setShown(true);
  // The name for a new remote folder, while asking for one.
  const [newFolder, setNewFolder] = useState<string | null>(null);

  const { dir, partial } = splitRemoteInput(remoteText);
  // The subfolders of the folder being typed, to suggest as completions.
  const [names] = useLoaded(
    useCallback(async () => (shown ? alto.listFolders(remote, dir) : null), [alto, remote, shown, dir]),
  );
  const suggestions = (names ?? [])
    .filter((n) => n.toLowerCase().startsWith(partial.toLowerCase()) && n !== partial)
    .slice(0, 8);

  // A remote folder that doesn't exist yet is created.
  const adding = useAction(
    () => alto.addFolder({ remote, localPath, remotePath: remoteText }),
    ({ id }) => {
      toast(`Syncing '${baseName(localPath.trim())}'`);
      onAdded(id);
    },
  );
  const { busy } = adding;
  const submit = async () => localPath.trim() !== '' && adding.run();

  // Once the dialog has animated out, so it doesn't change size while closing.
  const reset = () => {
    setShown(false);
    setLocalPath('');
    setRemoteText('/');
  };

  // New folders go in the one being browsed, like GTK's file chooser's.
  const newFolderName = newFolder?.trim() ?? '';
  const newFolderError = validateFolderName(newFolderName, names ?? []);
  const newFolderDir = useRetained(newFolder === null ? null : dir) ?? '';
  const creating = useAction(
    () => alto.createFolder(remote, joinPath(dir, newFolderName)),
    ({ path }) => {
      setNewFolder(null);
      setRemoteText(`/${path}/`);
    },
  );
  const createFolder = () => {
    if (newFolderName !== '' && !newFolderError) void creating.run();
  };
  const canSubmit = localPath.trim() !== '' && remoteText.trim() !== '' && !busy;

  return (
    <>
      {/* The remote folder suggestions load after it opens: let it grow with them. */}
      <AdwDialog
        visible={visible}
        title="Add Folder"
        contentWidth={460}
        followsContentSize
        onClosed={onClosed}
        onHidden={reset}
      >
        <AdwToolbarView
          topBars={
            <AdwHeaderBar
              showStartTitleButtons={false}
              showEndTitleButtons={false}
              titleWidget={<GtkWindowTitle title="Add Folder" subtitle={remote} />}
              start={<GtkButton label="Cancel" onClicked={onClosed} />}
              end={
                <GtkButton
                  className="suggested-action text-button"
                  disabled={!canSubmit}
                  onClicked={() => void submit()}
                  data-action="add-folder"
                >
                  {/* A homogeneous stack keeps the button's width while busy. */}
                  <GtkStack visibleChildName={busy ? 'busy' : 'label'}>
                    <GtkStackPage name="label">
                      <GtkLabel label="Add" />
                    </GtkStackPage>
                    <GtkStackPage name="busy">
                      <GtkSpinner spinning halign="center" valign="center" />
                    </GtkStackPage>
                  </GtkStack>
                </GtkButton>
              }
            />
          }
          content={
            <GtkBox orientation="vertical" spacing={24} className="alto-dialog-content">
              <AdwPreferencesGroup title="Local folder" description="The folder on this computer to keep in sync.">
                <AdwEntryRow
                  title="Folder"
                  text={localPath}
                  data-field="local"
                  onChanged={setLocalPath}
                  onEntryActivated={() => void submit()}
                  suffixWidget={
                    <GtkButton
                      iconName="FolderOpen"
                      className="flat"
                      valign="center"
                      tooltipText="Choose a Folder"
                      onClicked={() => {
                        void host.selectFolder(localPath || undefined).then((path) => {
                          if (!path) return;
                          setLocalPath(path);
                          if (normalizeRemotePath(remoteText) === '') setRemoteText(`/${baseName(path)}`);
                        });
                      }}
                    />
                  }
                />
              </AdwPreferencesGroup>
              <AdwPreferencesGroup
                title="Remote folder"
                description={`The folder on ${remote} to keep it in sync with.`}
                headerSuffix={
                  <GtkBox spacing={6}>
                    {names === null && <GtkSpinner spinning valign="center" />}
                    <GtkButton
                      iconName="FolderNew"
                      className="flat"
                      valign="center"
                      tooltipText="New Folder"
                      data-action="new-folder"
                      disabled={creating.busy}
                      onClicked={() => setNewFolder('')}
                    />
                  </GtkBox>
                }
              >
                <AdwEntryRow
                  title="Folder"
                  text={remoteText}
                  data-field="remote"
                  onChanged={(t) => setRemoteText(t.startsWith('/') ? t : `/${t}`)}
                  onEntryActivated={() => void submit()}
                />
                {suggestions.map((name) => (
                  <AdwActionRow
                    key={name}
                    title={name}
                    activatable
                    data-suggestion={name}
                    onActivated={() => setRemoteText(`/${joinPath(dir, name)}/`)}
                    prefixWidget={<GtkImage iconName="Folder" />}
                    suffixWidget={<GtkImage iconName="GoNext" />}
                  />
                ))}
              </AdwPreferencesGroup>
            </GtkBox>
          }
        />
      </AdwDialog>
      <AdwAlertDialog
        visible={newFolder !== null}
        heading="New Folder"
        body={`In '/${newFolderDir}' on ${remote}.`}
        extraChild={
          <GtkBox orientation="vertical" spacing={6}>
            <AdwPreferencesGroup>
              <AdwEntryRow
                title="Folder Name"
                text={newFolder ?? ''}
                className={newFolderError ? 'error' : undefined}
                data-field="new-folder-name"
                onChanged={setNewFolder}
                onEntryActivated={createFolder}
                suffixWidget={creating.busy && <GtkSpinner spinning valign="center" />}
              />
            </AdwPreferencesGroup>
            {newFolderError && <GtkLabel className="caption error" wrap xalign={0} label={newFolderError} />}
          </GtkBox>
        }
        responses={[
          { id: 'cancel', label: 'Cancel' },
          {
            id: 'create',
            label: 'Create',
            appearance: 'suggested',
            enabled: newFolderName !== '' && newFolderError === null && !creating.busy,
          },
        ]}
        defaultResponse="create"
        closeResponse="cancel"
        onResponse={(id) => {
          if (id === 'create') createFolder();
          else setNewFolder(null);
        }}
      />
      <ErrorDialog error={adding.failure} onClose={adding.clearFailure} />
      <ErrorDialog error={creating.failure} onClose={creating.clearFailure} />
    </>
  );
}
