import * as ImagePicker from 'expo-image-picker';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Image, View } from 'react-native';
import { DrawingPad } from '../../components/Drawing';
import { VideoClip } from '../../components/PostMedia';
import { Body, Button, Chip, ErrorText, Field, Screen } from '../../components/ui';
import { VoiceRecorder } from '../../components/VoiceRecorder';
import { friendlyError } from '../../lib/errors';
import type { Group } from '../../lib/groups';
import {
  linkFromInput,
  maxPhotos,
  maxPollOptions,
  maxVideoBytes,
  maxVideoSeconds,
  postKinds,
  uploadPostImage,
  uploadPostMedia,
  type PostKind,
  type Stroke,
} from '../../lib/posts';
import { useSession } from '../../lib/session';
import { supabase } from '../../lib/supabase';
import { radius } from '../../theme';

type Photo = { uri: string; width: number; height: number; caption: string };
type Video = { uri: string; mimeType: string };

export default function NewPost() {
  const { profile } = useSession();
  const params = useLocalSearchParams<{ prompt?: string; kind?: PostKind }>();
  const prompt = params.prompt;
  const [kind, setKind] = useState<PostKind>(params.kind ?? 'write');
  const [body, setBody] = useState('');
  // Each kind keeps what you made, in case you switch back; only the chosen
  // kind's is posted.
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [video, setVideo] = useState<Video | null>(null);
  const [voiceMemo, setVoiceMemo] = useState<string | null>(null);
  const [drawing, setDrawing] = useState<Stroke[]>([]);
  const [link, setLink] = useState('');
  const [pollOptions, setPollOptions] = useState(['', '']);
  // The screen doesn't scroll while you draw.
  const [drawingNow, setDrawingNow] = useState(false);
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

  async function pickVideo() {
    setError('');
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: 'videos',
      // Lets you trim it to the limit on iOS.
      allowsEditing: true,
      videoMaxDuration: maxVideoSeconds,
      videoExportPreset: ImagePicker.VideoExportPreset.H264_1280x720,
    });
    if (result.canceled) return;
    const asset = result.assets[0];
    // A little leeway: trimming can land just past the limit.
    if ((asset.duration ?? 0) > (maxVideoSeconds + 1) * 1000) {
      setError(`Videos can be up to ${maxVideoSeconds} seconds. Trim it and try again.`);
    } else if ((asset.fileSize ?? 0) > maxVideoBytes) {
      setError('That video is too big (the limit is 25 MB). Try a shorter one.');
    } else {
      setVideo({ uri: asset.uri, mimeType: asset.mimeType === 'video/quicktime' ? 'video/quicktime' : 'video/mp4' });
    }
  }

  const updatePhoto = (index: number, change: Partial<Photo> | null) =>
    setPhotos(photos.flatMap((p, i) => (i !== index ? [p] : change ? [{ ...p, ...change }] : [])));

  function ready() {
    if (kind === 'video') return !!video;
    if (kind === 'voice') return !!voiceMemo;
    if (kind === 'drawing') return drawing.length > 0;
    if (kind === 'link') return !!link.trim();
    if (kind === 'poll') return !!body.trim() && pollOptions.filter((o) => o.trim()).length >= 2;
    return !!body.trim() || photos.length > 0;
  }

  async function submit() {
    setBusy(true);
    setError('');
    try {
      // A poll's question takes the place of the prompt.
      const post = {
        author_id: profile!.id,
        group_id: groupId,
        prompt: kind === 'poll' ? null : (prompt ?? null),
        body: body.trim(),
      };
      if (kind === 'write') {
        const imagePaths = await Promise.all(photos.map((p) => uploadPostImage(profile!.id, p)));
        Object.assign(post, { image_paths: imagePaths, image_captions: photos.map((p) => p.caption.trim()) });
      } else if (kind === 'video') {
        Object.assign(post, { video_path: await uploadPostMedia(profile!.id, video!.uri, video!.mimeType) });
      } else if (kind === 'voice') {
        Object.assign(post, { audio_path: await uploadPostMedia(profile!.id, voiceMemo!, 'audio/mp4') });
      } else if (kind === 'drawing') {
        Object.assign(post, { drawing });
      } else if (kind === 'link') {
        const url = linkFromInput(link);
        if (!url) throw new Error("That link doesn't look right. Check it and try again.");
        Object.assign(post, { link_url: url });
      } else if (kind === 'poll') {
        Object.assign(post, { poll_options: pollOptions.map((o) => o.trim()).filter(Boolean) });
      }
      const { error } = await supabase.from('posts').insert(post);
      if (error) throw error;
      router.back();
    } catch (e) {
      setError(friendlyError(e as { message?: string }));
      setBusy(false);
    }
  }

  return (
    <Screen scrollEnabled={!drawingNow}>
      {/* Swiping back from the screen edge would also take the touch from a stroke. */}
      <Stack.Screen options={{ gestureEnabled: kind !== 'drawing' }} />
      <Body muted>What are you sharing?</Body>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {(Object.keys(postKinds) as PostKind[]).map((k) => (
          <Chip key={k} label={postKinds[k]} selected={kind === k} onPress={() => setKind(k)} />
        ))}
      </View>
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
        label={
          kind === 'poll'
            ? 'Your question'
            : (prompt ?? (kind === 'write' ? 'Write anything' : 'Add some words (optional)'))
        }
        value={body}
        onChangeText={setBody}
        multiline
        maxLength={2000}
        placeholder={kind === 'poll' ? 'Ask a question' : "Share what's going on"}
        style={{ minHeight: 120, textAlignVertical: 'top' }}
      />
      {kind === 'write' && (
        <>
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
        </>
      )}
      {kind === 'video' && (
        <>
          {video && <VideoClip key={video.uri} uri={video.uri} />}
          <Button
            title={video ? 'Choose a different video' : `Choose a video (up to ${maxVideoSeconds} seconds)`}
            variant="secondary"
            onPress={pickVideo}
          />
        </>
      )}
      {kind === 'voice' && <VoiceRecorder uri={voiceMemo} onChange={setVoiceMemo} />}
      {kind === 'link' && (
        <Field
          label="Link"
          value={link}
          onChangeText={setLink}
          placeholder="https://"
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
        />
      )}
      {kind === 'poll' && (
        <>
          {pollOptions.map((option, i) => (
            <Field
              key={i}
              label={`Option ${i + 1}`}
              value={option}
              onChangeText={(text) => setPollOptions(pollOptions.map((o, j) => (j === i ? text : o)))}
              maxLength={100}
            />
          ))}
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {pollOptions.length < maxPollOptions && (
              <Button title="Add an option" variant="secondary" onPress={() => setPollOptions([...pollOptions, ''])} />
            )}
            {pollOptions.length > 2 && (
              <Button
                title="Remove the last option"
                variant="secondary"
                onPress={() => setPollOptions(pollOptions.slice(0, -1))}
              />
            )}
          </View>
        </>
      )}
      {kind === 'drawing' && <DrawingPad strokes={drawing} onChange={setDrawing} onDrawing={setDrawingNow} />}
      <ErrorText>{error}</ErrorText>
      <Button title="Post" onPress={submit} busy={busy} disabled={!ready()} />
    </Screen>
  );
}
