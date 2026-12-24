import {
  baseName,
  type FolderView,
  HISTORY_FILTER_LABELS,
  type HistoryEntry,
  type HistoryFilter,
  type HistoryKind,
  historyDays,
  historyText,
  timeText,
} from '@alto/core';
import { useHistory, useNow } from '@alto/react';
import {
  AdwActionRow,
  AdwClamp,
  AdwDialog,
  AdwHeaderBar,
  AdwPreferencesGroup,
  AdwStatusPage,
  AdwToggleGroup,
  AdwToolbarView,
  GtkBox,
  GtkButton,
  GtkImage,
  GtkLabel,
  GtkScrolledWindow,
  GtkSearchEntry,
  GtkWindowTitle,
} from '@gtk-js/adwaita';
import { useState } from 'react';

const ICONS: Record<HistoryKind, { icon: string; className?: string }> = {
  upload: { icon: 'DocumentSend' },
  download: { icon: 'DocumentSave' },
  'delete-local': { icon: 'UserTrash' },
  'delete-remote': { icon: 'UserTrash' },
  conflict: { icon: 'DialogWarning', className: 'warning' },
  resolve: { icon: 'ObjectSelect', className: 'success' },
  error: { icon: 'DialogError', className: 'error' },
};

function EntryRow({ entry, showFolder }: { entry: HistoryEntry; showFolder: boolean }) {
  const { icon, className } = ICONS[entry.kind];
  const folder = baseName(entry.folder);
  return (
    <AdwActionRow
      title={entry.path || folder}
      subtitle={historyText(entry)}
      useMarkup={false}
      subtitleSelectable={entry.kind === 'error'}
      data-history={entry.kind}
      prefixWidget={<GtkImage iconName={icon} className={className} />}
      suffixWidget={
        <GtkBox orientation="vertical" valign="center" spacing={3}>
          <GtkLabel label={timeText(entry.time)} xalign={1} className="dimmed numeric" />
          {showFolder && entry.path && <GtkLabel label={folder} xalign={1} className="caption dimmed" />}
        </GtkBox>
      }
    />
  );
}

function HistoryPage({ folder, onClosed }: { folder: FolderView | null; onClosed(): void }) {
  const [filter, setFilter] = useState<HistoryFilter | 'all'>('all');
  const [search, setSearch] = useState('');
  const { entries, failure, loadMore } = useHistory(folder?.id, filter === 'all' ? undefined : filter, search);
  const now = useNow();
  const narrowed = filter !== 'all' || search !== '';

  let content = null;
  if (failure !== null) {
    content = <AdwStatusPage iconName="DialogError" title="Unable to Read History" description={failure} />;
  } else if (entries?.length === 0) {
    content = narrowed ? (
      <AdwStatusPage iconName="SystemSearch" title="No Results" description="Try another search or filter." />
    ) : (
      <AdwStatusPage
        iconName="DocumentOpenRecent"
        title="No History Yet"
        description="Files show up here as they’re synced, and stay for 30 days."
      />
    );
  } else if (entries) {
    content = (
      <GtkScrolledWindow hscrollbarPolicy="never" style={{ height: '100%' }}>
        <AdwClamp>
          <GtkBox orientation="vertical" spacing={24} style={{ margin: '12px 12px 24px' }}>
            {historyDays(entries, now).map(({ day, entries }, i) => (
              <AdwPreferencesGroup key={i} title={day}>
                {entries.map((entry) => (
                  <EntryRow key={entry.id} entry={entry} showFolder={!folder} />
                ))}
              </AdwPreferencesGroup>
            ))}
            {loadMore && (
              <GtkButton label="Show More" className="pill" halign="center" onClicked={() => void loadMore()} />
            )}
          </GtkBox>
        </AdwClamp>
      </GtkScrolledWindow>
    );
  }

  return (
    <AdwToolbarView
      style={{ height: '100%' }}
      topBars={
        <>
          <AdwHeaderBar
            titleWidget={<GtkWindowTitle title="History" subtitle={folder ? baseName(folder.localPath) : undefined} />}
          />
          <AdwClamp>
            <GtkBox orientation="vertical" spacing={12} style={{ margin: '6px 12px 12px' }}>
              {/* It has the focus, and would keep Escape from closing the dialog. */}
              <GtkSearchEntry
                placeholderText="Search by file name"
                onSearchChanged={setSearch}
                onStopSearch={onClosed}
              />
              <AdwToggleGroup
                activeName={filter}
                toggles={HISTORY_FILTER_LABELS.map(([name, label]) => ({ name, label }))}
                onToggleChanged={(_, name) => setFilter(name as HistoryFilter | 'all')}
              />
            </GtkBox>
          </AdwClamp>
        </>
      }
      content={content}
    />
  );
}

/** What was synced, in `folder` or everywhere. */
export function HistoryDialog(props: { folder: FolderView | null; visible: boolean; onClosed(): void }) {
  return (
    <AdwDialog visible={props.visible} title="History" contentWidth={640} contentHeight={600} onClosed={props.onClosed}>
      <HistoryPage folder={props.folder} onClosed={props.onClosed} />
    </AdwDialog>
  );
}
