import { AdwAlertDialog } from '@gtk-js/adwaita';
import { useEffect, useState } from 'react';
import { host } from '../ui';

const FEEDBACK_URL = 'https://github.com/hwittenborn/alto/issues/357';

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
      body="Alto for ARM64 is in beta, and hasn't been tested much on real devices yet. Please share how it works on yours, even if everything goes well."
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
