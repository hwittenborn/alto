import { describeItem, type FolderView, issueQuestion, type SyncIssue } from '@alto/core';
import { useAlto, useConflict } from '@alto/react';
import { AdwAlertDialog, type AdwAlertDialogResponse, GtkBox, GtkLabel } from '@gtk-js/adwaita';
import { useState } from 'react';
import { useToast } from '../ui';
import { ErrorDialog } from './ErrorDialog';

interface IssueDialogProps<Issue extends SyncIssue = SyncIssue> {
  folder: FolderView;
  issue: Issue;
  onClosed(): void;
}

/** Closing animates the dialog out; the parent unmounts it after. */
function useClosing(onClosed: () => void) {
  const [open, setOpen] = useState(true);
  return { open, close: () => setOpen(false), hidden: () => !open && onClosed() };
}

/** Dialogs to resolve one sync issue: conflicts, errors and mass deletions. */
export function IssueDialog({ issue, ...props }: IssueDialogProps) {
  return issue.kind === 'conflict' ? (
    <ConflictDialog issue={issue} {...props} />
  ) : (
    <QuestionDialog issue={issue} {...props} />
  );
}

function QuestionDialog({ folder, issue, onClosed }: IssueDialogProps<Exclude<SyncIssue, { kind: 'conflict' }>>) {
  const alto = useAlto();
  const toast = useToast();
  const { open, close, hidden } = useClosing(onClosed);
  const { title, body } = issueQuestion(issue);
  const error = issue.kind === 'error';
  return (
    <AdwAlertDialog
      visible={open}
      onHidden={hidden}
      heading={error ? 'Dismiss Error?' : title}
      body={body}
      responses={[
        { id: 'cancel', label: 'Cancel' },
        ...(error
          ? [{ id: 'dismiss', label: 'Dismiss', appearance: 'suggested' as const }]
          : [
              { id: 'restore', label: 'Restore' },
              { id: 'delete', label: 'Delete', appearance: 'destructive' as const },
            ]),
      ]}
      defaultResponse={error ? 'dismiss' : 'restore'}
      closeResponse="cancel"
      onResponse={(id) => {
        if (id === 'dismiss') void alto.dismissIssue(folder.id, issue.id);
        if (issue.kind === 'mass-deletion' && (id === 'delete' || id === 'restore')) {
          void alto.resolveMassDeletion(folder.id, issue.side, id);
          toast(id === 'delete' ? 'Deleting files…' : 'Restoring files…');
        }
        close();
      }}
    />
  );
}

const SETTLED = {
  gone: 'Neither the local item nor the remote item exists anymore. This error will now be removed.',
  'local-only': 'Only the local item exists now, so it will be synced to the remote.',
  'remote-only': 'Only the remote item exists now, so it will be synced to the local machine.',
};

function ConflictDialog({ folder, issue, onClosed }: IssueDialogProps<Extract<SyncIssue, { kind: 'conflict' }>>) {
  const toast = useToast();
  const { open, close, hidden } = useClosing(onClosed);
  const { sides, bothFiles, run, busy, failure } = useConflict(folder.id, issue, (result, choice) => {
    if (choice === null) {
      // Nothing was shown yet, so there's nothing to animate out.
      toast(SETTLED[result.outcome as keyof typeof SETTLED] ?? SETTLED['remote-only']);
      return onClosed();
    }
    toast(
      result.conflictCopy
        ? `Saved your version as '${result.conflictCopy}'`
        : `Kept the ${choice === 'local' ? 'local' : 'remote'} version of '${issue.path}'`,
    );
    close();
  });
  const errorDialog = <ErrorDialog error={open ? failure : null} onClose={close} onHidden={hidden} />;
  if (!sides) return errorDialog;

  // Keeping both loses nothing, so it's the default when it's possible.
  const responses: AdwAlertDialogResponse[] = [
    { id: 'cancel', label: 'Cancel', enabled: !busy },
    { id: 'remote', label: 'Keep Remote', enabled: !busy },
    { id: 'local', label: 'Keep Local', enabled: !busy },
    ...(bothFiles ? [{ id: 'both', label: 'Keep Both', enabled: !busy, appearance: 'suggested' as const }] : []),
  ];
  return (
    <>
      <AdwAlertDialog
        visible={open && failure === null}
        onHidden={hidden}
        preferWideLayout
        heading="Choose Which Version to Keep"
        body={issueQuestion(issue).body}
        extraChild={
          <GtkBox orientation="vertical" spacing={6}>
            <GtkLabel className="caption" xalign={0} wrap label={`Local: ${describeItem(sides.local)}`} />
            <GtkLabel className="caption" xalign={0} wrap label={`Remote: ${describeItem(sides.remote)}`} />
            {bothFiles && (
              <GtkLabel
                className="caption dim-label"
                xalign={0}
                wrap
                label="“Keep Both” renames the local file, so both versions are kept on both sides."
              />
            )}
          </GtkBox>
        }
        responses={responses}
        defaultResponse={bothFiles ? 'both' : 'cancel'}
        closeResponse="cancel"
        onResponse={(id) => {
          if (id === 'local' || id === 'remote' || id === 'both') void run(id);
          else close();
        }}
      />
      {errorDialog}
    </>
  );
}
