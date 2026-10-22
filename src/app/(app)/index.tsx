import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, FlatList, Pressable, StyleSheet, Text, View, type FlatListProps } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { PostCard } from '../../components/PostCard';
import { Body, Button, Card, ErrorText, Title } from '../../components/ui';
import { friendlyError } from '../../lib/errors';
import { prompts, signedImageUrls, type Post } from '../../lib/posts';
import { useSession } from '../../lib/session';
import { supabase } from '../../lib/supabase';
import { colors, radius, spacing } from '../../theme';

// The one home screen: create a post, then the posts you haven't seen yet,
// then everything else. Messages and groups come in later stages.
export default function Home() {
  const { profile } = useSession();
  const [posts, setPosts] = useState<Post[] | null>(null);
  const [imageUrls, setImageUrls] = useState<Record<string, string>>({});
  const [requests, setRequests] = useState(0);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const [unseen, connections] = await Promise.all([
      supabase.rpc('unseen_posts'),
      supabase.rpc('list_connections'),
    ]);
    if (unseen.error || connections.error) {
      setError(friendlyError(unseen.error ?? connections.error));
      return;
    }
    setError('');
    setPosts(unseen.data);
    setImageUrls(await signedImageUrls(unseen.data));
    setRequests(connections.data.filter((c: { status: string; incoming: boolean }) => c.status === 'pending' && c.incoming).length);
  }, []);

  // Reloading drops the posts you've seen since the last load.
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => state === 'active' && load());
    return () => sub.remove();
  }, [load]);

  const marked = useRef(new Set<number>());
  // FlatList doesn't allow this to change, hence no dependencies.
  const onViewableItemsChanged: FlatListProps<Post>['onViewableItemsChanged'] = useCallback(({ viewableItems }) => {
    const ids = viewableItems.map((v) => (v.item as Post).id).filter((id) => !marked.current.has(id));
    if (ids.length === 0) return;
    ids.forEach((id) => marked.current.add(id));
    supabase.rpc('mark_posts_seen', { post_ids: ids }).then(({ error }) => {
      if (error) ids.forEach((id) => marked.current.delete(id));
    });
  }, []);

  const header = (
    <View style={styles.section}>
      <Title>Hi, {profile!.display_name}!</Title>
      <Card>
        <Text style={styles.cardTitle}>Create a post</Text>
        <Body muted>Pick a prompt, or write whatever you like. It goes to all your connections.</Body>
        <View style={styles.chips}>
          {prompts.map((prompt) => (
            <Chip key={prompt} label={prompt} onPress={() => router.push({ pathname: '/new-post', params: { prompt } })} />
          ))}
          <Chip label="Write freely" onPress={() => router.push('/new-post')} />
        </View>
      </Card>
      <ErrorText>{error}</ErrorText>
    </View>
  );

  const footer = (
    <View style={styles.section}>
      {posts && <Text style={styles.done}>Nothing else to see here!</Text>}
      <Button
        title={requests > 0 ? `Connections (${requests} new ${requests === 1 ? 'request' : 'requests'})` : 'Add a connection'}
        variant="secondary"
        onPress={() => router.push('/connections')}
      />
      <Button title="About" variant="secondary" onPress={() => router.push('/about')} />
    </View>
  );

  return (
    <SafeAreaView style={styles.screen} edges={['bottom', 'left', 'right']}>
      <FlatList
        data={posts ?? []}
        keyExtractor={(p) => String(p.id)}
        renderItem={({ item }) => <PostCard post={item} imageUrl={item.image_path ? imageUrls[item.image_path] : undefined} />}
        ListHeaderComponent={header}
        ListFooterComponent={footer}
        contentContainerStyle={styles.content}
        viewabilityConfig={viewabilityConfig}
        onViewableItemsChanged={onViewableItemsChanged}
      />
    </SafeAreaView>
  );
}

// A post counts as seen once at least half of it has been on screen for a
// second. FlatList doesn't allow this to change, so it's defined once.
const viewabilityConfig = { itemVisiblePercentThreshold: 50, minimumViewTime: 1000 };

function Chip({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.chip, pressed && { opacity: 0.6 }]}>
      <Text style={styles.chipText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing, gap: spacing },
  section: { gap: spacing },
  cardTitle: { fontSize: 20, fontWeight: '800', color: colors.ink },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    borderWidth: 2,
    borderColor: colors.border,
    borderRadius: radius,
    backgroundColor: colors.background,
    paddingVertical: 8,
    paddingHorizontal: 12,
  },
  chipText: { fontSize: 15, color: colors.ink },
  done: { fontSize: 18, fontWeight: '700', color: colors.muted, textAlign: 'center', paddingVertical: spacing },
});
