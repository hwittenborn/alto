import { ListItem, Switch, Text } from '@expo/ui/jetpack-compose';
import { useState } from 'react';
import { Screen, SectionHeader } from '../components/Screen';

function SwitchRow(props: { title: string; subtitle?: string; value: boolean; onChange(value: boolean): void }) {
  return (
    <ListItem>
      <ListItem.HeadlineContent>
        <Text>{props.title}</Text>
      </ListItem.HeadlineContent>
      {props.subtitle && (
        <ListItem.SupportingContent>
          <Text>{props.subtitle}</Text>
        </ListItem.SupportingContent>
      )}
      <ListItem.TrailingContent>
        <Switch value={props.value} onCheckedChange={props.onChange} />
      </ListItem.TrailingContent>
    </ListItem>
  );
}

/** Not saved or acted on yet: that comes with background syncing. */
export default function Settings() {
  const [cellular, setCellular] = useState(false);
  const [charging, setCharging] = useState(false);
  const [boot, setBoot] = useState(true);
  return (
    <Screen title="Settings" back>
      <SectionHeader>When to sync</SectionHeader>
      <SwitchRow
        title="Use mobile data"
        subtitle="Otherwise, Alto only syncs on Wi-Fi"
        value={cellular}
        onChange={setCellular}
      />
      <SwitchRow title="Only while charging" value={charging} onChange={setCharging} />
      <SwitchRow title="Start when the phone starts" value={boot} onChange={setBoot} />
    </Screen>
  );
}
