import { router } from 'expo-router';
import { InfoText } from '../../components/InfoText';
import { Button, Screen } from '../../components/ui';
import { about } from '../../content/about';

export default function About() {
  return (
    <Screen>
      <InfoText markdown={about} />
      <Button title="Societal issues" variant="secondary" onPress={() => router.push('/societal-issues')} />
      <Button title="Statistics and Headlines" variant="secondary" onPress={() => router.push('/statistics')} />
    </Screen>
  );
}
