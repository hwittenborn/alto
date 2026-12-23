import { PROVIDERS } from '@alto/core';
import { Icon, ListItem, Text } from '@expo/ui/jetpack-compose';
import { clickable } from '@expo/ui/jetpack-compose/modifiers';
import cloud from '@expo/material-symbols/cloud.xml';
import { useRouter } from 'expo-router';
import { Screen } from '../../components/Screen';

/** Adding an account: where are the files? */
export default function PickProvider() {
  const router = useRouter();
  return (
    <Screen title="Add account" back>
      {PROVIDERS.map((provider) => (
        <ListItem
          key={provider.id}
          modifiers={[
            clickable(() => router.push({ pathname: '/account/[provider]', params: { provider: provider.id } })),
          ]}
        >
          <ListItem.LeadingContent>
            <Icon source={cloud} contentDescription="" />
          </ListItem.LeadingContent>
          <ListItem.HeadlineContent>
            <Text>{provider.label}</Text>
          </ListItem.HeadlineContent>
          <ListItem.SupportingContent>
            <Text>{provider.auth === 'oauth' ? 'Sign in with your browser' : 'Sign in with a password'}</Text>
          </ListItem.SupportingContent>
        </ListItem>
      ))}
    </Screen>
  );
}
