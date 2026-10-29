import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { useEffect } from 'react';
import { Platform } from 'react-native';
import { openChat } from './chats';
import { supabase } from './supabase';

// Push notifications are only sent for new chat messages (see
// supabase/migrations/20261029200000_push_notifications.sql). Each one's data
// says which chat it's for: { user, name } or { group, name }.

// The chat on screen, so a message there doesn't also pop up a notification.
let openChatKey: string | null = null;
export function setOpenChat(chat: { otherId: string | null; groupId: number | null } | null) {
  openChatKey = chat && (chat.groupId ? `group-${chat.groupId}` : `user-${chat.otherId}`);
}

function chatKey(data: Record<string, unknown> = {}) {
  return data.group ? `group-${data.group}` : `user-${data.user}`;
}

// No badge count on the app icon: unread counts are on the home screen.
Notifications.setNotificationHandler({
  handleNotification: async (notification) => {
    const show = chatKey(notification.request.content.data) !== openChatKey;
    return { shouldShowBanner: show, shouldShowList: show, shouldPlaySound: show, shouldSetBadge: false };
  },
});

let registeredToken: string | null = null;

// Asks permission (once; the system remembers the answer) and registers this
// device for the signed-in person's notifications.
export async function registerForPush() {
  if (Platform.OS === 'web') return;
  // Set by `eas init`; without it Expo can't issue a push token.
  const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
  if (!projectId) return;
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('default', {
      name: 'Messages',
      importance: AndroidImportance.DEFAULT,
    });
  }
  const { granted } = await Notifications.requestPermissionsAsync();
  if (!granted) return;
  try {
    const { data } = await Notifications.getExpoPushTokenAsync({ projectId });
    const { error } = await supabase.rpc('register_push_token', { token: data });
    if (!error) registeredToken = data;
  } catch (e) {
    // E.g. no push credentials yet. The app works without notifications.
    console.warn('Push notifications unavailable', e);
  }
}

// Stops notifications to this device. Call before signing out.
export async function unregisterForPush() {
  if (!registeredToken) return;
  await supabase.rpc('unregister_push_token', { token: registeredToken });
  registeredToken = null;
}

// Opens the chat when a notification is tapped, including one that launched
// the app.
export function useNotificationTaps() {
  useEffect(() => {
    function open(response: Notifications.NotificationResponse | null) {
      const data = response?.notification.request.content.data;
      if (!data) return;
      Notifications.clearLastNotificationResponse();
      openChat({
        other_id: (data.user as string) ?? null,
        group_id: (data.group as number) ?? null,
        name: String(data.name),
      });
    }
    open(Notifications.getLastNotificationResponse());
    const subscription = Notifications.addNotificationResponseReceivedListener(open);
    return () => subscription.remove();
  }, []);
}
