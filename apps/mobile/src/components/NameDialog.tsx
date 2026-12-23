import { AlertDialog, Text, TextButton } from '@expo/ui/jetpack-compose';
import { useState } from 'react';
import { FormField } from './FormField';

interface NameDialogProps {
  title: string;
  label: string;
  confirm: string;
  /** What's wrong with the text, or null. */
  validate(text: string): string | null;
  onConfirm(text: string): void;
  onClose(): void;
}

/** Asks for a line of text. */
export function NameDialog({ title, label, confirm, validate, onConfirm, onClose }: NameDialogProps) {
  const [text, setText] = useState('');
  const value = text.trim();
  const error = value === '' ? null : validate(value);
  return (
    <AlertDialog onDismissRequest={onClose}>
      <AlertDialog.Title>
        <Text>{title}</Text>
      </AlertDialog.Title>
      <AlertDialog.Text>
        <FormField label={label} error={error} autoFocus onChange={setText} />
      </AlertDialog.Text>
      <AlertDialog.ConfirmButton>
        <TextButton
          enabled={value !== '' && !error}
          onClick={() => {
            onClose();
            onConfirm(value);
          }}
        >
          <Text>{confirm}</Text>
        </TextButton>
      </AlertDialog.ConfirmButton>
      <AlertDialog.DismissButton>
        <TextButton onClick={onClose}>
          <Text>Cancel</Text>
        </TextButton>
      </AlertDialog.DismissButton>
    </AlertDialog>
  );
}
