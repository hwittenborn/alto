import { describeItem, type FolderView, issueQuestion, type SyncIssue } from '@alto/core';
import { useAlto, useConflict } from '@alto/react';
import { Dialog, ErrorDialog } from './Dialog';

interface IssueDialogProps<Issue extends SyncIssue = SyncIssue> {
  folder: FolderView;
  issue: Issue;
  onClose(): void;
}

function ConflictDialog({ folder, issue, onClose }: IssueDialogProps<Extract<SyncIssue, { kind: 'conflict' }>>) {
  const { sides, bothFiles, run, busy, failure } = useConflict(folder.id, issue, onClose);
  if (failure) return <ErrorDialog error={failure} onClose={onClose} />;
  const { title, body } = issueQuestion(issue);
  const versions = sides
    ? `This phone: ${describeItem(sides.local)}\nServer: ${describeItem(sides.remote)}`
    : 'Checking both versions…';
  const keep = (label: string, choice: 'local' | 'remote' | 'both') => ({
    label,
    enabled: sides !== null && !busy,
    run: () => void run(choice),
  });
  return (
    <Dialog
      title={title}
      text={`${body}\n\n${versions}`}
      actions={[
        keep('Keep this phone’s', 'local'),
        keep('Keep the server’s', 'remote'),
        ...(bothFiles ? [keep('Keep both', 'both')] : []),
      ]}
      keepOpen
      onClose={onClose}
    />
  );
}

export function IssueDialog({ issue, ...props }: IssueDialogProps) {
  const alto = useAlto();
  if (issue.kind === 'conflict') return <ConflictDialog issue={issue} {...props} />;
  const { title, body } = issueQuestion(issue, 'phone');
  const { folder, onClose } = props;
  const actions =
    issue.kind === 'error'
      ? [{ label: 'Dismiss', run: () => void alto.dismissIssue(folder.id, issue.id) }]
      : (['restore', 'delete'] as const).map((choice) => ({
          label: choice === 'restore' ? 'Restore' : 'Delete',
          run: () => void alto.resolveMassDeletion(folder.id, issue.side, choice),
        }));
  return <Dialog title={title} text={body} actions={actions} onClose={onClose} />;
}
