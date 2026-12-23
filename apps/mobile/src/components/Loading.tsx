import { LoadingIndicator, Row, Text, useMaterialColors } from '@expo/ui/jetpack-compose';
import { fillMaxWidth, padding } from '@expo/ui/jetpack-compose/modifiers';

/** Something short is going on, with no telling how far along it is. */
export function Loading({ text }: { text: string }) {
  const colors = useMaterialColors();
  return (
    <Row
      verticalAlignment="center"
      horizontalArrangement={{ spacedBy: 12 }}
      modifiers={[fillMaxWidth(), padding(16, 8, 16, 8)]}
    >
      <LoadingIndicator />
      <Text color={colors.onSurfaceVariant}>{text}</Text>
    </Row>
  );
}
