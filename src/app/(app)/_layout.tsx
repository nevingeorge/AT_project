import { router, Stack } from 'expo-router';
import { useEffect } from 'react';
import { Pressable, Text } from 'react-native';
import { registerForPush, useNotificationTaps } from '../../lib/notifications';
import { useSession } from '../../lib/session';
import { colors } from '../../theme';

export default function AppLayout() {
  useNotificationTaps();
  useEffect(() => {
    registerForPush();
  }, []);

  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: colors.background },
        headerTintColor: colors.ink,
        headerShadowVisible: false,
        contentStyle: { backgroundColor: colors.background },
      }}>
      <Stack.Screen name="index" options={{ title: 'Home', headerRight: () => <ProfileButton /> }} />
      <Stack.Screen name="new-post" options={{ title: 'New post', presentation: 'modal' }} />
      <Stack.Screen name="connections" options={{ title: 'Connections' }} />
      <Stack.Screen name="groups" options={{ title: 'Groups' }} />
      <Stack.Screen name="group/[id]" options={{ title: 'Group' }} />
      <Stack.Screen name="chat" options={{ title: 'Chat' }} />
      <Stack.Screen name="messages" options={{ title: 'Messages' }} />
      <Stack.Screen name="profile" options={{ title: 'Your profile' }} />
      <Stack.Screen name="my-posts" options={{ title: 'Your posts' }} />
      <Stack.Screen name="about" options={{ title: 'About' }} />
      <Stack.Screen name="add/[username]" options={{ title: 'Add connection' }} />
    </Stack>
  );
}

// The profile circle in the top right, as in the home screen sketch.
function ProfileButton() {
  const { profile } = useSession();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Your profile"
      onPress={() => router.push('/profile')}
      style={{
        width: 36,
        height: 36,
        borderRadius: 18,
        borderWidth: 2,
        borderColor: colors.border,
        backgroundColor: colors.accent,
        alignItems: 'center',
        justifyContent: 'center',
      }}>
      <Text style={{ color: colors.accentInk, fontWeight: '800', fontSize: 16 }}>
        {profile?.display_name.charAt(0).toUpperCase()}
      </Text>
    </Pressable>
  );
}
