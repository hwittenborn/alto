import type { StatusIcon as Status } from '@alto/core';
import { Icon, useMaterialColors } from '@expo/ui/jetpack-compose';
import checkCircle from '@expo/material-symbols/check_circle.xml';
import cloudOff from '@expo/material-symbols/cloud_off.xml';
import error from '@expo/material-symbols/error.xml';
import hourglass from '@expo/material-symbols/hourglass_empty.xml';
import pauseCircle from '@expo/material-symbols/pause_circle.xml';
import sync from '@expo/material-symbols/sync.xml';
import warning from '@expo/material-symbols/warning.xml';

const ICONS = {
  awaiting: { source: hourglass, label: 'Waiting' },
  syncing: { source: sync, label: 'Syncing' },
  synced: { source: checkCircle, label: 'Synced' },
  warning: { source: warning, label: 'Needs attention' },
  offline: { source: cloudOff, label: 'Offline' },
  error: { source: error, label: 'Error' },
  paused: { source: pauseCircle, label: 'Paused' },
} satisfies Record<Status, { source: unknown; label: string }>;

export function StatusIcon({ status }: { status: Status }) {
  const colors = useMaterialColors();
  const tint =
    status === 'warning' || status === 'error'
      ? colors.error
      : status === 'synced' || status === 'syncing'
        ? colors.primary
        : colors.onSurfaceVariant;
  const { source, label } = ICONS[status];
  return <Icon source={source} tint={tint} contentDescription={label} />;
}
