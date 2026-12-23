import type { ConfigContext, ExpoConfig } from 'expo/config';

/**
 * Whether Alto looks for new versions on GitHub and installs them. Builds for
 * app stores leave it out, along with the permissions it takes.
 */
const selfUpdate = process.env.ALTO_SELF_UPDATE === '1';
const UPDATE_PERMISSIONS = [
  'android.permission.REQUEST_INSTALL_PACKAGES',
  'android.permission.UPDATE_PACKAGES_WITHOUT_USER_ACTION',
];

/** app.json, plus the number Android compares to tell which of two versions is newer. */
export default ({ config }: ConfigContext): ExpoConfig => {
  const [major = 0, minor = 0, patch = 0] = (config.version ?? '').split('.').map((part) => Number.parseInt(part, 10));
  return {
    ...(config as ExpoConfig),
    extra: { ...config.extra, selfUpdate },
    android: {
      ...config.android,
      versionCode: major * 1_000_000 + minor * 1_000 + patch,
      permissions: [...(config.android?.permissions ?? []), ...(selfUpdate ? UPDATE_PERMISSIONS : [])],
    },
  };
};
