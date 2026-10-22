import type { PostgrestError } from '@supabase/supabase-js';
import { useState } from 'react';
import { friendlyError } from '../lib/errors';
import type { Profile } from '../lib/session';
import { Button, ErrorText, Field } from './ui';

type Values = Pick<Profile, 'username' | 'display_name' | 'bio'>;

// Same rules as the database (supabase/migrations), checked here for quick feedback.
function validate({ username, display_name, bio }: Values) {
  if (!/^[a-z0-9_]{3,20}$/.test(username)) return 'Usernames are 3 to 20 letters, numbers or underscores.';
  if (display_name.length < 1 || display_name.length > 50) return 'Your name should be 1 to 50 characters.';
  if (bio.length > 280) return 'Your bio can be up to 280 characters.';
  return '';
}

export function ProfileForm({
  initial = { username: '', display_name: '', bio: '' },
  submitLabel,
  onSubmit,
}: {
  initial?: Values;
  submitLabel: string;
  onSubmit: (values: Values) => Promise<PostgrestError | null>;
}) {
  const [username, setUsername] = useState(initial.username);
  const [displayName, setDisplayName] = useState(initial.display_name);
  const [bio, setBio] = useState(initial.bio);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit() {
    const values = { username: username.trim().toLowerCase(), display_name: displayName.trim(), bio: bio.trim() };
    const invalid = validate(values);
    setError(invalid);
    if (invalid) return;
    setBusy(true);
    const dbError = await onSubmit(values);
    setBusy(false);
    setError(friendlyError(dbError));
  }

  return (
    <>
      <Field label="Name" value={displayName} onChangeText={setDisplayName} placeholder="What friends call you" />
      <Field
        label="Username"
        value={username}
        onChangeText={setUsername}
        autoCapitalize="none"
        autoCorrect={false}
        placeholder="e.g. sunny_day"
      />
      <Field label="About you" value={bio} onChangeText={setBio} multiline placeholder="Optional" />
      <ErrorText>{error}</ErrorText>
      <Button title={submitLabel} onPress={submit} busy={busy} />
    </>
  );
}
