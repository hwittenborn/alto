import { AlertDialog, Column, Text, TextButton } from '@expo/ui/jetpack-compose';
import type { ReactNode } from 'react';

interface DialogProps {
  title: string;
  text?: string;
  /** In place of the text. */
  children?: ReactNode;
  /** Buttons that close it and do something. Without any, the dialog only tells. */
  actions?: { label: string; enabled?: boolean; run(): void }[];
  /** What the button that only closes it says. */
  dismissLabel?: string;
  /** Leave closing it to the actions. */
  keepOpen?: boolean;
  onClose(): void;
}

export function Dialog({
  title,
  text,
  children,
  actions = [],
  dismissLabel = actions.length > 0 ? 'Cancel' : 'OK',
  keepOpen,
  onClose,
}: DialogProps) {
  return (
    <AlertDialog onDismissRequest={onClose}>
      <AlertDialog.Title>
        <Text>{title}</Text>
      </AlertDialog.Title>
      {(children || text) && <AlertDialog.Text>{children ?? <Text>{text}</Text>}</AlertDialog.Text>}
      <AlertDialog.ConfirmButton>
        <Column horizontalAlignment="end">
          {actions.map(({ label, enabled, run }) => (
            <TextButton
              key={label}
              enabled={enabled}
              onClick={() => {
                if (!keepOpen) onClose();
                run();
              }}
            >
              <Text>{label}</Text>
            </TextButton>
          ))}
        </Column>
      </AlertDialog.ConfirmButton>
      <AlertDialog.DismissButton>
        <TextButton onClick={onClose}>
          <Text>{dismissLabel}</Text>
        </TextButton>
      </AlertDialog.DismissButton>
    </AlertDialog>
  );
}

/** What went wrong, if anything did. */
export function ErrorDialog({ error, onClose }: { error: { message: string; body?: string } | null; onClose(): void }) {
  return error && <Dialog title={error.message} text={error.body} onClose={onClose} />;
}
