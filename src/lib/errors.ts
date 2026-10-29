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
  group_full: 'Groups can have at most 30 people, counting people already invited.',
  not_connected: 'You can only invite your own connections.',
  only_owner_invites: 'Only the owner can invite people to this group.',
  already_invited: "They've already been invited.",
  invite_not_found: 'That invite is no longer there.',
  join_cap_reached: 'Joining would put someone over their connection limit.',
  already_in_group: "They're already in this group.",
  owner_cannot_leave: "You can't leave your own group, but you can delete it.",
};

export function friendlyError(error: { message?: string; code?: string } | null | undefined) {
  if (!error) return '';
  if (error.code === '23505') return 'That username is taken.';
  return messages[error.message ?? ''] ?? error.message ?? 'Something went wrong. Please try again.';
}
