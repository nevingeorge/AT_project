// The database raises short codes (see supabase/migrations); turn them, and
// common auth errors, into text people can act on.
const messages: Record<string, string> = {
  user_not_found: "We couldn't find anyone with that username.",
  cannot_connect_to_self: "That's you!",
  already_exists: "You're already connected, or there's already a request between you.",
  cap_reached: "You've reached your connection limit. Remove a connection to add someone new.",
  other_cap_reached: 'They have reached their connection limit.',
  request_not_found: 'That request is no longer there.',
  no_profile: 'Finish setting up your profile first.',
  group_not_found: 'That group is no longer there, or only its owner can do that.',
  group_full: 'Groups can have at most 30 people.',
  not_connected_to_all: 'Everyone in a group has to be connected to everyone else in it.',
  already_in_group: "They're already in this group.",
  owner_cannot_leave: "You can't leave your own group, but you can delete it.",
};

export function friendlyError(error: { message?: string; code?: string } | null | undefined) {
  if (!error) return '';
  if (error.code === '23505') return 'That username is taken.';
  return messages[error.message ?? ''] ?? error.message ?? 'Something went wrong. Please try again.';
}
