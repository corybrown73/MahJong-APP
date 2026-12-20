/**
 * Where a browser sign-in returns to on a phone (mahj://auth). On iOS the
 * sign-in sheet takes the redirect itself and this screen never shows; on
 * Android the link can reach the app too, so it must land somewhere real.
 */

import { Redirect } from 'expo-router';

export default function AuthReturn() {
  return <Redirect href="/account" />;
}
