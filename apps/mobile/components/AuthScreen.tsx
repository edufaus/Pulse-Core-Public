import { useSignIn, useSignUp } from '@clerk/clerk-expo';
import { useState } from 'react';
import {
  ActivityIndicator,
  Keyboard,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View
} from 'react-native';

type Mode = 'signIn' | 'signUp';

export function AuthScreen({ disabledMessage }: { disabledMessage?: string } = {}) {
  const { signIn, setActive: setSignInActive, isLoaded: signInLoaded } = useSignIn();
  const { signUp, setActive: setSignUpActive, isLoaded: signUpLoaded } = useSignUp();

  const [mode, setMode] = useState<Mode>('signIn');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [pendingVerification, setPendingVerification] = useState(false);
  const [verificationMode, setVerificationMode] = useState<Mode>('signUp');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loaded = signInLoaded && signUpLoaded;
  const disabled = Boolean(disabledMessage);

  function readError(err: unknown): string {
    const anyErr = err as { errors?: Array<{ message?: string; longMessage?: string }> };
    return (
      anyErr?.errors?.[0]?.longMessage ??
      anyErr?.errors?.[0]?.message ??
      (err instanceof Error ? err.message : 'Something went wrong.')
    );
  }

  // Send an email verification code for sign-in (used for new-device / client-trust
  // verification). Returns true if a code was actually sent.
  async function sendSignInEmailCode(): Promise<boolean> {
    if (!signIn) return false;
    const factors = (signIn.supportedFirstFactors ?? []) as Array<{
      strategy: string;
      emailAddressId?: string;
    }>;
    const emailFactor = factors.find(
      (factor) => factor.strategy === 'email_code' && factor.emailAddressId
    );
    if (!emailFactor?.emailAddressId) {
      return false;
    }
    await signIn.prepareFirstFactor({
      strategy: 'email_code',
      emailAddressId: emailFactor.emailAddressId
    });
    return true;
  }

  async function handleSignIn() {
    if (!signIn) return;
    setBusy(true);
    setError(null);
    try {
      const attempt = await signIn.create({
        strategy: 'password',
        identifier: email.trim(),
        password
      });
      const status = attempt.status as string | null;
      if (status === 'complete') {
        await setSignInActive({ session: attempt.createdSessionId });
        return;
      }
      if (status === 'needs_new_password') {
        setError('This account needs a password reset before signing in.');
        return;
      }
      if (status === 'needs_identifier') {
        setError('Enter the email address for your account.');
        return;
      }
      // Any remaining state (new-device / client-trust verification, or an
      // unverified email) needs an emailed code. Actually send it via the real
      // first-factor API, then show the code screen.
      const sent = await sendSignInEmailCode();
      if (!sent) {
        setError(`Could not send a verification code (status: ${status}). Try again or create a new account.`);
        return;
      }
      setVerificationMode('signIn');
      setPendingVerification(true);
    } catch (err) {
      setError(readError(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleSignUp() {
    if (!signUp) return;
    setBusy(true);
    setError(null);
    try {
      await signUp.create({ emailAddress: email.trim(), password });
      await signUp.prepareEmailAddressVerification({ strategy: 'email_code' });
      setVerificationMode('signUp');
      setPendingVerification(true);
    } catch (err) {
      setError(readError(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleVerify() {
    setBusy(true);
    setError(null);
    try {
      if (verificationMode === 'signIn') {
        if (!signIn) return;
        const attempt = await signIn.attemptFirstFactor({
          strategy: 'email_code',
          code: code.trim()
        });
        if (attempt.status === 'complete') {
          await setSignInActive({ session: attempt.createdSessionId });
        } else {
          setError(`That code did not complete sign-in (${attempt.status}). Try again.`);
        }
        return;
      }

      if (!signUp) return;
      const attempt = await signUp.attemptEmailAddressVerification({ code: code.trim() });
      if (attempt.status === 'complete') {
        await setSignUpActive({ session: attempt.createdSessionId });
      } else {
        setError('That code did not verify. Try again.');
      }
    } catch (err) {
      setError(readError(err));
    } finally {
      setBusy(false);
    }
  }

  if (pendingVerification) {
    return (
      <Pressable onPress={Keyboard.dismiss} style={styles.shell}>
        <View style={styles.body}>
          <Text style={styles.eyebrow}>PulseCore</Text>
          <Text style={styles.heading}>
            {verificationMode === 'signIn' ? 'Verify this device' : 'Check your email'}
          </Text>
          <Text style={styles.lead}>We sent a 6-digit code to {email}. Enter it to finish.</Text>

          <TextInput
            value={code}
            onChangeText={setCode}
            keyboardType="number-pad"
            placeholder="123456"
            placeholderTextColor="#9a9690"
            style={styles.input}
          />
          {error ? <Text style={styles.error}>{error}</Text> : null}

          <Pressable
            disabled={busy}
            onPress={handleVerify}
            style={[styles.primaryButton, busy && styles.disabled]}
          >
            <Text style={styles.primaryButtonText}>{busy ? 'Verifying…' : 'Verify'}</Text>
          </Pressable>
          <Pressable
            onPress={() => {
              setPendingVerification(false);
              setCode('');
              setError(null);
            }}
          >
            <Text style={styles.linkText}>Use a different email</Text>
          </Pressable>
        </View>
      </Pressable>
    );
  }

  return (
    <Pressable onPress={Keyboard.dismiss} style={styles.shell}>
      <View style={styles.body}>
        <Text style={styles.eyebrow}>PulseCore</Text>
        <Text style={styles.heading}>{mode === 'signIn' ? 'Welcome back' : 'Create your account'}</Text>
        <Text style={styles.lead}>
          {mode === 'signIn'
            ? 'Sign in to create home screen widgets your agent can update.'
            : 'Create an account to save widgets and keep them tied to your Clerk login.'}
        </Text>

        {!loaded ? (
          <View style={styles.loadingRow}>
            <ActivityIndicator color="#a99bf0" />
            <Text style={styles.loadingText}>Loading…</Text>
          </View>
        ) : null}

        <Text style={styles.fieldLabel}>Email</Text>
        <TextInput
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="email-address"
          placeholder="you@example.com"
          placeholderTextColor="#9a9690"
          style={styles.input}
        />

        <Text style={styles.fieldLabel}>Password</Text>
        <TextInput
          value={password}
          onChangeText={setPassword}
          autoCapitalize="none"
          autoCorrect={false}
          secureTextEntry
          placeholder="••••••••"
          placeholderTextColor="#9a9690"
          style={styles.input}
        />

        {disabledMessage ? <Text style={styles.error}>{disabledMessage}</Text> : null}
        {error ? <Text style={styles.error}>{error}</Text> : null}

        <Pressable
          disabled={busy || !loaded || disabled}
          onPress={mode === 'signIn' ? handleSignIn : handleSignUp}
          style={[styles.primaryButton, (busy || !loaded || disabled) && styles.disabled]}
        >
          <Text style={styles.primaryButtonText}>
            {busy ? 'Please wait…' : mode === 'signIn' ? 'Sign in' : 'Sign up'}
          </Text>
        </Pressable>

        <Pressable
          onPress={() => {
            setMode(mode === 'signIn' ? 'signUp' : 'signIn');
            setError(null);
          }}
        >
          <Text style={styles.linkText}>
            {mode === 'signIn'
              ? "New here? Create an account"
              : 'Already have an account? Sign in'}
          </Text>
        </Pressable>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  shell: { flex: 1, paddingHorizontal: 24, backgroundColor: '#f7f6f2' },
  body: { flex: 1, justifyContent: 'center', gap: 14 },
  eyebrow: {
    color: '#a99bf0',
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 1.2,
    textTransform: 'uppercase'
  },
  heading: { color: '#1a1a1e', fontSize: 30, fontWeight: '800', lineHeight: 36 },
  lead: { color: '#5f5c57', fontSize: 17, lineHeight: 26, marginBottom: 6 },
  fieldLabel: {
    color: '#7a7670',
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.5
  },
  input: {
    backgroundColor: '#ffffff',
    borderColor: '#e0dbd2',
    borderWidth: 1,
    borderRadius: 12,
    color: '#1a1a1e',
    paddingHorizontal: 14,
    paddingVertical: 14,
    fontSize: 16
  },
  loadingRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  loadingText: { color: '#7a7670', fontSize: 15 },
  primaryButton: {
    minHeight: 52,
    borderRadius: 14,
    backgroundColor: '#1a1a1e',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 6
  },
  primaryButtonText: { color: '#f7f6f2', fontSize: 16, fontWeight: '800' },
  linkText: { color: '#a99bf0', fontSize: 15, fontWeight: '700', textAlign: 'center', marginTop: 6 },
  error: { color: '#b42318', fontSize: 14, lineHeight: 20 },
  disabled: { opacity: 0.5 }
});
