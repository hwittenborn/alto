import {
  type ActionError,
  baseName,
  conflictText,
  type FolderView,
  formatBytes,
  type ItemState,
  type SyncIssue,
} from '@alto/core';
import { useAlto } from '@alto/react';
import { AdwAlertDialog, type AdwAlertDialogResponse, GtkBox, GtkLabel } from '@gtk-js/adwaita';
import { useCallback, useEffect, useState } from 'react';
import { type TranslateFn, useI18n } from '../i18n';
import { useToast } from '../ui';
import { ErrorDialog } from './ErrorDialog';

function describeItem(item: ItemState | null, locale: string, t: TranslateFn): string {
  if (!item) return t('issue.item.missing');
  if (item.isDir) return t('issue.item.folder');
  const when = new Date(item.mtime).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' });
  return t('issue.item.file', { size: formatBytes(item.size), when });
}

/** Dialogs to resolve one sync issue: conflicts, errors and mass deletions. */
export function IssueDialog({ folder, issue, onClosed }: { folder: FolderView; issue: SyncIssue; onClosed(): void }) {
  const { locale, t } = useI18n();
  const alto = useAlto();
  const toast = useToast();
  const [states, setStates] = useState<{ local: ItemState | null; remote: ItemState | null } | null>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<ActionError | null>(null);
  // Closing animates the visible dialog out; the parent unmounts us after.
  const [open, setOpen] = useState(true);
  const close = useCallback(() => setOpen(false), []);
  const hidden = useCallback(() => {
    if (!open) onClosed();
  }, [open, onClosed]);

  // Conflicts: look at both items again first — the conflict may have
  // resolved itself since it was detected.
  useEffect(() => {
    if (issue.kind !== 'conflict') return;
    let cancelled = false;
    void (async () => {
      const current = await alto.inspectConflict(folder.id, issue.path).catch(() => null);
      if (cancelled) return;
      if (current && (!current.local || !current.remote)) {
        const result = await alto.resolveConflict(folder.id, issue.path, 'local');
        if (cancelled) return;
        if (result.ok) {
          toast(
            t(
              result.value.outcome === 'gone'
                ? 'issue.conflict.gone'
                : result.value.outcome === 'local-only'
                  ? 'issue.conflict.localOnly'
                  : 'issue.conflict.remoteOnly',
            ),
          );
          onClosed();
        } else {
          setFailure(result.error);
        }
        return;
      }
      setStates(current ?? { local: issue.local, remote: issue.remote });
    })();
    return () => {
      cancelled = true;
    };
  }, [alto, folder.id, issue, onClosed, t, toast]);

  const errorDialog = <ErrorDialog error={open ? failure : null} onClose={close} onHidden={hidden} />;
  const showing = open && failure === null;

  if (issue.kind === 'error') {
    return (
      <AdwAlertDialog
        visible={showing}
        onHidden={hidden}
        heading={t('issue.error.heading')}
        body={t('issue.error.body', { message: issue.message })}
        responses={[
          { id: 'cancel', label: t('common.cancel') },
          { id: 'dismiss', label: t('common.dismiss'), appearance: 'suggested' },
        ]}
        defaultResponse="dismiss"
        closeResponse="cancel"
        onResponse={(id) => {
          if (id === 'dismiss') void alto.dismissIssue(folder.id, issue.id);
          close();
        }}
      />
    );
  }

  if (issue.kind === 'mass-deletion') {
    const here = issue.side === 'local';
    return (
      <AdwAlertDialog
        visible={showing}
        onHidden={hidden}
        heading={t(here ? 'issue.massDeletion.localHeading' : 'issue.massDeletion.remoteHeading', { count: issue.count })}
        body={t(here ? 'issue.massDeletion.localBody' : 'issue.massDeletion.remoteBody', {
          count: issue.count,
          total: issue.total,
        })}
        responses={[
          { id: 'cancel', label: t('common.cancel') },
          { id: 'restore', label: t('common.restore') },
          { id: 'delete', label: t('common.delete'), appearance: 'destructive' },
        ]}
        defaultResponse="restore"
        closeResponse="cancel"
        onResponse={(id) => {
          if (id === 'delete' || id === 'restore') {
            void alto.resolveMassDeletion(folder.id, issue.side, id);
            toast(t(id === 'delete' ? 'issue.massDeletion.deletingToast' : 'issue.massDeletion.restoringToast'));
          }
          close();
        }}
      />
    );
  }

  // Conflict
  if (!states) return errorDialog;
  const bothFiles = states.local && !states.local.isDir && states.remote && !states.remote.isDir;
  // Keeping both loses nothing, so it's the default when it's possible.
  const responses: AdwAlertDialogResponse[] = [
    { id: 'cancel', label: t('common.cancel'), enabled: !busy },
    { id: 'remote', label: t('issue.conflict.keepRemote'), enabled: !busy },
    { id: 'local', label: t('issue.conflict.keepLocal'), enabled: !busy },
    ...(bothFiles
      ? [{ id: 'both', label: t('issue.conflict.keepBoth'), enabled: !busy, appearance: 'suggested' as const }]
      : []),
  ];

  return (
    <>
      <AdwAlertDialog
        visible={showing}
        onHidden={hidden}
        preferWideLayout
        heading={t('issue.conflict.heading')}
        body={conflictText(issue.reason, baseName(issue.path), locale)}
        extraChild={
          <GtkBox orientation="vertical" spacing={6}>
            <GtkLabel
              className="caption"
              xalign={0}
              wrap
              label={t('issue.conflict.localLabel', { description: describeItem(states.local, locale, t) })}
            />
            <GtkLabel
              className="caption"
              xalign={0}
              wrap
              label={t('issue.conflict.remoteLabel', { description: describeItem(states.remote, locale, t) })}
            />
            {bothFiles && (
              <GtkLabel className="caption dim-label" xalign={0} wrap label={t('issue.conflict.keepBothHint')} />
            )}
          </GtkBox>
        }
        responses={responses}
        defaultResponse={bothFiles ? 'both' : 'cancel'}
        closeResponse="cancel"
        onResponse={(id) => {
          if (id !== 'local' && id !== 'remote' && id !== 'both') {
            close();
            return;
          }
          setBusy(true);
          void alto.resolveConflict(folder.id, issue.path, id).then((result) => {
            setBusy(false);
            if (result.ok) {
              toast(
                result.value.conflictCopy
                  ? t('issue.conflict.savedCopyToast', { name: result.value.conflictCopy })
                  : t(id === 'local' ? 'issue.conflict.keptLocalToast' : 'issue.conflict.keptRemoteToast', {
                      path: issue.path,
                    }),
              );
              close();
            } else {
              setFailure(result.error);
            }
          });
        }}
      />
      {errorDialog}
    </>
  );
}
