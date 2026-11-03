import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';
import type { PGlite } from '@electric-sql/pglite';
import { asUser, createDb, createUser } from './db';

let db: PGlite;
let ana: string, ben: string, cat: string;
beforeEach(async () => {
  db = await createDb();
  ana = await createUser(db, 'ana');
  ben = await createUser(db, 'ben');
  cat = await createUser(db, 'cat');
});
afterEach(() => db.close());

async function connect(a: string, b: string) {
  await db.query("insert into public.connections (requester_id, addressee_id, status) values ($1, $2, 'accepted')", [
    a,
    b,
  ]);
}

const rpc = <T = Record<string, unknown>>(as: string, fn: string, args: unknown[] = []) =>
  asUser(db, as, () =>
    db.query<T>(`select * from public.${fn}(${args.map((_, i) => `$${i + 1}`).join(', ')})`, args),
  );

async function createGroup(as: string, name = 'Trip') {
  const { rows } = await rpc<{ create_group: number }>(as, 'create_group', [name]);
  return rows[0].create_group;
}

const invite = (as: string, group: number, invitee: string) => rpc(as, 'invite_to_group', [group, invitee]);

async function queue(as: string, group: number) {
  const { rows } = await rpc<{ invite_id: number; username: string; waiting_on: string[]; accepted: boolean }>(
    as,
    'list_group_invites',
    [group],
  );
  return rows;
}

async function myInvite(as: string) {
  const { rows } = await rpc<{ invite_id: number }>(as, 'my_group_invites');
  return rows[0].invite_id;
}

// The whole join flow: `as` invites, every member approves, the invitee accepts.
async function add(as: string, group: number, invitee: string) {
  await invite(as, group, invitee);
  const inviteId = await myInvite(invitee);
  const { rows } = await db.query<{ member_id: string }>('select member_id from public.group_members where group_id = $1', [
    group,
  ]);
  for (const m of rows) await rpc(m.member_id, 'review_group_invite', [inviteId, true]);
  await rpc(invitee, 'respond_to_group_invite', [inviteId, true]);
}

async function members(as: string, group: number) {
  const { rows } = await rpc<{ username: string }>(as, 'list_group_members', [group]);
  return rows.map((r) => r.username);
}

async function post(as: string, body: string, group: number | null) {
  await asUser(db, as, () =>
    db.query('insert into public.posts (author_id, body, group_id) values ($1, $2, $3)', [as, body, group]),
  );
}

async function unseen(as: string) {
  const { rows } = await rpc<{ unseen_posts: { body: string; group_name: string | null } }>(as, 'unseen_posts');
  return rows.map(({ unseen_posts: p }) => `${p.body}${p.group_name ? ` (${p.group_name})` : ''}`);
}

