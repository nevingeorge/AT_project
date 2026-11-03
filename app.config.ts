import type { ConfigContext, ExpoConfig } from 'expo/config';

// Apple only gives the age range entitlement to paid Apple Developer Program
// accounts, and a build that asks for it fails to sign on a free account. Set
// IOS_AGE_RANGE=1 when building with a paid account. Without it, iOS falls
// back to asking for a date of birth.
export default ({ config }: ConfigContext): ExpoConfig => ({
  ...(config as ExpoConfig),
  ios: {
    ...config.ios,
    ...(process.env.IOS_AGE_RANGE === '1' && {
      entitlements: {
        ...config.ios?.entitlements,
        'com.apple.developer.declared-age-range': true,
      },
    }),
  },
});
