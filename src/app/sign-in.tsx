import { useState } from 'react';
import { Body, Button, ErrorText, Field, Screen, Title } from '../components/ui';
import { friendlyError } from '../lib/errors';
import { supabase } from '../lib/supabase';

// Email-only sign-in with a one-time code. The same flow signs up new people.
export default function SignIn() {
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [codeSent, setCodeSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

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
        <Body>{"Enter your email and we'll send you a code to sign in. New here? This creates your account."}</Body>
        <Field
          label="Email"
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          autoComplete="email"
          keyboardType="email-address"
          placeholder="you@example.com"
        />
        <ErrorText>{error}</ErrorText>
        <Button title="Send code" onPress={sendCode} busy={busy} disabled={!email.includes('@')} />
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
