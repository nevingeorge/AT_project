import * as ImagePicker from 'expo-image-picker';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Image, View } from 'react-native';
import { Body, Button, Chip, ErrorText, Field, Screen } from '../../components/ui';
import { friendlyError } from '../../lib/errors';
import type { Group } from '../../lib/groups';
import { maxPhotos, uploadPostImage } from '../../lib/posts';
import { useSession } from '../../lib/session';
import { supabase } from '../../lib/supabase';
import { radius } from '../../theme';

type Photo = { uri: string; width: number; height: number; caption: string };

export default function NewPost() {
  const { profile } = useSession();
  const { prompt } = useLocalSearchParams<{ prompt?: string }>();
  const [body, setBody] = useState('');
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [groups, setGroups] = useState<Group[]>([]);
  // null means all connections.
  const [groupId, setGroupId] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    supabase.rpc('list_groups').then(({ data, error }) => {
      if (error) setError(friendlyError(error));
      else setGroups(data);
    });
  }, []);

  async function pickPhotos() {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: 'images',
      quality: 1,
      allowsMultipleSelection: true,
      selectionLimit: maxPhotos - photos.length,
      orderedSelection: true,
    });
    if (!result.canceled) {
      const picked = result.assets.map((a) => ({ uri: a.uri, width: a.width, height: a.height, caption: '' }));
      setPhotos([...photos, ...picked].slice(0, maxPhotos));
    }
  }

  const updatePhoto = (index: number, change: Partial<Photo> | null) =>
    setPhotos(photos.flatMap((p, i) => (i !== index ? [p] : change ? [{ ...p, ...change }] : [])));

  async function submit() {
    setBusy(true);
    setError('');
    try {
      const imagePaths = await Promise.all(photos.map((p) => uploadPostImage(profile!.id, p)));
      const { error } = await supabase.from('posts').insert({
        author_id: profile!.id,
        group_id: groupId,
        prompt: prompt ?? null,
        body: body.trim(),
        image_paths: imagePaths,
        image_captions: photos.map((p) => p.caption.trim()),
      });
      if (error) throw error;
      router.back();
    } catch (e) {
      setError(friendlyError(e as { message?: string }));
      setBusy(false);
    }
  }

  return (
    <Screen>
      <Body muted>Who should see it? Each of them sees it once.</Body>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <Chip label="All connections" selected={groupId === null} onPress={() => setGroupId(null)} />
        {groups.map((g) => (
          <Chip
            key={g.id}
            label={`${g.name} (${g.member_count})`}
            selected={groupId === g.id}
            onPress={() => setGroupId(g.id)}
          />
        ))}
      </View>
      <Field
        label={prompt ?? 'Write anything'}
        value={body}
        onChangeText={setBody}
        multiline
        maxLength={2000}
        placeholder="Share what's going on"
        style={{ minHeight: 120, textAlignVertical: 'top' }}
      />
      {photos.map((photo, i) => (
        <View key={photo.uri} style={{ gap: 8 }}>
          <Image
            source={{ uri: photo.uri }}
            style={{ width: '100%', aspectRatio: photo.width / photo.height || 4 / 3, borderRadius: radius / 2 }}
          />
          <Field
            label={`Caption for photo ${i + 1} (optional)`}
            value={photo.caption}
            onChangeText={(caption) => updatePhoto(i, { caption })}
            maxLength={300}
          />
          <Button title="Remove photo" variant="secondary" onPress={() => updatePhoto(i, null)} />
        </View>
      ))}
      {photos.length < maxPhotos && (
        <Button title={photos.length ? 'Add more photos' : 'Add photos'} variant="secondary" onPress={pickPhotos} />
      )}
      <ErrorText>{error}</ErrorText>
      <Button title="Post" onPress={submit} busy={busy} disabled={!body.trim() && photos.length === 0} />
    </Screen>
  );
}
