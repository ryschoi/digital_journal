import type { Session } from '@supabase/supabase-js';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { setActiveKey } from '../crypto/activeKey';
import {
  createKeyBundle,
  deriveCredentials,
  isKeyBundle,
  normalizeEmail,
  recoveryPhraseFromEntropy,
  unwrapWithPassword,
} from '../crypto/keys';
import { clearMasterKey, loadMasterKey, saveMasterKey } from '../crypto/keystore';
import { randomBytes } from '../crypto/random';
import { localStore } from '../db/localStore';
import { LOCAL_ONLY } from '../lib/localMode';
import { storedSession, supabase } from '../lib/supabase';
import { syncEngine } from '../sync/syncEngine';

/**
 * loading        restoring session from storage
 * signedOut      no account session
 * recoveryPhrase just signed up; showing the recovery phrase before continuing
 * locked         account session exists but the master key isn't on this device (e.g. a new browser tab)
 * keyMissing    local-only mode: entries are on this device but their key isn't (see `startFresh`); nothing is overwritten
 * ready          unlocked; entries can be read and written
 */
export type AuthStatus = 'loading' | 'signedOut' | 'recoveryPhrase' | 'locked' | 'keyMissing' | 'ready';

type PendingSignUp = { phrase: string; masterKey: Uint8Array };

