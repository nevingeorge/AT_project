import type { PropsWithChildren } from 'react';
import { useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import type { Post } from '../lib/posts';
import { colors, radius } from '../theme';
import { DrawingView } from './Drawing';
import { VideoClip, VoiceMemo } from './PostMedia';
import { Body, Card } from './ui';

// urls: signed links for the post's files, by path.
export function PostCard({ post, urls, children }: PropsWithChildren<{ post: Post; urls: Record<string, string> }>) {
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
      {post.image_paths.map((path, i) => (
        <View key={path} style={styles.photo}>
          {urls[path] ? <Photo uri={urls[path]} /> : null}
          {post.image_captions[i] ? <Body muted>{post.image_captions[i]}</Body> : null}
        </View>
      ))}
      {post.video_path && urls[post.video_path] ? <VideoClip uri={urls[post.video_path]} /> : null}
      {post.audio_path && urls[post.audio_path] ? <VoiceMemo uri={urls[post.audio_path]} /> : null}
      {post.drawing ? <DrawingView strokes={post.drawing} /> : null}
      {children}
    </Card>
  );
}

function Photo({ uri }: { uri: string }) {
  const [aspectRatio, setAspectRatio] = useState(4 / 3);
  return (
    <Image
      source={{ uri }}
      style={[styles.image, { aspectRatio }]}
      onLoad={(e) => setAspectRatio(e.nativeEvent.source.width / e.nativeEvent.source.height)}
    />
  );
}

const styles = StyleSheet.create({
  prompt: { fontSize: 15, fontWeight: '700', fontStyle: 'italic', color: colors.accent },
  photo: { gap: 4 },
  image: { width: '100%', borderRadius: radius / 2, backgroundColor: colors.background },
});
