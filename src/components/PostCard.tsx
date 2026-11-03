import type { PropsWithChildren } from 'react';
import { useState } from 'react';
import { Image, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import type { Post } from '../lib/posts';
import { borderWidth, colors, fonts, radius } from '../theme';
import { DrawingView } from './Drawing';
import { Poll } from './Poll';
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
      {post.link_url ? <LinkBox url={post.link_url} /> : null}
      {post.poll_options ? <Poll postId={post.id} options={post.poll_options} /> : null}
      {children}
    </Card>
  );
}

function LinkBox({ url }: { url: string }) {
  return (
    <Pressable accessibilityRole="link" onPress={() => Linking.openURL(url)} style={styles.link}>
      <Body>{url.replace(/^https?:\/\/(www\.)?/i, '').split(/[/?#]/)[0]}</Body>
      <Text style={styles.url} numberOfLines={2}>
        {url}
      </Text>
    </Pressable>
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
  prompt: { fontSize: 15, fontFamily: fonts.heavy, color: colors.link },
  photo: { gap: 4 },
  link: { borderWidth, borderColor: colors.border, borderRadius: radius / 2, padding: 12, gap: 2 },
  url: { fontSize: 14, fontFamily: fonts.regular, color: colors.link, textDecorationLine: 'underline' },
  image: { width: '100%', borderRadius: radius / 2, borderWidth, borderColor: colors.border, backgroundColor: colors.background },
});
