import { InfoText } from '../../components/InfoText';
import { Screen } from '../../components/ui';
import { societalIssues } from '../../content/societal-issues';

export default function SocietalIssues() {
  return (
    <Screen>
      <InfoText markdown={societalIssues} />
    </Screen>
  );
}
