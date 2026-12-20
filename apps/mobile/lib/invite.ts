/**
 * Invite links: the way a table grows. One tap shares a link; opening it
 * drops a friend straight into the room.
 */

import { Platform, Share } from 'react-native';

/** Where the browser version lives, for links shared from the phone apps. */
const PUBLISHED_WEB_URL =
  process.env.EXPO_PUBLIC_WEB_URL ?? 'https://corybrown73.github.io/MahJong-APP';

/** The site's own address. In a browser this is read from the page itself. */
function webBase(): string {
  if (Platform.OS === 'web' && typeof document !== 'undefined') {
    // The manifest sits at the site root, wherever the site is served from,
    // so its resolved address gives the base path without hard-coding it.
    const manifest = document.querySelector('link[rel="manifest"]') as HTMLLinkElement | null;
    if (manifest?.href) return manifest.href.replace(/manifest\.json$/, '').replace(/\/$/, '');
    return window.location.origin;
  }
  return PUBLISHED_WEB_URL.replace(/\/$/, '');
}

/** Share the game itself, for anyone to try. */
export async function shareApp(): Promise<'shared' | 'copied' | 'failed'> {
  const url = `${webBase()}/`;
  const text = 'Come play mahjong with me — Mahj with Friends:';
  const message = `${text} ${url}`;
  try {
    if (Platform.OS === 'web') {
      const nav = typeof navigator !== 'undefined' ? navigator : undefined;
      if (nav?.share) {
        await nav.share({ title: 'Mahj with Friends', text: message, url });
        return 'shared';
      }
      if (nav?.clipboard) {
        await nav.clipboard.writeText(url);
        return 'copied';
      }
      return 'failed';
    }
    // Cancelling the share sheet is not sharing.
    const result = await Share.share(Platform.OS === 'ios' ? { message: text, url } : { message });
    return result.action === Share.sharedAction ? 'shared' : 'failed';
  } catch {
    return 'failed';
  }
}

export function inviteLink(code: string): string {
  return `${webBase()}/join?code=${encodeURIComponent(code)}`;
}

/**
 * Share the invite. A phone opens its share sheet; a desktop browser copies
 * the link. Resolves to what happened, so the button can say so.
 */
export async function shareInvite(code: string): Promise<'shared' | 'copied' | 'failed'> {
  const url = inviteLink(code);
  const text = `Pull up a chair — come play mahjong with me. Table ${code}:`;
  const message = `${text} ${url}`;
  try {
    if (Platform.OS === 'web') {
      const nav = typeof navigator !== 'undefined' ? navigator : undefined;
      if (nav?.share) {
        await nav.share({ title: 'Mahj with Friends', text: message, url });
        return 'shared';
      }
      if (nav?.clipboard) {
        await nav.clipboard.writeText(url);
        return 'copied';
      }
      return 'failed';
    }
    // Cancelling the share sheet is not sharing.
    const result = await Share.share(Platform.OS === 'ios' ? { message: text, url } : { message });
    return result.action === Share.sharedAction ? 'shared' : 'failed';
  } catch {
    return 'failed';
  }
}
