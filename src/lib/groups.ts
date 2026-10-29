// A group you're in, as returned by list_groups().
export type Group = {
  id: number;
  name: string;
  owner_id: string;
  owner_name: string;
  member_count: number;
  // Who can invite people: any member, or only the owner.
  invite_policy: 'everyone' | 'owner';
  // Invites in the group's queue still waiting on your approval.
  to_review: number;
};
