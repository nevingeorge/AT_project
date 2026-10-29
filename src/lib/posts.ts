import { File } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { supabase } from './supabase';

export type Post = {
  id: number;
  // Missing for your own posts.
  display_name?: string;
  // The group it was posted to; null for posts to all connections.
  group_name?: string | null;
  prompt: string | null;
  body: string;
  image_path: string | null;
  created_at: string;
};

// From the spec.
const adultPrompts = [
  "What's on your mind?",
  "What's something interesting that happened today?",
  "What's something you're grateful about from the last week?",
  "What's something you're looking forward to?",
];

// The spec asks for different prompts in under-18 mode. Placeholders until
// Nevin writes the real ones.
const under18Prompts = [
  "What's the best part of your week so far?",
  "What's something you made or worked on recently?",
  "What's a song, book or show you'd tell a friend about?",
  "What's something you're looking forward to?",
];

export function promptsFor(under18: boolean) {
  return under18 ? under18Prompts : adultPrompts;
}

const bucket = 'post-images';

// Shrinks the photo (to keep storage small) and uploads it to your folder.
export async function uploadPostImage(userId: string, photo: { uri: string; width: number }) {
  const context = ImageManipulator.manipulate(photo.uri);
  if (photo.width > 1600) context.resize({ width: 1600 });
  const image = await context.renderAsync();
  const saved = await image.saveAsync({ compress: 0.7, format: SaveFormat.JPEG });
  const path = `${userId}/${Date.now()}-${Math.random().toString(36).slice(2)}.jpg`;
  const { error } = await supabase.storage
    .from(bucket)
    .upload(path, await new File(saved.uri).arrayBuffer(), { contentType: 'image/jpeg' });
  if (error) throw error;
  return path;
}

// Images are private, so they're shown through short-lived signed links.
export async function signedImageUrls(posts: Post[]) {
  const paths = posts.flatMap((p) => (p.image_path ? [p.image_path] : []));
  if (paths.length === 0) return {};
  const { data } = await supabase.storage.from(bucket).createSignedUrls(paths, 60 * 60);
  return Object.fromEntries((data ?? []).flatMap((d) => (d.path && d.signedUrl ? [[d.path, d.signedUrl]] : [])));
}

export async function deletePost(post: Post) {
  const { error } = await supabase.from('posts').delete().eq('id', post.id);
  if (error) throw error;
  if (post.image_path) await supabase.storage.from(bucket).remove([post.image_path]);
}
