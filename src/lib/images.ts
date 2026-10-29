import { File } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { supabase } from './supabase';

// Shrinks the photo (to keep storage small) and uploads it to your folder
// in a private bucket.
export async function uploadImage(bucket: string, userId: string, photo: { uri: string; width: number }) {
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
export async function signedUrls(bucket: string, paths: (string | null)[]): Promise<Record<string, string>> {
  const present = paths.filter((p): p is string => !!p);
  if (present.length === 0) return {};
  const { data } = await supabase.storage.from(bucket).createSignedUrls(present, 60 * 60);
  return Object.fromEntries((data ?? []).flatMap((d) => (d.path && d.signedUrl ? [[d.path, d.signedUrl]] : [])));
}
