import { Linking } from 'react-native';

/** Opens the discussion where people say how the beta works for them. */
export function giveFeedback(): void {
  void Linking.openURL('https://github.com/hwittenborn/alto/discussions/365');
}
