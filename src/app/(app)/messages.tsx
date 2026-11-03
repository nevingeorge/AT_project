import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable } from 'react-native';
import { Body, Card, ErrorText, Screen } from '../../components/ui';
import { openChat, type Chat } from '../../lib/chats';
import { friendlyError } from '../../lib/errors';
import { supabase } from '../../lib/supabase';

// Every chat you can have: each connection and each of your groups, the
// most recent first. Home only shows the ones with new messages.
export default function Messages() {
  const [chats, setChats] = useState<Chat[]>([]);
  const [error, setError] = useState('');

  useFocusEffect(
    useCallback(() => {
      supabase.rpc('list_chats').then(({ data, error }) => {
        setError(friendlyError(error));
        if (!error) setChats(data);
      });
    }, []),
  );

  return (
    <Screen>
      <ErrorText>{error}</ErrorText>
      {chats.map((c) => (
        <Pressable key={c.group_id ?? c.other_id} accessibilityRole="button" onPress={() => openChat(c)}>
          <Card>
            <Body>
              {c.name}
              {c.group_id ? ' (group)' : ''}
            </Body>
            <Body muted>
              {c.last_message_at
                ? `Last message ${new Date(c.last_message_at).toLocaleDateString([], { dateStyle: 'medium' })}`
                : 'No messages yet'}
              {c.unread > 0 ? ` · ${c.unread} new` : ''}
            </Body>
          </Card>
        </Pressable>
      ))}
    </Screen>
  );
}
