import { Box, Button, Column, Icon, Text, TextButton, useMaterialColors } from '@expo/ui/jetpack-compose';
import {
  background,
  clip,
  fillMaxSize,
  fillMaxWidth,
  height,
  padding,
  Shapes,
  size,
} from '@expo/ui/jetpack-compose/modifiers';
import createNewFolder from '@expo/material-symbols/create_new_folder.xml';
import type { ComponentProps } from 'react';
import { native } from '../native';

interface IntroProps {
  icon: ComponentProps<typeof Icon>['source'];
  title: string;
  text: string;
  action: { label: string; onClick(): void };
  /** A quieter button under it. */
  other?: { label: string; onClick(): void };
}

/** One step of getting started, filling the screen. Goes in a `Screen` with `fill`. */
export function Intro({ icon, title, text, action, other }: IntroProps) {
  const colors = useMaterialColors();
  return (
    <Column
      verticalArrangement="center"
      horizontalAlignment="center"
      modifiers={[fillMaxSize(), padding(32, 0, 32, 48)]}
    >
      <Box
        contentAlignment="center"
        modifiers={[size(112, 112), clip(Shapes.Circle), background(colors.primaryContainer)]}
      >
        <Icon source={icon} tint={colors.onPrimaryContainer} contentDescription="" modifiers={[size(52, 52)]} />
      </Box>
      <Text
        color={colors.onSurface}
        style={{ typography: 'headlineSmall', textAlign: 'center' }}
        modifiers={[padding(0, 28, 0, 0)]}
      >
        {title}
      </Text>
      <Text
        color={colors.onSurfaceVariant}
        style={{ typography: 'bodyLarge', textAlign: 'center' }}
        modifiers={[padding(0, 12, 0, 28)]}
      >
        {text}
      </Text>
      <Button onClick={action.onClick} modifiers={[fillMaxWidth(), height(56)]}>
        <Text style={{ typography: 'titleMedium' }}>{action.label}</Text>
      </Button>
      {other && (
        <TextButton onClick={other.onClick} modifiers={[padding(0, 8, 0, 0)]}>
          <Text>{other.label}</Text>
        </TextButton>
      )}
    </Column>
  );
}

/** The step before all others: without access, folders look empty. */
export function filesIntro(icon: IntroProps['icon']): IntroProps {
  return {
    icon,
    title: 'Let Alto use your files',
    text: 'Alto reads and changes the folders you choose, to keep them the same as in your cloud. In the next screen, turn on “Allow access to manage all files”.',
    action: { label: 'Continue', onClick: () => native.requestFilesAccess() },
  };
}

export function folderIntro(remote: string, choose: () => void, other: IntroProps['other']): IntroProps {
  return {
    icon: createNewFolder,
    title: 'Choose a folder',
    text: `Pick a folder on this phone, and where it goes in ${remote}. Alto keeps the two the same.`,
    action: { label: 'Choose a folder', onClick: choose },
    other,
  };
}
