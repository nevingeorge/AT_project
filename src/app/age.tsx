import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Body, Button, ErrorText, Field, Screen, Title } from '../components/ui';
import { recordPhoneAgeRange } from '../lib/age';
import { friendlyError } from '../lib/errors';
import { useSession } from '../lib/session';
import { supabase } from '../lib/supabase';
import { spacing } from '../theme';

// The age check after sign-up. The phone's age range is used when it has
// one; otherwise you type your date of birth, once.
export default function Age() {
  const { refreshProfile } = useSession();
  const [askingPhone, setAskingPhone] = useState(true);
  const [month, setMonth] = useState('');
  const [day, setDay] = useState('');
  const [year, setYear] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [signingOut, setSigningOut] = useState(false);
  const [tooYoung, setTooYoung] = useState(false);

  useEffect(() => {
    recordPhoneAgeRange().then(({ recorded, error }) => {
      if (recorded) refreshProfile();
      else {
        setTooYoung(error?.message === 'too_young');
        setAskingPhone(false);
      }
    });
  }, [refreshProfile]);

  async function submit() {
    const date = `${year.padStart(4, '0')}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
    // Rejects impossible dates like February 31, which Date would roll over.
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || new Date(date).toISOString().slice(0, 10) !== date) {
      setError(friendlyError({ message: 'invalid_birth_date' }));
      return;
    }
    setBusy(true);
    const { error } = await supabase.rpc('record_birth_date', { birth: date });
    setBusy(false);
    setTooYoung(error?.message === 'too_young');
    setError(friendlyError(error));
    if (!error) refreshProfile();
  }

  const signOut = (
    <Button
      title="Sign out"
      variant="secondary"
      busy={signingOut}
      onPress={async () => {
        setSigningOut(true);
        await supabase.auth.signOut();
      }}
    />
  );

  if (askingPhone) {
    return (
      <Screen>
        <Title>Checking your age</Title>
        <Body muted>Your phone may ask to share your age range. We only see the range, never your birthday.</Body>
      </Screen>
    );
  }

  if (tooYoung) {
    return (
      <Screen>
        <Title>Sorry!</Title>
        <Body>You need to be at least 13 to use this app.</Body>
        {signOut}
      </Screen>
    );
  }

  return (
    <Screen>
      <Title>When were you born?</Title>
      <Body muted>
        You need to be at least 13. If you are under 18, you can have up to 150 connections instead of 250. Nobody else
        sees your age, and you can only set it once.
      </Body>
      <View style={styles.row}>
        <View style={styles.part}>
          <Field
            label="Month"
            value={month}
            onChangeText={setMonth}
            keyboardType="number-pad"
            maxLength={2}
            placeholder="MM"
          />
        </View>
        <View style={styles.part}>
          <Field
            label="Day"
            value={day}
            onChangeText={setDay}
            keyboardType="number-pad"
            maxLength={2}
            placeholder="DD"
          />
        </View>
        <View style={styles.year}>
          <Field
            label="Year"
            value={year}
            onChangeText={setYear}
            keyboardType="number-pad"
            maxLength={4}
            placeholder="YYYY"
          />
        </View>
      </View>
      <ErrorText>{error}</ErrorText>
      <Button title="Continue" onPress={submit} busy={busy} disabled={!month || !day || year.length !== 4} />
      {signOut}
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: spacing },
  part: { flex: 1 },
  year: { flex: 1.5 },
});
