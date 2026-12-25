import { ListItem } from '@expo/ui';
import { Switch } from '@expo/ui/jetpack-compose';
import { useAltoState } from '@alto/react';
import { useState } from 'react';
import { Linking } from 'react-native';
import { Screen, SectionHeader } from '../components/Screen';
import { native, type Settings } from '../native';
import { canUpdate, checkForUpdate, installUpdate, progressText, useUpdates, version } from '../updates';

/** Says what's known about new versions. Tapping it looks for one, or installs it. */
function UpdateRow() {
  const { update, checking, progress, error } = useUpdates();
  const [looked, setLooked] = useState(false);
  let text = 'Alto also does this by itself';
  if (progress !== null)
    text = progress < 1 ? `${progressText(progress)}: ${Math.floor(progress * 100)}%` : `${progressText(progress)}…`;
  else if (checking) text = 'Looking…';
  else if (error !== null) text = error;
  else if (update) text = `Alto ${update.version} is available. Tap to update.`;
  else if (looked) text = 'You have the latest version';
  const act = () => {
    if (update) return void installUpdate();
    setLooked(true);
    void checkForUpdate();
  };
  return (
    <ListItem supportingText={text} onPress={act}>
      Check for updates
    </ListItem>
  );
}

export default function SettingsPage() {
  const [settings, setSettings] = useState<Settings>(() => native.getSettings());
  const rcloneVersion = useAltoState((s) => s.rcloneVersion);
  const toggle = (name: keyof Settings) => (
    <Switch
      value={settings[name]}
      onCheckedChange={(value) => {
        setSettings((current) => ({ ...current, [name]: value }));
        native.setSetting(name, value);
      }}
    />
  );
  return (
    <Screen title="Settings" back>
      <SectionHeader>When to sync</SectionHeader>
      <ListItem supportingText="And metered Wi-Fi, like another phone’s hotspot" trailing={toggle('mobileData')}>
        Use mobile data
      </ListItem>
      {settings.mobileData && <ListItem trailing={toggle('roaming')}>Also while roaming</ListItem>}
      <ListItem trailing={toggle('onlyCharging')}>Only while charging</ListItem>
      <ListItem
        supportingText="And while Battery Saver is on, unless it’s plugged in"
        trailing={toggle('pauseOnLowBattery')}
      >
        Pause when the battery is low
      </ListItem>
      <ListItem trailing={toggle('startOnBoot')}>Start when the phone starts</ListItem>
      <SectionHeader>About</SectionHeader>
      <ListItem supportingText="In Android’s settings" onPress={() => void Linking.openSettings()}>
        Notifications and permissions
      </ListItem>
      {canUpdate && <UpdateRow />}
      <ListItem supportingText={`rclone ${rcloneVersion ?? 'isn’t running'}`}>{`Alto ${version}`}</ListItem>
    </Screen>
  );
}
