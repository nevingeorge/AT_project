import { router } from 'expo-router';
import { Body, Button, Screen, Title } from '../../components/ui';
import { useSession } from '../../lib/session';

// Placeholder home. The full single-page home screen (posts, messages,
// About) comes in a later stage.
export default function Home() {
  const { profile } = useSession();
  return (
    <Screen>
      <Title>Hi, {profile!.display_name}!</Title>
      <Body muted>{"Posts and messages are coming soon. For now, add the people you're close to."}</Body>
      <Button title="Connections" onPress={() => router.push('/connections')} />
      <Button title="Your profile" variant="secondary" onPress={() => router.push('/profile')} />
    </Screen>
  );
}
