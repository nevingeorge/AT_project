import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert } from 'react-native';
import { PostCard } from '../../components/PostCard';
import { Body, Button, ErrorText, Screen } from '../../components/ui';
import { friendlyError } from '../../lib/errors';
import type { Group } from '../../lib/groups';
import { deletePost, signedImageUrls, type Post } from '../../lib/posts';
import { useSession } from '../../lib/session';
import { supabase } from '../../lib/supabase';

// Everything you've posted, so you can see it and delete it.
export default function MyPosts() {
  const { profile } = useSession();
  const [posts, setPosts] = useState<Post[] | null>(null);
  const [imageUrls, setImageUrls] = useState<Record<string, string>>({});
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const [list, groups] = await Promise.all([
      supabase
        .from('posts')
        .select('id, group_id, prompt, body, image_path, created_at')
        .eq('author_id', profile!.id)
        .order('created_at', { ascending: false }),
      supabase.rpc('list_groups'),
    ]);
    const failed = list.error ?? groups.error;
    setError(friendlyError(failed));
    if (failed) return;
    const groupNames = new Map((groups.data as Group[]).map((g) => [g.id, g.name]));
    const data = (list.data ?? []).map(({ group_id, ...post }) => ({
      ...post,
      group_name: group_id === null ? null : (groupNames.get(group_id) ?? 'A group you left'),
    }));
    setPosts(data);
    setImageUrls(await signedImageUrls(data));
  }, [profile]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  function confirmDelete(post: Post) {
    Alert.alert('Delete this post?', "It's removed for everyone, including the photo.", [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await deletePost(post);
          } catch (e) {
            setError(friendlyError(e as { message?: string }));
          }
          await load();
        },
      },
    ]);
  }

  return (
    <Screen>
      <ErrorText>{error}</ErrorText>
      {posts?.length === 0 && <Body muted>{"You haven't posted anything yet."}</Body>}
      {posts?.map((post) => (
        <PostCard key={post.id} post={post} imageUrl={post.image_path ? imageUrls[post.image_path] : undefined}>
          <Button title="Delete" variant="secondary" onPress={() => confirmDelete(post)} />
        </PostCard>
      ))}
    </Screen>
  );
}
