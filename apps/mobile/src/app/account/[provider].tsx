import {
  type ActionError,
  getProvider,
  isProviderId,
  type ProviderDefinition,
  type ProviderField,
  type ProviderValues,
  signsInWithBrowser,
  validateLoginForm,
} from '@alto/core';
import { useAlto, useAltoState } from '@alto/react';
import {
  Button,
  LinearProgressIndicator,
  ListItem,
  RadioButton,
  Text,
  TextButton,
  useMaterialColors,
} from '@expo/ui/jetpack-compose';
import { clickable, fillMaxWidth, padding } from '@expo/ui/jetpack-compose/modifiers';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { FormField } from '../../components/FormField';
import { Screen, SectionHeader } from '../../components/Screen';

const FIELD = padding(16, 4, 16, 4);

/** The first of "Dropbox", "Dropbox 2", … that isn't taken. */
function uniqueName(base: string, taken: string[]): string {
  let name = base;
  for (let n = 2; taken.includes(name); n++) name = `${base} ${n}`;
  return name;
}

function LoginForm({ provider }: { provider: ProviderDefinition }) {
  const alto = useAlto();
  const router = useRouter();
  const colors = useMaterialColors();
  // As the form opened: the account it adds mustn't count against its own name.
  const [taken] = useState(() => alto.store.getState().remotes.map((r) => r.name));
  const [initialName] = useState(() => uniqueName(provider.label, taken));
  const [name, setName] = useState(initialName);
  const [values, setValues] = useState<ProviderValues>(() =>
    Object.fromEntries(provider.fields.map((f) => [f.id, f.defaultValue ?? ''])),
  );
  const [advanced, setAdvanced] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<ActionError | null>(null);
  const login = useAltoState((s) => s.logins.find((l) => l.name === name.trim()) ?? null);

  // Leaving the form cancels a login that's still waiting.
  const pending = useRef<string | null>(null);
  useEffect(
    () => () => {
      if (pending.current !== null) void alto.cancelLogin(pending.current);
    },
    [alto],
  );

  const browser = signsInWithBrowser(provider.id, values);
  const { errors, valid } = validateLoginForm(provider.id, name.trim(), values, taken);

  const submit = async () => {
    const input = { provider: provider.id, name: name.trim(), values };
    setBusy(true);
    if (browser) pending.current = input.name;
    const result = await (browser ? alto.loginWithBrowser(input) : alto.createRemote(input));
    pending.current = null;
    setBusy(false);
    if (result.ok) router.replace({ pathname: '/add-folder', params: { remote: result.value.name } });
    else if (result.error.code !== 'cancelled') setFailure(result.error);
  };

  const field = (f: ProviderField) => {
    const set = (value: string) => setValues((current) => ({ ...current, [f.id]: value }));
    if (f.kind === 'select') {
      return f.options?.map((option) => (
        <ListItem key={option.value} modifiers={[clickable(() => set(option.value))]}>
          <ListItem.LeadingContent>
            <RadioButton selected={values[f.id] === option.value} onClick={() => set(option.value)} />
          </ListItem.LeadingContent>
          <ListItem.HeadlineContent>
            <Text>{option.label}</Text>
          </ListItem.HeadlineContent>
        </ListItem>
      ));
    }
    // Fields aren't flagged until they're filled in.
    const error = values[f.id] ? errors[f.id] : null;
    return <FormField key={f.id} label={f.label} kind={f.kind} error={error} onChange={set} modifiers={[FIELD]} />;
  };

  const advancedFields = provider.fields.filter((f) => f.advanced);
  return (
    <Screen
      title={provider.label}
      back
      dialog={failure && <ConfirmDialog title={failure.message} text={failure.body} onClose={() => setFailure(null)} />}
    >
      <Text modifiers={[padding(16, 8, 16, 12)]}>
        {browser
          ? `Your browser will open so you can sign in to ${provider.label}.`
          : `Enter the details of your ${provider.label} account.`}
      </Text>
      <Text color={colors.error} modifiers={[padding(16, 0, 16, 12)]}>
        This is a preview: no account is contacted. Don’t enter a real password.
      </Text>
      <FormField
        label="Name"
        initial={initialName}
        error={name !== '' ? errors.name : null}
        onChange={setName}
        modifiers={[FIELD]}
      />
      {provider.fields.filter((f) => !f.advanced).map(field)}
      {advancedFields.length > 0 && (
        <TextButton onClick={() => setAdvanced(!advanced)} modifiers={[padding(8, 8, 8, 0)]}>
          <Text>{advanced ? 'Hide advanced options' : 'Advanced options'}</Text>
        </TextButton>
      )}
      {advanced && provider.advancedHelp && <SectionHeader>{provider.advancedHelp.title}</SectionHeader>}
      {advanced && advancedFields.map(field)}
      <Button
        enabled={valid && !busy}
        onClick={() => void submit()}
        modifiers={[fillMaxWidth(), padding(16, 16, 16, 8)]}
      >
        <Text>{browser ? 'Continue in browser' : 'Log in'}</Text>
      </Button>
      {busy && <LinearProgressIndicator modifiers={[fillMaxWidth(), padding(16, 8, 16, 8)]} />}
      {busy && (
        <Text modifiers={[padding(16, 0, 16, 8)]}>
          {login?.status === 'waiting' ? 'Waiting for you to sign in…' : 'Checking the connection…'}
        </Text>
      )}
      {login?.status === 'waiting' && (
        <TextButton onClick={() => void alto.cancelLogin(login.name)} modifiers={[padding(8, 0, 8, 0)]}>
          <Text>Cancel</Text>
        </TextButton>
      )}
    </Screen>
  );
}

export default function Login() {
  const { provider } = useLocalSearchParams<{ provider: string }>();
  return isProviderId(provider) ? <LoginForm provider={getProvider(provider)} /> : null;
}
