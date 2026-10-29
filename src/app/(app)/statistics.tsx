import { Image, StyleSheet } from 'react-native';
import { InfoText } from '../../components/InfoText';
import { Screen } from '../../components/ui';
import { chartCaption, statisticsAfterChart, statisticsBeforeChart } from '../../content/statistics';
import { colors, radius } from '../../theme';

export default function Statistics() {
  return (
    <Screen>
      <InfoText markdown={statisticsBeforeChart} />
      <Image
        source={require('../../../assets/social-media-usage-chart.png')}
        style={styles.chart}
        accessibilityLabel="Line chart of the share of US adults who use each social media platform, 2012 to 2025"
      />
      <InfoText markdown={chartCaption} />
      <InfoText markdown={statisticsAfterChart} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  chart: {
    width: '100%',
    height: undefined,
    aspectRatio: 1250 / 864,
    borderRadius: radius,
    borderWidth: 2,
    borderColor: colors.border,
    backgroundColor: colors.card,
  },
});
