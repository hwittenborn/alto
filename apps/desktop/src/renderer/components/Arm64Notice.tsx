import { AdwAlertDialog } from '@gtk-js/adwaita';
import { useEffect, useState } from 'react';
import { host } from '../ui';

const FEEDBACK_URL = 'https://github.com/hwittenborn/alto/discussions/364';

/** Shown once on ARM64, until those builds have been tested on real devices. */
export function Arm64Notice() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    void host.info().then((info) => setVisible(info.showArm64Notice));
  }, []);

  return (
    <AdwAlertDialog
      visible={visible}
      heading="ARM64 Beta"
      body="Alto for ARM64 is in beta, and hasn't been tested much on real devices yet. Feedback is welcome, whether it works well or not."
      responses={[
        { id: 'close', label: 'Close' },
        { id: 'feedback', label: 'Give Feedback', appearance: 'suggested' },
      ]}
      defaultResponse="feedback"
      closeResponse="close"
      onResponse={(id) => {
        setVisible(false);
        host.arm64NoticeShown();
        if (id === 'feedback') void host.openUrl(FEEDBACK_URL);
      }}
    />
  );
}
