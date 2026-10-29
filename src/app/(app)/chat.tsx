import * as ImagePicker from 'expo-image-picker';
import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useHeaderHeight } from 'expo-router/react-navigation';
import { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  FlatList,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Body, Button, ErrorText } from '../../components/ui';
import { deleteMessage, oneMonthAgo, signedChatImageUrls, uploadChatImage, type Message } from '../../lib/chats';
import { friendlyError } from '../../lib/errors';
import { useSession } from '../../lib/session';
import { supabase } from '../../lib/supabase';
import { colors, radius, spacing } from '../../theme';

// One chat, with a connection (?user=<id>) or a group (?group=<id>). Shows
// the last month of messages, newest at the bottom, and new ones as they
// arrive.
export default function ChatScreen() {
  const { profile } = useSession();
  const params = useLocalSearchParams<{ user?: string; group?: string; name: string }>();
  const otherId = params.user ?? null;
  const groupId = params.group ? Number(params.group) : null;
  const headerHeight = useHeaderHeight();
  const [messages, setMessages] = useState<Message[] | null>(null);
  const [showOlder, setShowOlder] = useState(false);
  const [imageUrls, setImageUrls] = useState<Record<string, string>>({});
  const [text, setText] = useState('');
  const [photo, setPhoto] = useState<{ uri: string; width: number; height: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc('chat_messages', {
      other_id: otherId,
      group_id: groupId,
      since: showOlder ? null : oneMonthAgo(),
    });
    if (error) {
      setError(friendlyError(error));
      return;
    }
    setImageUrls(await signedChatImageUrls(data));
    setMessages(data);
    if (data.length > 0) {
      await supabase.rpc('mark_chat_read', { other_id: otherId, group_id: groupId, up_to: data[data.length - 1].id });
    }
  }, [otherId, groupId, showOlder]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  // Reload when someone else sends a message here. Realtime only delivers
  // messages this person is allowed to see.
  useEffect(() => {
    const channel = supabase
      .channel(`chat:${groupId ?? otherId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'messages',
          filter: groupId ? `group_id=eq.${groupId}` : `recipient_id=eq.${profile!.id}`,
        },
        (payload) => {
          if (groupId || payload.new.sender_id === otherId) load();
        },
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [groupId, otherId, profile, load]);

  async function pickPhoto() {
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: 'images', quality: 1 });
    if (!result.canceled) setPhoto(result.assets[0]);
  }

  async function send() {
    setBusy(true);
    setError('');
    try {
      const imagePath = photo ? await uploadChatImage(profile!.id, photo) : null;
      const { error } = await supabase.from('messages').insert({
        sender_id: profile!.id,
        recipient_id: otherId,
        group_id: groupId,
        body: text.trim(),
        image_path: imagePath,
      });
      if (error) throw error;
      setText('');
      setPhoto(null);
      await load();
    } catch (e) {
      setError(friendlyError(e as { message?: string }));
    }
    setBusy(false);
  }

  function confirmDelete(message: Message) {
    Alert.alert('Delete this message?', 'It will be deleted for everyone in the chat.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await deleteMessage(message);
          } catch (e) {
            setError(friendlyError(e as { message?: string }));
          }
          await load();
        },
      },
    ]);
  }

  return (
    <SafeAreaView style={styles.screen} edges={['bottom', 'left', 'right']}>
      <Stack.Screen
        options={{
          title: params.name,
          headerRight: groupId
            ? () => (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => router.push({ pathname: '/group/[id]', params: { id: groupId } })}>
                  <Text style={styles.headerLink}>Group</Text>
                </Pressable>
              )
            : undefined,
        }}
      />
      <KeyboardAvoidingView
        style={styles.screen}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={headerHeight}>
        {/* Inverted, so the newest message sits at the bottom and the list starts there. */}
        <FlatList
          inverted
          data={messages ? [...messages].reverse() : []}
          keyExtractor={(m) => String(m.id)}
          contentContainerStyle={styles.list}
          renderItem={({ item }) => (
            <Bubble
              message={item}
              imageUrl={item.image_path ? imageUrls[item.image_path] : undefined}
              mine={item.sender_id === profile!.id}
              showName={!!groupId}
              onLongPress={confirmDelete}
            />
          )}
          // The footer of an inverted list is at the top.
          ListFooterComponent={
            messages ? (
              <View style={styles.top}>
                {!showOlder && (
                  <Button title="View older messages" variant="secondary" onPress={() => setShowOlder(true)} />
                )}
                {messages.length === 0 && (
                  <Body muted>{showOlder ? 'No messages yet.' : 'No messages in the last month.'}</Body>
                )}
              </View>
            ) : undefined
          }
        />
        <ErrorText>{error}</ErrorText>
        {photo && (
          <View style={styles.preview}>
            <Image source={{ uri: photo.uri }} style={styles.previewImage} />
            <Button title="Remove photo" variant="secondary" onPress={() => setPhoto(null)} />
          </View>
        )}
        <View style={styles.composer}>
          <Button title="Photo" variant="secondary" onPress={pickPhoto} />
          <TextInput
            style={styles.input}
            value={text}
            onChangeText={setText}
            placeholder="Write a message"
            placeholderTextColor={colors.muted}
            multiline
            maxLength={2000}
          />
          <Button title="Send" onPress={send} busy={busy} disabled={!text.trim() && !photo} />
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function Bubble({
  message,
  imageUrl,
  mine,
  showName,
  onLongPress,
}: {
  message: Message;
  imageUrl?: string;
  mine: boolean;
  showName: boolean;
  onLongPress: (m: Message) => void;
}) {
  const [aspectRatio, setAspectRatio] = useState(4 / 3);
  const when = new Date(message.created_at).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' });
  return (
    <Pressable
      onLongPress={mine ? () => onLongPress(message) : undefined}
      style={[styles.bubble, mine ? styles.mine : styles.theirs]}>
      {showName && !mine ? <Text style={styles.name}>{message.sender_name}</Text> : null}
      {imageUrl ? (
        <Image
          source={{ uri: imageUrl }}
          style={[styles.image, { aspectRatio }]}
          onLoad={(e) => setAspectRatio(e.nativeEvent.source.width / e.nativeEvent.source.height)}
        />
      ) : null}
      {message.body ? <Text style={[styles.body, mine && { color: colors.accentInk }]}>{message.body}</Text> : null}
      <Text style={[styles.when, mine && { color: colors.accentInk }]}>{when}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  list: { padding: spacing, gap: 8 },
  top: { gap: 8 },
  headerLink: { fontSize: 16, fontWeight: '700', color: colors.accent },
  bubble: { maxWidth: '80%', borderWidth: 2, borderColor: colors.border, borderRadius: radius, padding: 10, gap: 2 },
  mine: { alignSelf: 'flex-end', backgroundColor: colors.accent },
  theirs: { alignSelf: 'flex-start', backgroundColor: colors.card },
  image: { width: 240, borderRadius: radius / 2, backgroundColor: colors.background },
  preview: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: spacing },
  previewImage: { width: 64, height: 64, borderRadius: radius / 2 },
  name: { fontSize: 13, fontWeight: '700', color: colors.muted },
  body: { fontSize: 16, color: colors.ink, lineHeight: 22 },
  when: { fontSize: 12, color: colors.muted },
  composer: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, padding: spacing, paddingTop: 8 },
  input: {
    flex: 1,
    maxHeight: 120,
    backgroundColor: colors.card,
    borderColor: colors.border,
    borderWidth: 2,
    borderRadius: radius,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 16,
    color: colors.ink,
  },
});
