/**
 * The account, as the screens see it.
 *
 * After any sign-in (and on each launch while signed in):
 *  - the points this device earned as a guest move into the account, and
 *  - the name settles: the account's name if it has one, otherwise the name
 *    you have been playing under is saved to the account.
 */

import { create } from 'zustand';
import {
  confirmWithApple,
  currentAccount,
  onAccountChange,
  restoreSession,
  saveAccountName,
  sendEmailCode,
  signInWith,
  signOut as authSignOut,
  verifyEmailCode,
  type Account,
  type Method,
  type Provider,
  type SignInResult,
} from '../lib/auth';
import { getIdentity, setDisplayName } from '../lib/identity';
import { claimGuestPoints, deleteAccountOnServer } from '../lib/supabaseTransport';

type AccountStore = {
  ready: boolean;
  account: Account | null;
  /** The button that is working, so it can say so. */
  busy: Method | 'delete' | null;
  error: string | null;
  /** Set after a code is sent, until it is used. */
  emailPending: string | null;
  /** Something to tell the person after their account is gone. */
  notice: string | null;

  hydrate: () => Promise<void>;
  signIn: (provider: Provider) => Promise<boolean>;
  sendCode: (email: string) => Promise<boolean>;
  verifyCode: (code: string) => Promise<boolean>;
  cancelEmail: () => void;
  rename: (name: string) => Promise<void>;
  signOut: () => Promise<void>;
  deleteAccount: () => Promise<boolean>;
};

let hydrated = false;

export const useAccount = create<AccountStore>((set, get) => {
  /** Shared ending of every way in. */
  async function settle(result: SignInResult): Promise<boolean> {
    if (!result.ok) {
      set({ busy: null, error: result.cancelled ? null : (result.error ?? 'Sign-in failed.') });
      return false;
    }
    await afterSignIn(result.account);
    set({ busy: null, error: null, emailPending: null, notice: null, account: currentAccount() });
    return true;
  }

  return {
    ready: false,
    account: null,
    busy: null,
    error: null,
    emailPending: null,
    notice: null,

    hydrate: async () => {
      if (hydrated) return;
      hydrated = true;
      onAccountChange((account) => set({ account }));
      const account = await restoreSession();
      // Back from a browser sign-in on the web, this is the first sight of
      // the new session — make sure the guest points follow it.
      if (account) await afterSignIn(account);
      set({ ready: true, account: currentAccount() });
    },

    signIn: async (provider) => {
      set({ busy: provider, error: null });
      return settle(await signInWith(provider));
    },

    sendCode: async (email) => {
      set({ busy: 'email', error: null });
      const sent = await sendEmailCode(email);
      if (!sent.ok) {
        set({ busy: null, error: sent.error });
        return false;
      }
      set({ busy: null, emailPending: email.trim().toLowerCase() });
      return true;
    },

    verifyCode: async (code) => {
      const email = get().emailPending;
      if (!email) return false;
      set({ busy: 'email', error: null });
      return settle(await verifyEmailCode(email, code));
    },

    cancelEmail: () => set({ emailPending: null, error: null }),

    rename: async (name) => {
      await setDisplayName(name);
      set({ account: currentAccount() });
    },

    signOut: async () => {
      await authSignOut();
      set({ account: null, error: null, notice: null });
    },

    deleteAccount: async () => {
      const account = get().account;
      set({ busy: 'delete', error: null, notice: null });
      // An Apple account on iPhone: Apple confirms first, so the server can end
      // Sign in with Apple as well. Backing out of the sheet keeps the account.
      // If Apple cannot be asked, deletion goes ahead regardless: it must
      // always work, and the notice below covers what is left.
      let appleCode: string | undefined;
      if (account?.apple) {
        const confirmed = await confirmWithApple();
        if ('cancelled' in confirmed) {
          set({ busy: null });
          return false;
        }
        if ('code' in confirmed) appleCode = confirmed.code;
      }
      const result = await deleteAccountOnServer(appleCode);
      if ('error' in result) {
        set({ busy: null, error: result.error });
        return false;
      }
      await authSignOut();
      set({
        busy: null,
        account: null,
        notice: account?.apple && !result.appleRevoked ? APPLE_LEFT_OVER : null,
      });
      return true;
    },
  };
});

/** When the server could not end Sign in with Apple, the person can. */
export const APPLE_LEFT_OVER =
  'Your account is deleted. To remove Mahj with Friends from your Apple ID as well, open Settings on your iPhone, tap your name, then Sign-In & Security › Sign in with Apple. On a computer, go to account.apple.com.';

async function afterSignIn(account: Account): Promise<void> {
  const identity = await getIdentity();

  // Safe to repeat: the server moves whatever the guest id holds and leaves
  // it empty, so a guest who signs out, plays on and signs back in brings
  // those points too. If the server is out of reach, the next launch retries.
  await claimGuestPoints(identity.playerId);

  if (account.name && identity.name === 'Player') await setDisplayName(account.name);
  else if (!account.name && identity.name !== 'Player') await saveAccountName(identity.name);
}
