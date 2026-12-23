import { AlertDialog, Text, TextButton } from '@expo/ui/jetpack-compose';

interface ConfirmDialogProps {
  title: string;
  text?: string;
  /** The label of the button that goes ahead. Without one, the dialog only tells. */
  confirm?: string;
  onConfirm?(): void;
  onClose(): void;
}

export function ConfirmDialog({ title, text, confirm, onConfirm, onClose }: ConfirmDialogProps) {
  return (
    <AlertDialog onDismissRequest={onClose}>
      <AlertDialog.Title>
        <Text>{title}</Text>
      </AlertDialog.Title>
      {text && (
        <AlertDialog.Text>
          <Text>{text}</Text>
        </AlertDialog.Text>
      )}
      <AlertDialog.ConfirmButton>
        <TextButton
          onClick={() => {
            onClose();
            onConfirm?.();
          }}
        >
          <Text>{confirm ?? 'OK'}</Text>
        </TextButton>
      </AlertDialog.ConfirmButton>
      {confirm && (
        <AlertDialog.DismissButton>
          <TextButton onClick={onClose}>
            <Text>Cancel</Text>
          </TextButton>
        </AlertDialog.DismissButton>
      )}
    </AlertDialog>
  );
}
