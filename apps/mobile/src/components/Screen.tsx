import {
  Column,
  Host,
  Icon,
  IconButton,
  LazyColumn,
  Surface,
  Text,
  TopAppBar,
  useMaterialColors,
} from '@expo/ui/jetpack-compose';
import { fillMaxSize, fillMaxWidth, padding, weight } from '@expo/ui/jetpack-compose/modifiers';
import arrowBack from '@expo/material-symbols/arrow_back.xml';
import { useRouter } from 'expo-router';
import type { ReactNode } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

interface ScreenProps {
  title: string;
  /** Show a back button. */
  back?: boolean;
  actions?: ReactNode;
  /** The rows of the screen's list. */
  children: ReactNode;
  /** Drawn over the screen. */
  dialog?: ReactNode;
}

/** A Material screen: an app bar over a scrolling list. */
export function Screen({ title, back = false, actions, children, dialog }: ScreenProps) {
  const router = useRouter();
  const { bottom } = useSafeAreaInsets();
  return (
    <Host style={{ flex: 1 }}>
      <Surface modifiers={[fillMaxSize()]}>
        <Column modifiers={[fillMaxSize()]}>
          <TopAppBar modifiers={[fillMaxWidth()]}>
            {back && (
              <TopAppBar.NavigationIcon>
                <IconButton onClick={() => router.back()}>
                  <Icon source={arrowBack} contentDescription="Back" />
                </IconButton>
              </TopAppBar.NavigationIcon>
            )}
            <TopAppBar.Title>
              <Text style={{ typography: 'titleLarge' }} maxLines={1} overflow="ellipsis">
                {title}
              </Text>
            </TopAppBar.Title>
            {actions && <TopAppBar.Actions>{actions}</TopAppBar.Actions>}
          </TopAppBar>
          <LazyColumn modifiers={[fillMaxWidth(), weight(1)]} contentPadding={{ bottom: bottom + 24 }}>
            {children}
          </LazyColumn>
        </Column>
        {dialog}
      </Surface>
    </Host>
  );
}

/** The heading over a group of rows. */
export function SectionHeader({ children }: { children: string }) {
  const colors = useMaterialColors();
  return (
    <Text color={colors.primary} style={{ typography: 'titleSmall' }} modifiers={[padding(16, 24, 16, 8)]}>
      {children}
    </Text>
  );
}
