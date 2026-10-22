// A group you're in, as returned by list_groups().
export type Group = {
  id: number;
  name: string;
  owner_id: string;
  owner_name: string;
  member_count: number;
};
