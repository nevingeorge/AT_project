import type { PropsWithChildren } from 'react';
import { useState } from 'react';
import { Image, StyleSheet, Text } from 'react-native';
import type { Post } from '../lib/posts';
import { borderWidth, colors, fonts, radius } from '../theme';
import { Body, Card } from './ui';

export function PostCard({ post, imageUrl, children }: PropsWithChildren<{ post: Post; imageUrl?: string }>) {
  const [aspectRatio, setAspectRatio] = useState(4 / 3);
  const when = new Date(post.created_at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
  return (
    <Card>
      <Body muted>
        {post.display_name ? `${post.display_name} · ` : ''}
        {post.group_name ? `${post.group_name} · ` : ''}
        {when}
      </Body>
      {post.prompt ? <Text style={styles.prompt}>{post.prompt}</Text> : null}
      {post.body ? <Body>{post.body}</Body> : null}
      {imageUrl ? (
        <Image
          source={{ uri: imageUrl }}
          style={[styles.image, { aspectRatio }]}
          onLoad={(e) => setAspectRatio(e.nativeEvent.source.width / e.nativeEvent.source.height)}
        />
      ) : null}
      {children}
    </Card>
  );
}

const styles = StyleSheet.create({
  prompt: { fontSize: 15, fontFamily: fonts.heavy, color: colors.link },
  image: { width: '100%', borderRadius: radius / 2, borderWidth, borderColor: colors.border, backgroundColor: colors.background },
});
