import type { RemoteView } from '@alto/core';
import { Box, CircularProgressIndicator } from '@expo/ui/jetpack-compose';
import { size } from '@expo/ui/jetpack-compose/modifiers';
import { ProviderAvatar } from './ProviderAvatar';

/** An account's logo, in a ring that fills up with its storage. */
export function StorageRing({ remote }: { remote: RemoteView }) {
  const { used, total } = remote.usage ?? {};
  return (
    <Box contentAlignment="center" modifiers={[size(60, 60)]}>
      {used !== undefined && !!total && (
        <CircularProgressIndicator progress={Math.min(1, used / total)} strokeWidth={4} modifiers={[size(60, 60)]} />
      )}
      <ProviderAvatar provider={remote.provider} size={44} />
    </Box>
  );
}
