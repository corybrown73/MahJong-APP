/**
 * Where the online services are. Set at build time; empty means offline-only.
 */

export const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL ?? '';
export const SUPABASE_ANON_KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '';
/**
 * A room server reached directly, bypassing Supabase — `pnpm room:dev` on a
 * laptop, or any host running the same handler. Handy for testing four seats
 * on one network before anything is deployed.
 */
export const ROOM_URL = process.env.EXPO_PUBLIC_ROOM_URL ?? '';
/**
 * Pretend sign-in for trying accounts on a laptop, against `DEV_AUTH=1 pnpm
 * room:dev`. Never set for a build anyone else will use.
 */
export const DEV_AUTH = process.env.EXPO_PUBLIC_DEV_AUTH === '1';
/**
 * Where players reach a person: shown on Help & safety. The App Store asks
 * apps with user-generated content to publish a way to get in touch (1.2).
 */
export const SUPPORT_EMAIL = process.env.EXPO_PUBLIC_SUPPORT_EMAIL ?? '';
/**
 * The sign-in buttons to show, comma-separated: only providers switched on in
 * Supabase, so no button leads to an error (App Review 2.1). Email codes are
 * always offered. All three by default.
 */
export const SIGN_IN_PROVIDERS: string[] = String(process.env.EXPO_PUBLIC_SIGN_IN_PROVIDERS ?? 'apple,google,facebook')
  .split(',')
  .map((name: string) => name.trim().toLowerCase())
  .filter(Boolean);
/**
 * The privacy policy (public/privacy.html), on the website. The stores link
 * to the same address. Override it once the site has its own domain.
 */
export const PRIVACY_URL =
  process.env.EXPO_PUBLIC_PRIVACY_URL ?? 'https://corybrown73.github.io/MahJong-APP/privacy.html';
/**
 * RevenueCat public SDK keys (Project settings → API keys), one per store.
 * Public by design: they can only read and make purchases for this app.
 */
export const REVENUECAT_IOS_KEY = process.env.EXPO_PUBLIC_REVENUECAT_IOS_KEY ?? '';
export const REVENUECAT_ANDROID_KEY = process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_KEY ?? '';
/**
 * A pretend store for trying the shop on a laptop: every purchase succeeds
 * at once and nothing is charged. Never set for a build anyone else will use.
 */
export const DEV_PURCHASES = process.env.EXPO_PUBLIC_DEV_PURCHASES === '1';
