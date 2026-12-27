import { googleProjectSetupUrl, parseGoogleClientFile } from '@alto/core';
import { useAction, useAlto, useFolders, useRemote } from '@alto/react';
import { ListItem } from '@expo/ui';
import { Button, Text, TextButton } from '@expo/ui/jetpack-compose';
import { fillMaxWidth, padding } from '@expo/ui/jetpack-compose/modifiers';
import checkCircle from '@expo/material-symbols/check_circle.xml';
import { File } from 'expo-file-system';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ErrorDialog } from '../components/Dialog';
import { Intro } from '../components/Intro';
import { Loading } from '../components/Loading';
import { Screen } from '../components/Screen';
import { native } from '../native';

/** Making the Google Cloud project that a Google Drive account's requests count against. */
export default function GoogleSetup() {
  const { remote: name } = useLocalSearchParams<{ remote: string }>();
  const alto = useAlto();
  const router = useRouter();
  const remote = useRemote(name);
  const hasFolders = useFolders(name).length > 0;
  /** Only files downloaded after this are picked up: older ones may be for something else. */
  const [since, setSince] = useState<number | null>(null);
  const { run, busy, failure, clearFailure } = useAction(
    (text: string) => alto.setGoogleProject(name, text),
    () => {},
  );
  const use = async (text: string) => {
    // Don't try the same file again.
    if (!(await run(text))) setSince((time) => time && Date.now());
  };

  // Android pauses this while the browser is in front.
  useEffect(() => {
    if (since === null || busy) return;
    const timer = setInterval(async () => {
      const text = await native.readGoogleClientFile(since).catch(() => null);
      // It may not all be there yet.
      if (text !== null && parseGoogleClientFile(text)) void use(text);
    }, 1000);
    return () => clearInterval(timer);
  }, [since, busy]);

  if (!remote) return null;
  if (!remote.needsGoogleProject) {
    return (
      <Screen title={name} back fill>
        <Intro
          icon={checkCircle}
          title="You’re all set"
          text={hasFolders ? 'Your folders can sync again.' : 'You can now add folders to sync.'}
          action={{ label: 'Done', onClick: () => router.back() }}
        />
      </Screen>
    );
  }

  const openGoogle = () => {
    setSince(Date.now());
    native.openSignIn(googleProjectSetupUrl(remote.googleEmail));
  };
  const chooseFile = async () => {
    const { result } = await File.pickFileAsync({ mimeTypes: ['application/json'] });
    if (result) void use(await result.text());
  };
  const steps = [
    [
      'Tap Open Google below',
      `Use ${remote.googleEmail ?? 'the same Google account'}. If you’re asked to accept the Terms of Service, tick the box and tap Agree and continue.`,
    ],
    ['Tick the bottom box, then tap Continue', 'Ignore any free trial offers. You don’t need a credit card.'],
    ['Tap Download JSON', 'Then come back here. Alto does the rest.'],
  ];
  return (
    <Screen title={`Set up ${name}`} back dialog={<ErrorDialog error={failure} onClose={clearFailure} />}>
      <Text modifiers={[padding(16, 8, 16, 12)]}>
        Google Drive can slow down when lots of people use Alto. This step keeps Alto fast for you.
      </Text>
      {steps.map(([title, detail], i) => (
        <ListItem key={title} leading={<Text>{`${i + 1}`}</Text>} supportingText={detail}>
          {title}
        </ListItem>
      ))}
      <Button enabled={!busy} onClick={openGoogle} modifiers={[fillMaxWidth(), padding(16, 16, 16, 8)]}>
        <Text>{since === null ? 'Open Google' : 'Open Google again'}</Text>
      </Button>
      {(busy || since !== null) && (
        <Loading text={busy ? 'Checking with Google. This can take a minute…' : 'Waiting for the file from Google…'} />
      )}
      <TextButton enabled={!busy} onClick={() => void chooseFile()} modifiers={[padding(8, 0, 8, 0)]}>
        <Text>Choose the downloaded file</Text>
      </TextButton>
    </Screen>
  );
}
