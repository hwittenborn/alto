import {
  baseName,
  HISTORY_FILTER_LABELS,
  type HistoryEntry,
  type HistoryFilter,
  type HistoryKind,
  historyDays,
  historyText,
  timeText,
} from '@alto/core';
import { useFolder, useHistory, useNow } from '@alto/react';
import { ListItem } from '@expo/ui';
import { FilterChip, Icon, LazyColumn, Row, Text, TextButton, useMaterialColors } from '@expo/ui/jetpack-compose';
import { fillMaxWidth, horizontalScroll, padding, weight } from '@expo/ui/jetpack-compose/modifiers';
import checkCircle from '@expo/material-symbols/check_circle.xml';
import deleteIcon from '@expo/material-symbols/delete.xml';
import download from '@expo/material-symbols/download.xml';
import error from '@expo/material-symbols/error.xml';
import upload from '@expo/material-symbols/upload.xml';
import warning from '@expo/material-symbols/warning.xml';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { FormField } from '../components/FormField';
import { Screen, SectionHeader } from '../components/Screen';

const ICONS = {
  upload,
  download,
  'delete-local': deleteIcon,
  'delete-remote': deleteIcon,
  conflict: warning,
  resolve: checkCircle,
  error,
} satisfies Record<HistoryKind, unknown>;

function EntryRow({ entry, showFolder }: { entry: HistoryEntry; showFolder: boolean }) {
  const colors = useMaterialColors();
  const { kind } = entry;
  const folder = baseName(entry.folder);
  const text = historyText(entry, 'phone');
  return (
    <ListItem
      leading={
        <Icon
          source={ICONS[kind]}
          tint={kind === 'error' || kind === 'conflict' ? colors.error : colors.onSurfaceVariant}
        />
      }
      supportingText={showFolder && entry.path ? `${text}\n${folder}` : text}
      trailing={<Text style={{ typography: 'bodySmall' }}>{timeText(entry.time)}</Text>}
    >
      {entry.path || folder}
    </ListItem>
  );
}

/** What was synced, in one folder or everywhere. */
export default function HistoryPage() {
  const { folderId } = useLocalSearchParams<{ folderId?: string }>();
  const folder = useFolder(folderId ?? null);
  const [filter, setFilter] = useState<HistoryFilter | 'all'>('all');
  const [search, setSearch] = useState('');
  const { entries, failure, loadMore } = useHistory(folderId, filter === 'all' ? undefined : filter, search);
  const now = useNow();

  const rows = historyDays(entries ?? [], now).flatMap(({ day, entries }) => [day, ...entries]);
  const empty = filter === 'all' && search === '' ? 'Files show up here as they’re synced' : 'Nothing found';
  const note = failure ?? (entries?.length === 0 ? empty : null);
  return (
    <Screen title={folder ? `History of ${baseName(folder.localPath)}` : 'History'} back fill>
      <FormField label="Search by file name" onChange={setSearch} modifiers={[padding(16, 0, 16, 8)]} />
      <Row
        horizontalArrangement={{ spacedBy: 8 }}
        modifiers={[fillMaxWidth(), horizontalScroll(), padding(16, 0, 16, 8)]}
      >
        {HISTORY_FILTER_LABELS.map(([name, label]) => (
          <FilterChip key={name} selected={filter === name} onClick={() => setFilter(name)}>
            <FilterChip.Label>
              <Text>{label}</Text>
            </FilterChip.Label>
          </FilterChip>
        ))}
      </Row>
      {note !== null && <ListItem>{note}</ListItem>}
      <LazyColumn modifiers={[fillMaxWidth(), weight(1)]}>
        <LazyColumn.Items
          data={rows}
          keyExtractor={(row, index) => (typeof row === 'string' ? `${row} ${index}` : String(row.id))}
        >
          {({ item }) =>
            typeof item === 'string' ? (
              <SectionHeader>{item}</SectionHeader>
            ) : (
              <EntryRow entry={item} showFolder={!folderId} />
            )
          }
        </LazyColumn.Items>
        {loadMore && (
          <TextButton onClick={() => void loadMore()} modifiers={[padding(8, 8, 8, 8)]}>
            <Text>Show more</Text>
          </TextButton>
        )}
      </LazyColumn>
    </Screen>
  );
}
