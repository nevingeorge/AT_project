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

const add = (as: string, group: number, member: string) => rpc(as, 'add_group_member', [group, member]);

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
  const { rows } = await rpc<{ body: string; group_name: string | null }>(as, 'unseen_posts');
  return rows.map((r) => `${r.body}${r.group_name ? ` (${r.group_name})` : ''}`);
}

describe('groups', () => {
  it('everyone starts with Close friends and Family', async () => {
    const { rows } = await rpc<{ name: string; member_count: number }>(ana, 'list_groups');
    expect(rows).toMatchObject([
      { name: 'Close friends', member_count: 1 },
      { name: 'Family', member_count: 1 },
    ]);
  });

  it('only adds people who are connected to every member', async () => {
    await connect(ana, ben);
    await connect(ana, cat);
    const trip = await createGroup(ana);

    const addable = async () => (await rpc<{ username: string }>(ana, 'addable_connections', [trip])).rows.map((r) => r.username);
    expect(await addable()).toEqual(['ben', 'cat']);

    await add(ana, trip, ben);
    expect(await addable()).toEqual([]); // cat isn't connected to ben
    await expect(add(ana, trip, cat)).rejects.toThrow('not_connected_to_all');
    await expect(add(ana, trip, ben)).rejects.toThrow('already_in_group');

    await connect(ben, cat);
    await add(ana, trip, cat);
    expect(await members(ben, trip)).toEqual(['ana', 'ben', 'cat']);
  });

  it('caps groups at 30 people', async () => {
    const trip = await createGroup(ana);
    // 29 people besides ana, all connected to each other and to ana.
    const { rows } = await db.query<{ id: string }>(
      `with u as (insert into auth.users select from generate_series(1, 30) returning id)
       insert into public.profiles (id, username, display_name)
       select id, 'u' || substr(replace(id::text, '-', ''), 1, 19), 'x' from u returning id`,
    );
    const everyone = [ana, ...rows.map((r) => r.id)];
    await db.query(
      `insert into public.connections (requester_id, addressee_id, status)
       select a, b, 'accepted' from unnest($1::uuid[]) a, unnest($1::uuid[]) b where a < b`,
      [everyone],
    );
    for (const id of everyone.slice(1, 30)) await add(ana, trip, id);
    await expect(add(ana, trip, everyone[30])).rejects.toThrow('group_full');
  });

  it('only lets the owner add, remove, rename and delete', async () => {
    await connect(ana, ben);
    await connect(ana, cat);
    await connect(ben, cat);
    const trip = await createGroup(ana);
    await add(ana, trip, ben);

    await expect(add(ben, trip, cat)).rejects.toThrow('group_not_found');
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
