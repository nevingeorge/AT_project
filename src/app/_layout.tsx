import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ActivityIndicator, View } from 'react-native';
import { Body, Button } from '../components/ui';
import { SessionProvider, useSession } from '../lib/session';
import { colors } from '../theme';

export default function RootLayout() {
  return (
    <SessionProvider>
      <StatusBar style="dark" />
      <RootNavigator />
    </SessionProvider>
  );
}

function RootNavigator() {
  const { isLoading, loadFailed, session, profile, refreshProfile } = useSession();

  if (isLoading) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16, backgroundColor: colors.background }}>
        {loadFailed ? (
          <>
            <Body>{"Couldn't connect. Check your internet and try again."}</Body>
            <Button title="Try again" onPress={refreshProfile} />
          </>
        ) : (
          <ActivityIndicator color={colors.ink} />
        )}
      </View>
    );
  }

  const signedIn = session !== null;
  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: colors.background },
        headerTintColor: colors.ink,
        headerShadowVisible: false,
        contentStyle: { backgroundColor: colors.background },
      }}>
      <Stack.Protected guard={!signedIn}>
        <Stack.Screen name="sign-in" options={{ title: 'Welcome' }} />
      </Stack.Protected>
      <Stack.Protected guard={signedIn && !profile}>
        <Stack.Screen name="create-profile" options={{ title: 'Your profile' }} />
      </Stack.Protected>
      <Stack.Protected guard={signedIn && !!profile && !profile.age_known}>
        <Stack.Screen name="age" options={{ title: 'Your age' }} />
      </Stack.Protected>
      <Stack.Protected guard={signedIn && !!profile?.age_known}>
        <Stack.Screen name="(app)" options={{ headerShown: false }} />
      </Stack.Protected>
    </Stack>
  );
}
