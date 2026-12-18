import { Redirect } from 'expo-router';

import { useAuth } from '@/auth/AuthProvider';

// The path `/` belongs to the journal, which isn't reachable until the user is signed in and unlocked, so the router can
// land here on opening (say, from a link Expo Go remembers). Send them to the screen their auth state allows instead.
export default function NotFound() {
  const { status } = useAuth();
  const href =
    status === 'signedOut'
      ? '/sign-in'
      : status === 'locked'
        ? '/unlock'
        : status === 'recoveryPhrase'
          ? '/recovery-phrase'
          : status === 'keyMissing'
            ? '/key-missing'
            : '/';
  return <Redirect href={href} />;
}
