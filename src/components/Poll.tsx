import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { friendlyError } from '../lib/errors';
import { supabase } from '../lib/supabase';
import { borderWidth, colors, fonts, radius } from '../theme';
import { Body, ErrorText } from './ui';

type Results = { counts: number[] | null; my_choice: number | null };

// Tap an option to vote, or to change your vote. Counts show once you've
// voted (or if it's your poll), never who voted for what.
export function Poll({ postId, options }: { postId: number; options: string[] }) {
  const [results, setResults] = useState<Results>({ counts: null, my_choice: null });
  const [error, setError] = useState('');

  useEffect(() => {
    supabase.rpc('poll_results', { poll: postId }).then(({ data, error }) => {
      if (error) setError(friendlyError(error));
      else if (data[0]) setResults(data[0]);
    });
  }, [postId]);

  async function vote(choice: number) {
    const { data, error } = await supabase.rpc('vote_in_poll', { poll: postId, choice });
    setError(friendlyError(error));
    if (!error) setResults(data[0]);
  }

  const total = results.counts?.reduce((a, b) => a + b, 0) ?? 0;
  return (
    <View style={styles.poll}>
      {options.map((option, i) => {
        const count = results.counts?.[i];
        return (
          <Pressable
            key={i}
            accessibilityRole="button"
            accessibilityState={{ selected: results.my_choice === i }}
            onPress={() => vote(i)}
            style={({ pressed }) => [
              styles.option,
              results.my_choice === i && styles.mine,
              pressed && { opacity: 0.6 },
            ]}>
            {/* How much of the vote this option has, as a bar behind it. */}
            {count !== undefined && total > 0 && <View style={[styles.bar, { width: `${(count / total) * 100}%` }]} />}
            <Text style={styles.label}>{option}</Text>
            {count !== undefined && <Text style={styles.label}>{count}</Text>}
          </Pressable>
        );
      })}
      {results.counts ? (
        <Body muted>{total === 1 ? '1 vote' : `${total} votes`}</Body>
      ) : (
        <Body muted>Vote to see the results.</Body>
      )}
      <ErrorText>{error}</ErrorText>
    </View>
  );
}

const styles = StyleSheet.create({
  poll: { gap: 8 },
  option: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    borderWidth,
    borderColor: colors.border,
    borderRadius: radius / 2,
    paddingVertical: 10,
    paddingHorizontal: 12,
    overflow: 'hidden',
    backgroundColor: colors.card,
  },
  mine: { borderColor: colors.link },
  bar: { position: 'absolute', left: 0, top: 0, bottom: 0, backgroundColor: colors.background },
  label: { fontSize: 16, fontFamily: fonts.regular, color: colors.ink },
});
