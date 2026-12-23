import type { ProviderField } from '@alto/core';
import { OutlinedTextField, Text, useNativeState } from '@expo/ui/jetpack-compose';
import { fillMaxWidth, type ModifierConfig } from '@expo/ui/jetpack-compose/modifiers';

const KEYBOARDS = { text: 'text', url: 'uri', password: 'password', totp: 'number' } as const;

interface FormFieldProps {
  label: string;
  initial?: string;
  kind?: Exclude<ProviderField['kind'], 'select'>;
  error?: string | null;
  autoFocus?: boolean;
  onChange(value: string): void;
  modifiers?: ModifierConfig[];
}

export function FormField(props: FormFieldProps) {
  const { label, initial = '', kind = 'text', error, autoFocus, onChange, modifiers = [] } = props;
  // The field keeps its own text natively, so typing never waits for JavaScript.
  const value = useNativeState(initial);
  return (
    <OutlinedTextField
      value={value}
      onValueChange={onChange}
      singleLine
      autoFocus={autoFocus}
      isError={!!error}
      visualTransformation={kind === 'password' ? 'password' : 'none'}
      keyboardOptions={{ keyboardType: KEYBOARDS[kind], autoCorrectEnabled: false }}
      modifiers={[fillMaxWidth(), ...modifiers]}
    >
      <OutlinedTextField.Label>
        <Text>{label}</Text>
      </OutlinedTextField.Label>
      {error && (
        <OutlinedTextField.SupportingText>
          <Text>{error}</Text>
        </OutlinedTextField.SupportingText>
      )}
    </OutlinedTextField>
  );
}