describe('groups', () => {
  it('everyone starts with Close friends and Family', async () => {
    const { rows } = await rpc<{ name: string; member_count: number }>(ana, 'list_groups');
    expect(rows).toMatchObject([
      { name: 'Close friends', member_count: 1 },
      { name: 'Family', member_count: 1 },
    ]);
  });

  it('joins once the invitee accepts and every member approves, connecting them with everyone', async () => {
    await connect(ana, ben);
    await connect(ben, cat);
    const trip = await createGroup(ana);
    await add(ana, trip, ben);

    // Ben invites Cat, who isn't connected to Ana yet.
    expect((await rpc<{ username: string }>(ben, 'invitable_connections', [trip])).rows.map((r) => r.username)).toEqual([
      'cat',
    ]);
    await invite(ben, trip, cat);
    await expect(invite(ben, trip, cat)).rejects.toThrow('already_invited');
    expect(await queue(ana, trip)).toMatchObject([{ username: 'cat', accepted: false, waiting_on: ['ana'] }]);

    const id = await myInvite(cat);
    await rpc(cat, 'respond_to_group_invite', [id, true]);
    expect(await members(ana, trip)).toEqual(['ana', 'ben']); // still waiting on Ana

    await rpc(ana, 'review_group_invite', [id, true]);
    expect(await members(ana, trip)).toEqual(['ana', 'ben', 'cat']);
    expect(await queue(ana, trip)).toEqual([]);
    const { rows } = await db.query('select * from public.connections where $1 in (requester_id, addressee_id)', [cat]);
    expect(rows).toHaveLength(2); // now connected to Ana as well
  });

  it('drops the invite if any member or the invitee says no', async () => {
    await connect(ana, ben);
    await connect(ana, cat);
    const trip = await createGroup(ana);
    await add(ana, trip, ben);

    await invite(ana, trip, cat);
    await rpc(ben, 'review_group_invite', [(await queue(ben, trip))[0].invite_id, false]);
    expect(await queue(ana, trip)).toEqual([]);

    await invite(ana, trip, cat);
    await rpc(cat, 'respond_to_group_invite', [await myInvite(cat), false]);
    expect(await queue(ana, trip)).toEqual([]);
    expect(await members(ana, trip)).toEqual(['ana', 'ben']);
  });

  it('finishes an invite when the last member it waited on leaves', async () => {
    await connect(ana, ben);
    await connect(ana, cat);
    const trip = await createGroup(ana);
    await add(ana, trip, ben);
    await invite(ana, trip, cat);
    await rpc(cat, 'respond_to_group_invite', [await myInvite(cat), true]);

    await rpc(ben, 'remove_group_member', [trip, ben]);
    expect(await members(ana, trip)).toEqual(['ana', 'cat']);
  });

  it('only lets you invite your own connections, and only the owner if the owner says so', async () => {
    await connect(ana, ben);
    await connect(ben, cat);
    const trip = await createGroup(ana);
    await expect(invite(ana, trip, cat)).rejects.toThrow('not_connected');
    await expect(invite(cat, trip, ben)).rejects.toThrow('group_not_found');
    await add(ana, trip, ben);

    await rpc(ana, 'set_group_invite_policy', [trip, 'owner']);
    await expect(invite(ben, trip, cat)).rejects.toThrow('only_owner_invites');
    await rpc(ben, 'set_group_invite_policy', [trip, 'everyone']); // not the owner: ignored
    await expect(invite(ben, trip, cat)).rejects.toThrow('only_owner_invites');
  });

  it("won't let joining push anyone past their connection cap", async () => {
    await connect(ana, ben);
    await connect(ana, cat);
    const trip = await createGroup(ana);
    await add(ana, trip, ben);
    // Cat has 249 more connections, 250 in all, so can't also connect with Ben.
    await db.query(
      `with u as (insert into auth.users select from generate_series(1, 249) returning id),
       p as (insert into public.profiles (id, username, display_name)
             select id, 'u' || substr(replace(id::text, '-', ''), 1, 19), 'x' from u returning id)
       insert into public.connections (requester_id, addressee_id, status) select $1, id, 'accepted' from p`,
      [cat],
    );
    await invite(ana, trip, cat);
    const id = await myInvite(cat);
    await rpc(cat, 'respond_to_group_invite', [id, true]);
    await expect(rpc(ben, 'review_group_invite', [id, true])).rejects.toThrow('join_cap_reached');
    expect(await members(ana, trip)).toEqual(['ana', 'ben']);
  });

  it('drops invites between people who remove each other', async () => {
    await connect(ana, ben);
    await connect(ana, cat);
    await connect(ben, cat);
    const trip = await createGroup(ana);
    await add(ana, trip, ben);
    await invite(ana, trip, cat);

    const { rows } = await db.query<{ id: number }>(
      'select id from public.connections where $1 in (requester_id, addressee_id) and $2 in (requester_id, addressee_id)',
      [ben, cat],
    );
    await rpc(ben, 'remove_connection', [rows[0].id]);
    expect(await queue(ana, trip)).toEqual([]);
  });

  it('caps groups at 30 people, counting pending invites', async () => {
    const trip = await createGroup(ana);
    const { rows } = await db.query<{ id: string }>(
      `with u as (insert into auth.users select from generate_series(1, 30) returning id)
       insert into public.profiles (id, username, display_name)
       select id, 'u' || substr(replace(id::text, '-', ''), 1, 19), 'x' from u returning id`,
    );
    const others = rows.map((r) => r.id);
    await db.query(
      `insert into public.connections (requester_id, addressee_id, status)
       select $1, b, 'accepted' from unnest($2::uuid[]) b`,
      [ana, others],
    );
    // 28 members besides Ana, plus one pending invite, makes 30.
    await db.query('insert into public.group_members (group_id, member_id) select $1, unnest($2::uuid[])', [
      trip,
      others.slice(0, 28),
    ]);
    await invite(ana, trip, others[28]);
    await expect(invite(ana, trip, others[29])).rejects.toThrow('group_full');
  });

  it('only lets the owner remove, rename and delete', async () => {
    await connect(ana, ben);
    await connect(ana, cat);
    await connect(ben, cat);
    const trip = await createGroup(ana);
    await add(ana, trip, ben);

    await expect(rpc(cat, 'remove_group_member', [trip, ben])).rejects.toThrow('group_not_found');
    await rpc(ben, 'rename_group', [trip, 'Mine']);
    await rpc(ben, 'delete_group', [trip]);
    expect((await rpc<{ name: string }>(ana, 'list_groups')).rows.map((r) => r.name)).toContain('Trip');

    await expect(rpc(ana, 'remove_group_member', [trip, ana])).rejects.toThrow('owner_cannot_leave');
    await rpc(ben, 'remove_group_member', [trip, ben]); // leaving is fine
    expect(await members(ana, trip)).toEqual(['ana']);
    expect(await members(ben, trip)).toEqual([]); // no longer visible
  });

  it("can't be read or written directly", async () => {
    await expect(asUser(db, ana, () => db.query('select * from public.groups'))).rejects.toThrow();
    await expect(asUser(db, ana, () => db.query('select * from public.group_members'))).rejects.toThrow();
  });

  it('removing a connection takes the remover out of shared groups, or the other person out of the remover’s', async () => {
    await connect(ana, ben);
    await connect(ana, cat);
    await connect(ben, cat);
    const anas = await createGroup(ana, 'Ana’s');
    await add(ana, anas, ben);
    await add(ana, anas, cat);

    // Ben removes Cat: Ben leaves Ana's group.
    const { rows } = await db.query<{ id: number }>(
      'select id from public.connections where $1 in (requester_id, addressee_id) and $2 in (requester_id, addressee_id)',
      [ben, cat],
    );
    await rpc(ben, 'remove_connection', [rows[0].id]);
    expect(await members(ana, anas)).toEqual(['ana', 'cat']);

    // Ana removes Cat from her connections: Cat leaves Ana's group.
    const anaCat = await db.query<{ id: number }>(
      'select id from public.connections where $1 in (requester_id, addressee_id) and $2 in (requester_id, addressee_id)',
      [ana, cat],
    );
    await rpc(ana, 'remove_connection', [anaCat.rows[0].id]);
    expect(await members(ana, anas)).toEqual(['ana']);
  });
});

