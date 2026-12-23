import { PROVIDERS } from '@alto/core';
import { ListItem } from '@expo/ui';
import { useRouter } from 'expo-router';
import { ProviderAvatar } from '../../components/ProviderAvatar';
import { Screen } from '../../components/Screen';

/** Adding an account: where are the files? */
export default function PickProvider() {
  const router = useRouter();
  return (
    <Screen title="Add account" back>
      {PROVIDERS.map(({ id, label, auth }) => (
        <ListItem
          key={id}
          leading={<ProviderAvatar provider={id} />}
          supportingText={auth === 'oauth' ? 'Sign in with your browser' : 'Sign in with a password'}
          onPress={() => router.push({ pathname: '/account/[provider]', params: { provider: id } })}
        >
          {label}
        </ListItem>
      ))}
    </Screen>
  );
}
