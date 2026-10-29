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
  // Up to 10 photos, each with a caption ('' for none).
  image_paths: string[];
  image_captions: string[];
  created_at: string;
};

// From the spec. Under-18 prompts may differ later.
export const prompts = [
  "What's on your mind?",
  "What's something interesting that happened today?",
  "What's something you're grateful about from the last week?",
  "What's something you're looking forward to?",
];

export const maxPhotos = 10;

const imageBucket = 'post-images';

export const uploadPostImage = (userId: string, photo: { uri: string; width: number }) =>
  uploadImage(imageBucket, userId, photo);

// Signed links for the photos in these posts, by path.
export const signedPostUrls = (posts: Post[]) => signedUrls(imageBucket, posts.flatMap((p) => p.image_paths));

// The database queues the post's files for deletion.
export async function deletePost(post: Post) {
  const { error } = await supabase.from('posts').delete().eq('id', post.id);
  if (error) throw error;
}
