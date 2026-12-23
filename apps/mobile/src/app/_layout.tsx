import { AltoProvider } from '@alto/react';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { createPreviewAlto } from '../preview-alto';

const alto = createPreviewAlto();

export default function RootLayout() {
  return (
    <AltoProvider client={alto}>
      <StatusBar style="auto" />
      <Stack screenOptions={{ headerShown: false }} />
    </AltoProvider>
  );
}
