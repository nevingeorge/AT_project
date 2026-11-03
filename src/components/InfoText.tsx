import { Linking, StyleSheet, Text, View } from 'react-native';
import { parseBlocks, type Span } from '../lib/markdown';
import { colors, fonts } from '../theme';

// Renders an info page's text (see src/lib/markdown.ts). Links open in the browser.
export function InfoText({ markdown }: { markdown: string }) {
  return parseBlocks(markdown).map((block, i) => {
    if (block.kind === 'heading') return <Text key={i} style={styles.heading}>{block.text}</Text>;
    if (block.kind === 'bullet') {
      return (
        <View key={i} style={styles.bullet}>
          <Text style={styles.body}>•</Text>
          <Spans spans={block.spans} />
        </View>
      );
    }
    return <Spans key={i} spans={block.spans} />;
  });
}

function Spans({ spans }: { spans: Span[] }) {
  return (
    <Text style={[styles.body, { flexShrink: 1 }]}>
      {spans.map((span, i) =>
        span.url ? (
          <Text key={i} style={styles.link} accessibilityRole="link" onPress={() => Linking.openURL(span.url!)}>
            {span.text}
          </Text>
        ) : (
          span.text
        ),
      )}
    </Text>
  );
}

const styles = StyleSheet.create({
  heading: { fontSize: 22, fontFamily: fonts.display, color: colors.ink, marginTop: 8 },
  body: { fontSize: 16, fontFamily: fonts.regular, color: colors.ink, lineHeight: 24 },
  link: { fontFamily: fonts.bold, color: colors.link, textDecorationLine: 'underline' },
  bullet: { flexDirection: 'row', gap: 8 },
});
