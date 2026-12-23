import { baseName, conflictText, type FolderView, formatBytes, type ItemState, type SyncIssue } from '@alto/core';
import { useAlto } from '@alto/react';
import { AlertDialog, Column, Text, TextButton } from '@expo/ui/jetpack-compose';
import { Alert } from 'react-native';

function describeItem(item: ItemState | null): string {
  if (!item) return 'Missing';
  if (item.isDir) return 'Folder';
  return `${formatBytes(item.size)}, modified ${new Date(item.mtime).toLocaleString()}`;
}

/** What to say about an issue, and the ways to settle it. */
function useIssue(folder: FolderView, issue: SyncIssue) {
  const alto = useAlto();
  switch (issue.kind) {
    case 'error':
      return {
        title: 'Dismiss error?',
        text: `${issue.message}\n\nIt's shown again if it happens on the next sync.`,
        actions: [{ label: 'Dismiss', run: () => alto.dismissIssue(folder.id, issue.id) }],
      };
    case 'mass-deletion': {
      const [there, here] =
        issue.side === 'local' ? ['on the server', 'on this phone'] : ['on this phone', 'on the server'];
      return {
        title: `Delete ${issue.count} files ${here}?`,
        text: `${issue.count} of ${issue.total} synced files were deleted ${there}. Delete them ${here} as well, or restore them?`,
        actions: [
          { label: 'Restore', run: () => alto.resolveMassDeletion(folder.id, issue.side, 'restore') },
          { label: 'Delete', run: () => alto.resolveMassDeletion(folder.id, issue.side, 'delete') },
        ],
      };
    }
    case 'conflict': {
      const keep = (choice: 'local' | 'remote' | 'both') => async () => {
        const result = await alto.resolveConflict(folder.id, issue.path, choice);
        if (!result.ok) throw new Error(result.error.message);
      };
      const bothFiles = issue.local?.isDir === false && issue.remote?.isDir === false;
      return {
        title: 'Choose which version to keep',
        text: `${conflictText(issue.reason, baseName(issue.path))}\n\nThis phone: ${describeItem(issue.local)}\nServer: ${describeItem(issue.remote)}`,
        actions: [
          { label: 'Keep this phone’s', run: keep('local') },
          { label: 'Keep the server’s', run: keep('remote') },
          ...(bothFiles ? [{ label: 'Keep both', run: keep('both') }] : []),
        ],
      };
    }
  }
}

export function IssueDialog({ folder, issue, onClose }: { folder: FolderView; issue: SyncIssue; onClose(): void }) {
  const { title, text, actions } = useIssue(folder, issue);
  return (
    <AlertDialog onDismissRequest={onClose}>
      <AlertDialog.Title>
        <Text>{title}</Text>
      </AlertDialog.Title>
      <AlertDialog.Text>
        <Text>{text}</Text>
      </AlertDialog.Text>
      <AlertDialog.ConfirmButton>
        <Column horizontalAlignment="end">
          {actions.map(({ label, run }) => (
            <TextButton
              key={label}
              onClick={() => {
                onClose();
                run().catch((err: Error) => Alert.alert('Something went wrong', err.message));
              }}
            >
              <Text>{label}</Text>
            </TextButton>
          ))}
        </Column>
      </AlertDialog.ConfirmButton>
      <AlertDialog.DismissButton>
        <TextButton onClick={onClose}>
          <Text>Cancel</Text>
        </TextButton>
      </AlertDialog.DismissButton>
    </AlertDialog>
  );
}
