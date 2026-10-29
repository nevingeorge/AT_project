import { router } from 'expo-router';

// A chat with one connection (other_id) or a group (group_id), as returned
// by list_chats().
export type Chat = {
  other_id: string | null;
  group_id: number | null;
  name: string;
  last_message_at: string | null;
  unread: number;
};

// A message, as returned by chat_messages().
export type Message = {
  id: number;
  sender_id: string;
  sender_name: string;
  body: string;
  created_at: string;
};

export function openChat(chat: Pick<Chat, 'other_id' | 'group_id' | 'name'>) {
  router.push({
    pathname: '/chat',
    params: chat.group_id ? { group: chat.group_id, name: chat.name } : { user: chat.other_id!, name: chat.name },
  });
}

// Chats show the last month of messages; older ones are behind a button.
export function oneMonthAgo() {
  const d = new Date();
  d.setMonth(d.getMonth() - 1);
  return d.toISOString();
}

// How long a chat keeps its messages, in days (null is forever).
export const historyOptions: { days: number | null; label: string }[] = [
  { days: 1, label: '1 day' },
  { days: 7, label: '1 week' },
  { days: 30, label: '1 month' },
  { days: 365, label: '1 year' },
  { days: null, label: 'Forever' },
];
