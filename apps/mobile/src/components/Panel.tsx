import { Column, Row, Text, useMaterialColors } from '@expo/ui/jetpack-compose';
import { background, clickable, clip, fillMaxWidth, padding, Shapes, weight } from '@expo/ui/jetpack-compose/modifiers';
import type { ReactNode } from 'react';
import { Crossfade } from './Crossfade';
import { ProgressLine } from './ProgressLine';

interface PanelProps {
  /** Join it to the panels before and after it: which one it is, of how many. */
  row?: { index: number; count: number };
  /** More room around what's in it. */
  roomy?: boolean;
  onClick?(): void;
  /** An icon or logo. */
  start: ReactNode;
  /** A small label over the title. */
  label?: string;
  title: string;
  /** A larger title. */
  large?: boolean;
  detail?: string | null;
  /** From 0 to 1: shows a bar in place of the detail, without changing the height. */
  progress?: number | null;
  /** Lines the detail can take. */
  detailLines?: number;
  /** Show the detail as something that's wrong. */
  alarming?: boolean;
  end?: ReactNode;
}

/** A filled, rounded area as wide as the screen, with an icon, a title and a detail. */
export function Panel({
  row = { index: 0, count: 1 },
  roomy = false,
  onClick,
  start,
  label,
  title,
  large = false,
  detail,
  progress = null,
  detailLines = 1,
  alarming = false,
  end,
}: PanelProps) {
  const colors = useMaterialColors();
  const last = row.index === row.count - 1;
  const top = row.index === 0 ? 16 : 4;
  const bottom = last ? 16 : 4;
  return (
    <Row
      verticalAlignment="center"
      horizontalArrangement={{ spacedBy: 12 }}
      modifiers={[
        fillMaxWidth(),
        padding(16, 0, 16, last ? 8 : 2),
        clip(Shapes.RoundedCorner({ topStart: top, topEnd: top, bottomStart: bottom, bottomEnd: bottom })),
        background(colors.surfaceContainer),
        ...(onClick ? [clickable(onClick)] : []),
        roomy ? padding(16, 18, 20, 18) : padding(12, 10, 16, 10),
      ]}
    >
      {start}
      <Column modifiers={[weight(1)]}>
        {label && (
          <Text color={colors.primary} style={{ typography: 'labelMedium' }} maxLines={1} overflow="ellipsis">
            {label}
          </Text>
        )}
        <Text
          color={colors.onSurface}
          style={large ? { typography: 'titleMedium', fontSize: 18 } : { typography: 'bodyLarge' }}
          maxLines={1}
          overflow="ellipsis"
        >
          {title}
        </Text>
        {(progress !== null || detail) && (
          <Crossfade id={progress !== null ? 'progress' : 'detail'}>
            {progress !== null ? (
              <ProgressLine progress={progress} />
            ) : (
              <Text
                color={alarming ? colors.error : colors.onSurfaceVariant}
                style={{ typography: 'bodySmall' }}
                maxLines={detailLines}
                overflow="ellipsis"
              >
                {detail}
              </Text>
            )}
          </Crossfade>
        )}
      </Column>
      {end}
    </Row>
  );
}
