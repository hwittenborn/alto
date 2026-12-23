import { isProviderId, type ProviderField, type ProviderId } from '@alto/core';
import { useLoginForm } from '@alto/react';
import { ListItem } from '@expo/ui';
import { Button, RadioButton, Text, TextButton } from '@expo/ui/jetpack-compose';
import { fillMaxWidth, padding } from '@expo/ui/jetpack-compose/modifiers';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { ErrorDialog } from '../../components/Dialog';
import { FormField } from '../../components/FormField';
import { Loading } from '../../components/Loading';
import { Screen, SectionHeader } from '../../components/Screen';

const FIELD = padding(16, 4, 16, 4);

function LoginForm({ id }: { id: ProviderId }) {
  const router = useRouter();
  const form = useLoginForm(id, (remote) => router.replace({ pathname: '/add-folder', params: { remote } }));
  const { provider, values, browser, login, busy, advancedHelp } = form;
  const [advanced, setAdvanced] = useState(false);

  const field = (f: ProviderField) => {
    const set = (value: string) => form.setValue(f.id, value);
    if (f.kind === 'select') {
      return f.options?.map(({ value, label }) => (
        <ListItem
          key={value}
          leading={<RadioButton selected={values[f.id] === value} onClick={() => set(value)} />}
          onPress={() => set(value)}
        >
          {label}
        </ListItem>
      ));
    }
    return (
      <FormField
        key={f.id}
        label={f.label}
        kind={f.kind}
        initial={values[f.id]}
        error={form.fieldError(f)}
        onChange={set}
        modifiers={[FIELD]}
      />
    );
  };

  const advancedFields = provider.fields.filter((f) => f.advanced);
  return (
    <Screen title={provider.label} back dialog={<ErrorDialog error={form.failure} onClose={form.clearFailure} />}>
      <Text modifiers={[padding(16, 8, 16, 12)]}>
        {browser
          ? `Your browser will open so you can sign in to ${form.signInTo}.`
          : `Enter the details of your ${provider.label} account.`}
      </Text>
      <FormField label="Name" initial={form.name} error={form.nameError} onChange={form.setName} modifiers={[FIELD]} />
      {provider.fields.filter((f) => !f.advanced).map(field)}
      {advancedFields.length > 0 && (
        <TextButton onClick={() => setAdvanced(!advanced)} modifiers={[padding(8, 8, 8, 0)]}>
          <Text>{advanced ? 'Hide advanced options' : 'Advanced options'}</Text>
        </TextButton>
      )}
      {advanced && advancedHelp && <SectionHeader>{advancedHelp.title}</SectionHeader>}
      {advanced && advancedFields.map(field)}
      <Button
        enabled={form.valid && !busy}
        onClick={() => void form.submit()}
        modifiers={[fillMaxWidth(), padding(16, 16, 16, 8)]}
      >
        <Text>{browser ? 'Continue in browser' : 'Log in'}</Text>
      </Button>
      {busy && (
        <Loading text={login?.status === 'waiting' ? 'Waiting for you to sign in…' : 'Checking the connection…'} />
      )}
      {busy && (
        <TextButton onClick={form.cancel} modifiers={[padding(8, 0, 8, 0)]}>
          <Text>Cancel</Text>
        </TextButton>
      )}
    </Screen>
  );
}

export default function Login() {
  const { provider } = useLocalSearchParams<{ provider: string }>();
  return isProviderId(provider) ? <LoginForm id={provider} /> : null;
}