describe('group posts', () => {
  let trip: number;
  beforeEach(async () => {
    await connect(ana, ben);
    await connect(ana, cat);
    trip = await createGroup(ana);
    await add(ana, trip, ben);
  });

  it('are only seen by members', async () => {
    await post(ana, 'to trip', trip);
    await post(ana, 'to all', null);
    expect(await unseen(ben)).toEqual(['to all', 'to trip (Trip)']);
    expect(await unseen(cat)).toEqual(['to all']);
    expect((await asUser(db, cat, () => db.query('select * from public.posts where group_id is not null'))).rows).toEqual([]);
  });

  it("aren't seen by people added later, or after leaving", async () => {
    await post(ana, 'before', trip);
    await connect(ben, cat);
    await add(ana, trip, cat);
    await post(ana, 'after', trip);
    expect(await unseen(cat)).toEqual(['after (Trip)']);

    await rpc(ana, 'remove_group_member', [trip, ben]);
    expect(await unseen(ben)).toEqual([]);
  });

  it('can only be made by members, and go when the group is deleted', async () => {
    await expect(post(cat, 'sneaky', trip)).rejects.toThrow();
    await post(ben, 'from ben', trip);
    expect(await unseen(ana)).toEqual(['from ben (Trip)']);

    await rpc(ana, 'delete_group', [trip]);
    expect((await db.query('select * from public.posts')).rows).toEqual([]);
  });
});
