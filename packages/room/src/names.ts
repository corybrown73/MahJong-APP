/**
 * Display names are the one thing a player writes that strangers read, so
 * the server tidies every one it is given: no control characters, no runs of
 * spaces, sixteen characters at most, and nothing on the blocked list.
 *
 * The lists are deliberately short, matched with look-alike characters
 * folded together (`sh1t`, `f.u.c.k`). Nothing that hides inside ordinary
 * names is matched loosely — "ass" would reject Cassandra — so the filter will
 * miss things; report and block at the table are the backstop.
 */

/** Blocked wherever they appear, even run into other letters. */
const BLOCKED = [
  'fuck',
  'shit',
  'nigger',
  'nigga',
  'faggot',
  'bitch',
  'whore',
  'asshole',
  'bastard',
  'retard',
  'hitler',
  'wetback',
  'tranny',
  'pussy',
];

/**
 * Blocked only as a word of their own, because they hide inside innocent
 * ones: Scunthorpe, therapist, Slutsky.
 */
const BLOCKED_WORDS = ['cunt', 'rapist', 'kike', 'chink', 'slut', 'porn'];

const LOOKALIKES: Record<string, string> = {
  '@': 'a',
  '4': 'a',
  '3': 'e',
  '1': 'i',
  '!': 'i',
  '|': 'i',
  '0': 'o',
  '5': 's',
  $: 's',
  '7': 't',
};

/** True if the name contains a blocked word, however it is spelled out. */
export function isOffensiveName(name: string): boolean {
  const fold = (text: string) =>
    text
      .toLowerCase()
      .replace(/[@4310!|5$7]/g, (c) => LOOKALIKES[c] ?? c)
      .replace(/[^a-z]/g, '');
  const whole = fold(name);
  if (BLOCKED.some((word) => whole.includes(word))) return true;
  // Words are what the spaces separate, so "c.u.n.t" is still one word.
  return name.split(/\s+/).some((word) => BLOCKED_WORDS.includes(fold(word)));
}

export const NAME_MAX = 16;

/** A name fit to show at a table, or the fallback if there is nothing left. */
export function cleanName(raw: unknown, fallback = 'Player'): string {
  if (typeof raw !== 'string') return fallback;
  const tidy = raw
    .normalize('NFKC')
    .replace(/\p{C}/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
  // Count characters, not UTF-16 units, so an emoji is never cut in half.
  const name = Array.from(tidy).slice(0, NAME_MAX).join('').trim();
  if (!name || isOffensiveName(name)) return fallback;
  return name;
}
