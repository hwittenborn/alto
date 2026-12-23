import Storage from 'expo-sqlite/kv-store';
import { useState } from 'react';
import { giveFeedback } from '../feedback';
import { Dialog } from './Dialog';

const SHOWN = 'beta-notice-shown';

/** Shown once, until Alto for Android is out of beta. */
export function BetaNotice() {
  const [visible, setVisible] = useState(() => Storage.getItemSync(SHOWN) === null);
  if (!visible) return null;
  return (
    <Dialog
      title="Android beta"
      text="Alto for Android is in beta, and hasn’t been tested much on different devices yet. Feedback is welcome, whether it works well or not."
      dismissLabel="Close"
      actions={[{ label: 'Give feedback', run: giveFeedback }]}
      onClose={() => {
        Storage.setItemSync(SHOWN, 'yes');
        setVisible(false);
      }}
    />
  );
}
