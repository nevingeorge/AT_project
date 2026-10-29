import { useState } from 'react';
import { Body, Button, ErrorText, Field, Screen, Title } from '../components/ui';
import { friendlyError } from '../lib/errors';
import { supabase } from '../lib/supabase';

// Sign in with email and password, or with a one-time email code. The code
// flow also signs up new people and is how you get back in if you forget your
// password (then set a new one on your profile).
export default function SignIn() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [codeSent, setCodeSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function signInWithPassword() {
    setBusy(true);
    setError('');
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    setBusy(false);
    if (error) setError(friendlyError(error));
  }

  async function sendCode() {
    setBusy(true);
    setError('');
    const { error } = await supabase.auth.signInWithOtp({ email: email.trim() });
    setBusy(false);
    if (error) setError(friendlyError(error));
    else setCodeSent(true);
  }

  async function verifyCode() {
    setBusy(true);
    setError('');
    const { error } = await supabase.auth.verifyOtp({ email: email.trim(), token: code.trim(), type: 'email' });
    setBusy(false);
    // On success the session changes and the app moves on by itself.
    if (error) setError(friendlyError(error));
  }

  if (!codeSent) {
    return (
      <Screen>
        <Title>Hello!</Title>
        <Body>{"Sign in with your password, or we'll email you a code. New here, or forgot your password? Use a code."}</Body>
        <Field
          label="Email"
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          autoComplete="email"
          keyboardType="email-address"
          placeholder="you@example.com"
        />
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
        <Button
          title="Sign in"
          onPress={signInWithPassword}
          busy={busy}
          disabled={!email.includes('@') || !password}
        />
        <Button
          title="Email me a code"
          variant="secondary"
          onPress={sendCode}
          busy={busy}
          disabled={!email.includes('@')}
        />
      </Screen>
    );
  }

  return (
    <Screen>
      <Title>Check your email</Title>
      <Body>We sent a code to {email.trim()}.</Body>
      <Field
        label="Code"
        value={code}
        onChangeText={setCode}
        keyboardType="number-pad"
        autoComplete="one-time-code"
        placeholder="123456"
      />
      <ErrorText>{error}</ErrorText>
      <Button title="Sign in" onPress={verifyCode} busy={busy} disabled={code.trim().length < 6} />
      <Button
        title="Use a different email"
        variant="secondary"
        onPress={() => {
          setCodeSent(false);
          setCode('');
          setError('');
        }}
      />
    </Screen>
  );
}
