import { File } from 'expo-file-system';
import { signedUrls, uploadImage } from './images';
import { supabase } from './supabase';

// One line of a drawing, as an SVG path on a 1000x1000 canvas.
export type Stroke = { c: string; w: number; d: string };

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
  // Paths in the post-media bucket.
  video_path: string | null;
  audio_path: string | null;
  drawing: Stroke[] | null;
  link_url: string | null;
  // A poll's options; the body is its question.
  poll_options: string[] | null;
  created_at: string;
};

// The first four are from the spec; the rest are drafts for Nevin to
// reword (see SPEC_UPDATES.md).
const adultPrompts = [
  "What's on your mind?",
  "What's something interesting that happened today?",
  "What's something you're grateful about from the last week?",
  "What's something you're looking forward to?",
  'Recap a recent trip: where did you go, and what was the best part?',
  "What's something you made or worked on lately?",
  "What's a song, book or show you've been enjoying?",
  "What's something new you learned recently?",
  "Who's someone you're thankful for, and why?",
  'Share a photo from your week and the story behind it.',
];

// The spec asks for different prompts in under-18 mode. Drafts for Nevin to
// reword (see SPEC_UPDATES.md).
const under18Prompts = [
  "What's the best part of your week so far?",
  "What's something you made or worked on lately?",
  "What's a song, book or show you've been enjoying?",
  "What's something new you learned recently?",
  "What's something you're looking forward to?",
];

export function promptsFor(under18: boolean) {
  return under18 ? under18Prompts : adultPrompts;
}

// What you can make, as offered on home and in the new post screen.
export const postKinds = {
  write: 'Write',
  video: 'Short video',
  voice: 'Voice memo',
  drawing: 'Drawing',
  link: 'Link',
  poll: 'Poll',
};
export type PostKind = keyof typeof postKinds;

export const maxPhotos = 10;
export const maxPollOptions = 6;
// Limits for storage and cost, not addiction; see SPEC_UPDATES.md.
export const maxVideoSeconds = 60;
export const maxVideoBytes = 25 * 1024 * 1024;
export const maxVoiceMemoSeconds = 5 * 60;

const imageBucket = 'post-images';
const mediaBucket = 'post-media';

export const uploadPostImage = (userId: string, photo: { uri: string; width: number }) =>
  uploadImage(imageBucket, userId, photo);

// A web address as typed, or null if it isn't one. Adds https:// if it's
// left off.
export function linkFromInput(input: string) {
  const text = input.trim();
  const url = /^https?:\/\//i.test(text) ? text : `https://${text}`;
  return /^https?:\/\/[^\s/]+\.[^\s]+$/i.test(url) && url.length <= 2000 ? url : null;
}

// Uploads a video (mp4 or mov) or voice memo (m4a) to your folder.
export async function uploadPostMedia(userId: string, uri: string, contentType: string) {
  const extension = { 'video/quicktime': 'mov', 'video/mp4': 'mp4', 'audio/mp4': 'm4a' }[contentType];
  const path = `${userId}/${Date.now()}-${Math.random().toString(36).slice(2)}.${extension}`;
  const { error } = await supabase.storage
    .from(mediaBucket)
    .upload(path, await new File(uri).arrayBuffer(), { contentType });
  if (error) throw error;
  return path;
}

// Signed links for the files in these posts, by path.
export async function signedPostUrls(posts: Post[]) {
  const [images, media] = await Promise.all([
    signedUrls(imageBucket, posts.flatMap((p) => p.image_paths)),
    signedUrls(mediaBucket, posts.flatMap((p) => [p.video_path, p.audio_path])),
  ]);
  return { ...images, ...media };
}

// The database queues the post's files for deletion.
export async function deletePost(post: Post) {
  const { error } = await supabase.from('posts').delete().eq('id', post.id);
  if (error) throw error;
}
