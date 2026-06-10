import { ClerkProvider, SignedIn, SignedOut, useAuth, useClerk, useUser } from '@clerk/clerk-expo';
import { tokenCache } from '@clerk/clerk-expo/token-cache';
import { useState } from 'react';
import { SafeAreaView, StyleSheet, Text, View } from 'react-native';

import App from './App';
import { AuthScreen } from './components/AuthScreen';
import { OnboardingIntro } from './components/OnboardingIntro';

const publishableKey =
  process.env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY ?? process.env.CLERK_PUBLISHABLE_KEY;

function AuthedApp() {
  const { user } = useUser();
  const { getToken } = useAuth();
  const { signOut } = useClerk();
  const email = user?.primaryEmailAddress?.emailAddress ?? null;
  const handleSignOut = () => {
    signOut().catch((err) => {
      console.warn('[pulsecore] sign out failed', err);
    });
  };
  return <App clerkEmail={email} getToken={getToken} onSignOut={handleSignOut} />;
}

// Signed-out users first see the app explainer, then the sign-in screen.
function SignedOutFlow() {
  const [showAuth, setShowAuth] = useState(false);
  return (
    <SafeAreaView style={styles.flowShell}>
      {showAuth ? <AuthScreen /> : <OnboardingIntro onContinue={() => setShowAuth(true)} />}
    </SafeAreaView>
  );
}

function MissingClerkConfig() {
  return (
    <View style={styles.configShell}>
      <Text style={styles.configEyebrow}>PulseCore</Text>
      <Text style={styles.configTitle}>Clerk is not configured</Text>
      <Text style={styles.configBody}>
        Set EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY before running the mobile app.
      </Text>
    </View>
  );
}

export default function AppRoot() {
  if (!publishableKey) {
    return <MissingClerkConfig />;
  }

  return (
    <ClerkProvider publishableKey={publishableKey} tokenCache={tokenCache}>
      <SignedIn>
        <AuthedApp />
      </SignedIn>
      <SignedOut>
        <SignedOutFlow />
      </SignedOut>
    </ClerkProvider>
  );
}

const styles = StyleSheet.create({
  flowShell: { flex: 1, backgroundColor: '#f7f6f2' },
  configShell: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 24,
    backgroundColor: '#f7f6f2',
    gap: 12
  },
  configEyebrow: {
    color: '#a99bf0',
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 1.2,
    textTransform: 'uppercase'
  },
  configTitle: {
    color: '#1a1a1e',
    fontSize: 30,
    fontWeight: '800',
    lineHeight: 36
  },
  configBody: {
    color: '#5f5c57',
    fontSize: 17,
    lineHeight: 26
  }
});
