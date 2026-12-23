import { AltoProvider } from '@alto/react';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { alto } from '../alto';
import { useUpdateCheck } from '../updates';

/** Opened from a notification, a page still has the home screen to go back to. */
export const unstable_settings = { anchor: 'index' };

export default function RootLayout() {
  useUpdateCheck();
  return (
    <AltoProvider client={alto}>
      <StatusBar style="auto" />
      <Stack screenOptions={{ headerShown: false }} />
    </AltoProvider>
  );
}
