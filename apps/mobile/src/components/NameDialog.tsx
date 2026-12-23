import { useState } from 'react';
import { Dialog } from './Dialog';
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
    <Dialog
      title={title}
      actions={[{ label: confirm, enabled: value !== '' && !error, run: () => onConfirm(value) }]}
      onClose={onClose}
    >
      <FormField label={label} error={error} autoFocus onChange={setText} />
    </Dialog>
  );
}
