import { getProvider, type ProviderId } from '@alto/core';
import { Box, Icon, Image } from '@expo/ui/jetpack-compose';
import { background, clip, Shapes, size as sized } from '@expo/ui/jetpack-compose/modifiers';
import cloud from '@expo/material-symbols/cloud.xml';
import dropbox from '../../assets/providers/dropbox-light.png';
import googleDrive from '../../assets/providers/google-drive.png';
import jottacloud from '../../assets/providers/jottacloud.png';
import oneDrive from '../../assets/providers/microsoft-onedrive.png';
import nextcloud from '../../assets/providers/nextcloud.png';
import owncloud from '../../assets/providers/owncloud-light.png';
import protonDrive from '../../assets/providers/proton-drive.png';

/** By `iconSlug`. `scripts/render-logos.mjs` makes them, and says where they come from. */
const LOGOS: Record<string, typeof dropbox> = {
  'dropbox-light': dropbox,
  'google-drive': googleDrive,
  jottacloud,
  'microsoft-onedrive': oneDrive,
  nextcloud,
  'owncloud-light': owncloud,
  'proton-drive': protonDrive,
};

interface ProviderAvatarProps {
  provider: ProviderId | null;
  size?: number;
}

/** The provider's logo in a circle of its brand color, as on the desktop. */
export function ProviderAvatar({ provider, size = 40 }: ProviderAvatarProps) {
  const { color, iconSlug } = provider ? getProvider(provider) : { color: '77767B', iconSlug: undefined };
  const logo = iconSlug ? LOGOS[iconSlug] : undefined;
  const inner = [sized(size * 0.6, size * 0.6)];
  return (
    <Box contentAlignment="center" modifiers={[sized(size, size), clip(Shapes.Circle), background(`#${color}`)]}>
      {logo ? (
        <Image source={logo} contentDescription="" modifiers={inner} />
      ) : (
        <Icon source={cloud} tint="#FFFFFF" contentDescription="" modifiers={inner} />
      )}
    </Box>
  );
}
