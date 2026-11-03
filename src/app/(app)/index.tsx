import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, FlatList, Pressable, StyleSheet, Text, View, type FlatListProps } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { PostCard } from '../../components/PostCard';
import { Body, Button, Card, Chip, ErrorText, Title } from '../../components/ui';
import { openChat, type Chat } from '../../lib/chats';
import { friendlyError } from '../../lib/errors';
import type { Group } from '../../lib/groups';
import { postKinds, promptsFor, signedPostUrls, type Post, type PostKind } from '../../lib/posts';
import { useSession } from '../../lib/session';
import { supabase } from '../../lib/supabase';
import { colors, fonts, spacing } from '../../theme';

// The one home screen: create a post, then chats with new messages, then the
// posts you haven't seen yet, then everything else.
export default function Home() {
  const { profile } = useSession();
  const [posts, setPosts] = useState<Post[] | null>(null);
  // Chats with messages you haven't read.
  const [newChats, setNewChats] = useState<Chat[]>([]);
  // Signed links for the posts' files, by path.
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [requests, setRequests] = useState(0);
  // Group invitations to you plus invites waiting on your approval.
  const [groupActions, setGroupActions] = useState(0);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const [unseen, connections, groups, invites, chats] = await Promise.all([
      supabase.rpc('unseen_posts'),
      supabase.rpc('list_connections'),
      supabase.rpc('list_groups'),
      supabase.rpc('my_group_invites'),
      supabase.rpc('list_chats'),
    ]);
    const failed = unseen.error ?? connections.error ?? groups.error ?? invites.error ?? chats.error;
    if (failed) {
      setError(friendlyError(failed));
      return;
    }
    setError('');
    setNewChats((chats.data as Chat[]).filter((c) => c.unread > 0));
    setPosts(unseen.data);
    setUrls(await signedPostUrls(unseen.data));
    setGroupActions(
      (groups.data as Group[]).reduce((n, g) => n + g.to_review, 0) +
        invites.data.filter((i: { accepted: boolean }) => !i.accepted).length,
    );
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
        <Body muted>Pick a prompt, or write whatever you like. Share it with all your connections or just one group.</Body>
        <View style={styles.chips}>
          {promptsFor(profile!.under_18).map((prompt) => (
            <Chip key={prompt} label={prompt} onPress={() => router.push({ pathname: '/new-post', params: { prompt } })} />
          ))}
          <Chip label="Write freely" onPress={() => router.push('/new-post')} />
        </View>
        <Body muted>Or share something else:</Body>
        <View style={styles.chips}>
          {(Object.keys(postKinds) as PostKind[])
            .filter((kind) => kind !== 'write')
            .map((kind) => (
              <Chip key={kind} label={postKinds[kind]} onPress={() => router.push({ pathname: '/new-post', params: { kind } })} />
            ))}
        </View>
      </Card>
      <NewMessages title="New messages" chats={newChats.filter((c) => !c.group_id)} />
      <NewMessages title="New group messages" chats={newChats.filter((c) => c.group_id)} />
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
      <Button
        title={groupActions > 0 ? `Groups (${groupActions} waiting for you)` : 'Groups'}
        variant="secondary"
        onPress={() => router.push('/groups')}
      />
      <Button title="All messages" variant="secondary" onPress={() => router.push('/messages')} />
      <Button title="About" variant="secondary" onPress={() => router.push('/about')} />
    </View>
  );

  return (
    <SafeAreaView style={styles.screen} edges={['bottom', 'left', 'right']}>
      <FlatList
        data={posts ?? []}
        keyExtractor={(p) => String(p.id)}
        renderItem={({ item }) => <PostCard post={item} urls={urls} />}
        ListHeaderComponent={header}
        ListFooterComponent={footer}
        contentContainerStyle={styles.content}
        viewabilityConfig={viewabilityConfig}
        onViewableItemsChanged={onViewableItemsChanged}
      />
    </SafeAreaView>
  );
}

function NewMessages({ title, chats }: { title: string; chats: Chat[] }) {
  if (chats.length === 0) return null;
  return (
    <Card>
      <Text style={styles.cardTitle}>{title}</Text>
      {chats.map((c) => (
        <Pressable key={c.group_id ?? c.other_id} accessibilityRole="button" onPress={() => openChat(c)}>
          {({ pressed }) => (
            <Body muted={pressed}>
              {c.name}: {c.unread} new {c.unread === 1 ? 'message' : 'messages'}
            </Body>
          )}
        </Pressable>
      ))}
    </Card>
  );
}

// A post counts as seen once at least half of it has been on screen for a
// second. FlatList doesn't allow this to change, so it's defined once.
const viewabilityConfig = { itemVisiblePercentThreshold: 50, minimumViewTime: 1000 };

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing, gap: spacing },
  section: { gap: spacing },
  cardTitle: { fontSize: 22, fontFamily: fonts.display, color: colors.ink },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  done: { fontSize: 20, fontFamily: fonts.display, color: colors.muted, textAlign: 'center', paddingVertical: spacing },
});
