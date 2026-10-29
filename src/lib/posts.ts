import { signedUrls, uploadImage } from './images';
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

// From the spec. Under-18 prompts may differ later.
export const prompts = [
  "What's on your mind?",
  "What's something interesting that happened today?",
  "What's something you're grateful about from the last week?",
  "What's something you're looking forward to?",
];

const bucket = 'post-images';

export const uploadPostImage = (userId: string, photo: { uri: string; width: number }) =>
  uploadImage(bucket, userId, photo);

export const signedImageUrls = (posts: Post[]) => signedUrls(bucket, posts.map((p) => p.image_path));

export async function deletePost(post: Post) {
  const { error } = await supabase.from('posts').delete().eq('id', post.id);
  if (error) throw error;
  if (post.image_path) await supabase.storage.from(bucket).remove([post.image_path]);
}
