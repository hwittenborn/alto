import { Column, Host, Icon, IconButton, Surface, Text, TopAppBar, useMaterialColors } from '@expo/ui/jetpack-compose';
import { fillMaxSize, fillMaxWidth, padding, verticalScroll, weight } from '@expo/ui/jetpack-compose/modifiers';
import arrowBack from '@expo/material-symbols/arrow_back.xml';
import { useRouter } from 'expo-router';
import type { ComponentProps, ReactNode } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

interface ScreenProps {
  title: string;
  /** Show a back button. */
  back?: boolean;
  actions?: ReactNode;
  /** The children fill the screen, instead of being rows in a list. */
  fill?: boolean;
  /** The rows of the screen's list. */
  children: ReactNode;
  /** Drawn over the screen. */
  dialog?: ReactNode;
}

/** A Material screen: an app bar over a scrolling list. */
export function Screen({ title, back = false, fill = false, actions, children, dialog }: ScreenProps) {
  const router = useRouter();
  const { bottom } = useSafeAreaInsets();
  return (
    <Host style={{ flex: 1 }}>
      <Surface modifiers={[fillMaxSize()]}>
        <Column modifiers={[fillMaxSize()]}>
          <TopAppBar modifiers={[fillMaxWidth()]}>
            {back && (
              <TopAppBar.NavigationIcon>
                <IconAction icon={arrowBack} label="Back" onClick={() => router.back()} />
              </TopAppBar.NavigationIcon>
            )}
            <TopAppBar.Title>
              <Text style={{ typography: 'titleLarge' }} maxLines={1} overflow="ellipsis">
                {title}
              </Text>
            </TopAppBar.Title>
            {actions && <TopAppBar.Actions>{actions}</TopAppBar.Actions>}
          </TopAppBar>
          {/* Not a LazyColumn: that makes all rows below one that comes or goes anew, and their icons blink. */}
          <Column
            modifiers={[
              fillMaxWidth(),
              weight(1),
              ...(fill ? [] : [verticalScroll()]),
              padding(0, 0, 0, fill ? bottom : bottom + 24),
            ]}
          >
            {children}
          </Column>
        </Column>
        {dialog}
      </Surface>
    </Host>
  );
}

/** A button that's only an icon. */
export function IconAction(props: { icon: ComponentProps<typeof Icon>['source']; label: string; onClick(): void }) {
  return (
    <IconButton onClick={props.onClick}>
      <Icon source={props.icon} contentDescription={props.label} />
    </IconButton>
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
