import { LinearWavyProgressIndicator, Row, Text, useMaterialColors } from '@expo/ui/jetpack-compose';
import { weight } from '@expo/ui/jetpack-compose/modifiers';
import { useEffect, useState } from 'react';
import { animate } from '../animate';

/** About as long as between two updates, so it hardly stops in between. */
const GLIDE_MS = 500;

/** Follows `target` steadily instead of jumping to it, and only ever forwards. */
function useGlide(target: number): number {
  const [value, setValue] = useState(target);
  useEffect(() => {
    if (target <= value) return;
    return animate(GLIDE_MS, (t) => setValue(value + (target - value) * t));
    // Only where it starts from: `value` changes with every step.
  }, [target]);
  return value;
}

/** A progress bar as high as a line of small text, to stand in for one. */
export function ProgressLine({ progress }: { progress: number }) {
  const colors = useMaterialColors();
  const value = useGlide(progress);
  return (
    <Row verticalAlignment="center" horizontalArrangement={{ spacedBy: 8 }}>
      <LinearWavyProgressIndicator progress={value} amplitude={0.4} modifiers={[weight(1)]} />
      <Text color={colors.onSurfaceVariant} style={{ typography: 'bodySmall' }} maxLines={1}>
        {`${Math.round(value * 100)}%`}
      </Text>
    </Row>
  );
}