type AuthContextValue = {
  status: AuthStatus;
  email: string | null;
  recoveryPhrase: string | null;
  signUp(email: string, password: string): Promise<void>;
  /** Returns whether the user still has to confirm their email before signing in. */
  acknowledgeRecoveryPhrase(): Promise<{ needsEmailConfirmation: boolean }>;
  signIn(email: string, password: string): Promise<void>;
  unlock(password: string): Promise<void>;
  signOut(): Promise<void>;
  /** Local-only mode, key missing: look for the key again (say, after restoring a backup). */
  retryKey(): Promise<void>;
  /** Local-only mode, key missing: gives up on the entries here, deletes them, and starts with a new key. */
  startFresh(): Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [initializing, setInitializing] = useState(true);
  const [session, setSession] = useState<Session | null>(null);
  const [unlocked, setUnlocked] = useState(false);
  const [pending, setPending] = useState<PendingSignUp | null>(null);
  const [keyMissing, setKeyMissing] = useState(false);

  const activate = useCallback(async (masterKey: Uint8Array) => {
    await saveMasterKey(masterKey);
    setActiveKey(masterKey);
    setUnlocked(true);
  }, []);

  // Local-only mode: no account, so reuse this device's key. A new key is only made when there's nothing it could be
  // mistaken for: if entries are here but the key isn't (or can't be read right now), it's never replaced, since that
  // would leave every entry unreadable for good.
  const openLocal = useCallback(async () => {
    let key: Uint8Array | null = null;
    let unreadable = false;
    try {
      key = await loadMasterKey();
    } catch {
      unreadable = true;
    }
    if (!key && (unreadable || (await localStore.listActiveStamps()).length > 0)) {
      setKeyMissing(true);
      return;
    }
    // Marks the local data as not belonging to an account, so a later real
    // sign-in clears it instead of syncing entries encrypted with this key.
    await localStore.setMeta('userId', 'local');
    await activate(key ?? randomBytes(32));
    setKeyMissing(false);
  }, [activate]);

  const retryKey = useCallback(() => openLocal(), [openLocal]);

  const startFresh = useCallback(async () => {
    await localStore.clear();
    await clearMasterKey();
    await openLocal();
  }, [openLocal]);

  useEffect(() => {
    let cancelled = false;
    if (LOCAL_ONLY) {
      (async () => {
        await openLocal();
        if (cancelled) return;
        setInitializing(false);
      })();
      return () => {
        cancelled = true;
      };
    }
    (async () => {
      // Opens on the session saved on this device rather than waiting for getSession, which renews an expired token
      // over the network first (see `storedSession`). If the renewal later fails for good, onAuthStateChange signs out.
      const saved = storedSession();
      const key = await loadMasterKey().catch(() => null);
      if (cancelled) return;
      if (saved) {
        setSession(saved);
        if (key) {
          setActiveKey(key);
          setUnlocked(true);
        }
        setInitializing(false);
      }
      const { data } = await supabase.auth.getSession();
      if (cancelled) return;
      setSession(data.session);
      if (!saved) {
        if (data.session && key) {
          setActiveKey(key);
          setUnlocked(true);
        }
        setInitializing(false);
      }
    })();
    const { data: sub } = supabase.auth.onAuthStateChange((_event, s) => setSession(s));
    return () => {
      cancelled = true;
      sub.subscription.unsubscribe();
    };
  }, [activate, openLocal]);

  const status: AuthStatus = initializing
    ? 'loading'
    : pending
      ? 'recoveryPhrase'
      : keyMissing
        ? 'keyMissing'
        : !session && !LOCAL_ONLY
          ? 'signedOut'
          : !unlocked
            ? 'locked'
            : 'ready';

  useEffect(() => {
    if (status !== 'ready' || LOCAL_ONLY) return;
    syncEngine.start();
    return () => syncEngine.stop();
  }, [status]);

  const signUp = useCallback(async (email: string, password: string) => {
    const { authPassword, kek } = await deriveCredentials(email, password);
    const masterKey = randomBytes(32);
    const recoveryEntropy = randomBytes(32);
    const keyBundle = createKeyBundle({ masterKey, kek, recoveryEntropy, nonces: [randomBytes(24), randomBytes(24)] });

    // The wrapped key bundle is stored in user metadata. It's encrypted, so the
    // server can't use it. Keeping it here (not in a table) means it's saved even
    // when email confirmation is required and there's no session yet.
    const { error } = await supabase.auth.signUp({
      email: normalizeEmail(email),
      password: authPassword,
      options: { data: { key_bundle: keyBundle } },
    });
    if (error) throw error;
    setPending({ phrase: recoveryPhraseFromEntropy(recoveryEntropy), masterKey });
  }, []);

  const acknowledgeRecoveryPhrase = useCallback(async () => {
    if (!pending) return { needsEmailConfirmation: false };
    const { data } = await supabase.auth.getSession();
    if (data.session) {
      await localStore.clear();
      await localStore.setMeta('userId', data.session.user.id);
      await activate(pending.masterKey);
    }
    setPending(null);
    return { needsEmailConfirmation: !data.session };
  }, [pending, activate]);

  const signIn = useCallback(
    async (email: string, password: string) => {
      const { authPassword, kek } = await deriveCredentials(email, password);
      const { data, error } = await supabase.auth.signInWithPassword({ email: normalizeEmail(email), password: authPassword });
      if (error) throw error;
      const bundle = data.user.user_metadata?.key_bundle;
      if (!isKeyBundle(bundle)) throw new Error('This account has no encryption keys.');
      // Sign-in from another account on this device: drop the previous user's local data.
      const lastUser = await localStore.getMeta('userId');
      if (lastUser && lastUser !== data.user.id) await localStore.clear();
      await localStore.setMeta('userId', data.user.id);
      await activate(unwrapWithPassword(bundle, kek));
    },
    [activate],
  );

  const unlock = useCallback(
    async (password: string) => {
      const user = session?.user;
      const bundle = user?.user_metadata?.key_bundle;
      if (!user?.email || !isKeyBundle(bundle)) throw new Error('Please sign in again.');
      // Works offline: the key bundle is cached in the stored session.
      const { kek } = await deriveCredentials(user.email, password);
      let masterKey: Uint8Array;
      try {
        masterKey = unwrapWithPassword(bundle, kek);
      } catch {
        throw new Error('Incorrect password.');
      }
      await activate(masterKey);
    },
    [session, activate],
  );

  const signOut = useCallback(async () => {
    syncEngine.stop();
    setActiveKey(null);
    setUnlocked(false);
    await clearMasterKey();
    await localStore.clear();
    await supabase.auth.signOut({ scope: 'local' });
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      email: session?.user.email ?? null,
      recoveryPhrase: pending?.phrase ?? null,
      signUp,
      acknowledgeRecoveryPhrase,
      signIn,
      unlock,
      signOut,
      retryKey,
      startFresh,
    }),
    [status, session, pending, signUp, acknowledgeRecoveryPhrase, signIn, unlock, signOut, retryKey, startFresh],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
