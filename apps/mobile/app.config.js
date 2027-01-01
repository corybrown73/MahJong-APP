// Dynamic layer over app.json.
//
// Where the web build is served: at a domain root it needs no base path; on
// GitHub Pages it lives under /<repo-name>. Set EXPO_BASE_URL for that build.
//
// A store build must not ship half-switched-on: without the Supabase address
// and key, online tables and sign-in show "not set up in this build" — exactly
// the placeholder text App Review rejects (2.1). Store them as EAS environment
// variables for the production environment:
//   eas env:create --environment production --name EXPO_PUBLIC_SUPABASE_URL --value https://<ref>.supabase.co --visibility plaintext
//   eas env:create --environment production --name EXPO_PUBLIC_SUPABASE_ANON_KEY --value <anon key> --visibility plaintext
//   eas env:create --environment production --name EXPO_PUBLIC_SUPPORT_EMAIL --value <support address> --visibility plaintext
//   eas env:create --environment production --name EXPO_PUBLIC_REVENUECAT_IOS_KEY --value appl_... --visibility plaintext
//   eas env:create --environment production --name EXPO_PUBLIC_REVENUECAT_ANDROID_KEY --value goog_... --visibility plaintext
// and, unless all three are switched on in Supabase, the sign-in buttons to show:
//   eas env:create --environment production --name EXPO_PUBLIC_SIGN_IN_PROVIDERS --value apple,google --visibility plaintext
module.exports = ({ config }) => {
  // TestFlight builds for trying the app on your own phone. They may leave
  // out the server and store keys (solo play works, online play and the shop
  // say they aren't set up yet), but never ship pretend sign-in or purchases.
  if (process.env.EAS_BUILD_PROFILE === 'testflight') {
    if (process.env.EXPO_PUBLIC_DEV_AUTH === '1' || process.env.EXPO_PUBLIC_DEV_PURCHASES === '1') {
      throw new Error('TestFlight build stopped: turn off EXPO_PUBLIC_DEV_AUTH and EXPO_PUBLIC_DEV_PURCHASES.');
    }
  }
  if (process.env.EAS_BUILD_PROFILE === 'production') {
    // The support address is published on Help & safety (App Review 1.2).
    const missing = ['EXPO_PUBLIC_SUPABASE_URL', 'EXPO_PUBLIC_SUPABASE_ANON_KEY', 'EXPO_PUBLIC_SUPPORT_EMAIL'].filter(
      (name) => !process.env[name],
    );
    if (missing.length > 0) {
      throw new Error(
        `Production build stopped: ${missing.join(' and ')} not set. ` +
          'The store build would ship incomplete. See apps/mobile/app.config.js.',
      );
    }
    // App Store 4.8: an iPhone app offering Google or Facebook sign-in must
    // offer Sign in with Apple too.
    const providers = (process.env.EXPO_PUBLIC_SIGN_IN_PROVIDERS ?? 'apple,google,facebook')
      .split(',')
      .map((name) => name.trim().toLowerCase());
    const thirdParty = providers.includes('google') || providers.includes('facebook');
    if (process.env.EAS_BUILD_PLATFORM === 'ios' && thirdParty && !providers.includes('apple')) {
      throw new Error('Production build stopped: Google or Facebook sign-in needs Sign in with Apple too (App Store 4.8).');
    }
    if (process.env.EXPO_PUBLIC_DEV_AUTH === '1') {
      throw new Error('Production build stopped: EXPO_PUBLIC_DEV_AUTH turns on pretend sign-in.');
    }
    if (process.env.EXPO_PUBLIC_DEV_PURCHASES === '1') {
      throw new Error('Production build stopped: EXPO_PUBLIC_DEV_PURCHASES gives tile sets away.');
    }
    // Without its store key a phone build cannot sell tile sets, so every
    // Buy button would be dead — App Review 2.1 again.
    const storeKey = {
      ios: 'EXPO_PUBLIC_REVENUECAT_IOS_KEY',
      android: 'EXPO_PUBLIC_REVENUECAT_ANDROID_KEY',
    }[process.env.EAS_BUILD_PLATFORM ?? ''];
    if (storeKey && !process.env[storeKey]) {
      throw new Error(`Production build stopped: ${storeKey} not set. See docs/PURCHASES_SETUP.md.`);
    }
  }
  const baseUrl = process.env.EXPO_BASE_URL?.replace(/\/+$/, '') || undefined;
  return {
    ...config,
    experiments: { ...config.experiments, ...(baseUrl ? { baseUrl } : {}) },
  };
};
