import { useState } from 'react';
import { Body, Button, ErrorText, Field, Screen, Title } from '../components/ui';
import { friendlyError } from '../lib/errors';
import { supabase } from '../lib/supabase';

type Step = 'signIn' | 'signUp' | 'code';

// Sign in with email and password, or sign up with them and confirm the email
// with a one-time code. A code also signs existing accounts in, which is how
// you get back in if you forget your password (then set a new one on your
// profile).
export default function SignIn() {
  const [step, setStep] = useState<Step>('signIn');
  const [signingUp, setSigningUp] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // Runs an auth call; on success the session changes and the app moves on by
  // itself, unless onDone has a next step.
  async function run(call: () => Promise<{ error: { message?: string; code?: string } | null }>, onDone?: () => void) {
    setBusy(true);
    setError('');
    const { error } = await call();
    setBusy(false);
    if (error) setError(friendlyError(error));
    else onDone?.();
  }

  function go(next: Step) {
    setStep(next);
    setCode('');
    setError('');
  }

  const signIn = () => run(() => supabase.auth.signInWithPassword({ email: email.trim(), password }));

  const signUp = () =>
    run(
      () => supabase.auth.signUp({ email: email.trim(), password }),
      () => {
        setSigningUp(true);
        go('code');
      },
    );

  // Code sign-in is only for existing accounts: new ones sign up with a password.
  const sendCode = () =>
    run(
      () =>
        supabase.auth.signInWithOtp({
          email: email.trim(),
          options: { shouldCreateUser: false },
        }),
      () => {
        setSigningUp(false);
        go('code');
      },
    );

  const verifyCode = () =>
    run(() =>
      supabase.auth.verifyOtp({
        email: email.trim(),
        token: code.trim(),
        type: 'email',
      }),
    );

  const emailField = (
    <Field
      label="Email"
      value={email}
      onChangeText={setEmail}
      autoCapitalize="none"
      autoComplete="email"
      keyboardType="email-address"
      placeholder="you@example.com"
    />
  );
  const validEmail = email.includes('@');

  if (step === 'signIn') {
    return (
      <Screen>
        <Title>Hello!</Title>
        {emailField}
        <Field
          label="Password"
          value={password}
          onChangeText={setPassword}
          autoCapitalize="none"
          autoComplete="current-password"
          textContentType="password"
          secureTextEntry
        />
        <ErrorText>{error}</ErrorText>
        <Button title="Sign in" onPress={signIn} busy={busy} disabled={!validEmail || !password} />
        <Button
          title="Forgot password? Email me a code"
          variant="secondary"
          onPress={sendCode}
          busy={busy}
          disabled={!validEmail}
        />
        <Button title="New here? Create an account" variant="secondary" onPress={() => go('signUp')} />
      </Screen>
    );
  }

  if (step === 'signUp') {
    return (
      <Screen>
        <Title>Create your account</Title>
        <Body>{"Choose a password, then we'll email you a code to confirm it's you."}</Body>
        {emailField}
        <Field
          label="Password"
          value={password}
          onChangeText={setPassword}
          autoCapitalize="none"
          autoComplete="new-password"
          textContentType="newPassword"
          secureTextEntry
          placeholder="8+ characters: Aa, 1 and a symbol"
        />
        <ErrorText>{error}</ErrorText>
        <Button title="Create account" onPress={signUp} busy={busy} disabled={!validEmail || password.length < 8} />
        <Button title="I already have an account" variant="secondary" onPress={() => go('signIn')} />
      </Screen>
    );
  }

  return (
    <Screen>
      <Title>Check your email</Title>
      <Body>
        {signingUp
          ? `We sent a code to ${email.trim()}. If you already have an account, no code is sent: sign in instead.`
          : `We sent a code to ${email.trim()}.`}
      </Body>
      <Field
        label="Code"
        value={code}
        onChangeText={setCode}
        keyboardType="number-pad"
        autoComplete="one-time-code"
        placeholder="123456"
      />
      <ErrorText>{error}</ErrorText>
      <Button
        title={signingUp ? 'Confirm' : 'Sign in'}
        onPress={verifyCode}
        busy={busy}
        disabled={code.trim().length < 6}
      />
      <Button title="Back" variant="secondary" onPress={() => go(signingUp ? 'signUp' : 'signIn')} />
    </Screen>
  );
}
