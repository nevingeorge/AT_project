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
  await db.query(
    "insert into public.connections (requester_id, addressee_id, status) values ($1, $2, 'accepted'), ($1, $3, 'accepted')",
    [ana, ben, cat],
  );
});
afterEach(() => db.close());

const rpc = <T = Record<string, unknown>>(as: string, fn: string, args: unknown[] = []) =>
  asUser(db, as, () =>
    db.query<T>(`select * from public.${fn}(${args.map((_, i) => `$${i + 1}`).join(', ')})`, args),
  );

// A group owned by Ana with Ben in it.
async function group() {
  const { rows } = await db.query<{ id: number }>("insert into public.groups (owner_id, name) values ($1, 'Trip') returning id", [
    ana,
  ]);
  await db.query('insert into public.group_members (group_id, member_id) values ($1, $2), ($1, $3)', [rows[0].id, ana, ben]);
  return rows[0].id;
}

// A message sent the given number of days ago.
async function sent(daysAgo: number, from: string, to: { user?: string; group?: number }) {
  await db.query(
    `insert into public.messages (sender_id, recipient_id, group_id, body, created_at)
     values ($1, $2, $3, $4, now() - $5 * interval '1 day')`,
    [from, to.user ?? null, to.group ?? null, `${daysAgo} days ago`, daysAgo],
  );
}

async function bodies() {
  const { rows } = await db.query<{ body: string }>('select body from public.messages order by id');
  return rows.map((r) => r.body);
}

const history = async (as: string, other: string | null, grp: number | null) =>
  (await rpc<{ keep_days: number | null; can_change: boolean }>(as, 'chat_history', [other, grp])).rows;

describe('chat history', () => {
  it('in a 1:1 chat, either person can change it, and shortening it deletes older messages', async () => {
    await sent(3, ana, { user: ben });
    await sent(0, ben, { user: ana });
    await sent(3, ana, { user: cat });
    expect(await history(ben, ana, null)).toEqual([{ keep_days: null, can_change: true }]);

    await rpc(ben, 'set_chat_history', [ana, null, 1]);
    expect(await history(ana, ben, null)).toEqual([{ keep_days: 1, can_change: true }]);
    // The Ana and Cat chat isn't touched.
    expect(await bodies()).toEqual(['0 days ago', '3 days ago']);

    await rpc(ana, 'set_chat_history', [ben, null, null]);
    expect(await history(ben, ana, null)).toEqual([{ keep_days: null, can_change: true }]);
  });

  it("can't be changed for a chat you're not in, or to other lengths", async () => {
    await expect(rpc(ben, 'set_chat_history', [cat, null, 7])).rejects.toThrow('not_allowed');
    expect(await history(ben, cat, null)).toEqual([]);
    await expect(rpc(ana, 'set_chat_history', [ben, null, 2])).rejects.toThrow('invalid_history');
  });

  it('in a group, only the owner can change it', async () => {
    const trip = await group();
    await sent(10, ben, { group: trip });
    await sent(2, ben, { group: trip });
    expect(await history(ben, null, trip)).toEqual([{ keep_days: null, can_change: false }]);
    await expect(rpc(ben, 'set_chat_history', [null, trip, 1])).rejects.toThrow('not_allowed');
    expect(await history(cat, null, trip)).toEqual([]);

    await rpc(ana, 'set_chat_history', [null, trip, 7]);
    expect(await history(ben, null, trip)).toEqual([{ keep_days: 7, can_change: false }]);
    expect(await bodies()).toEqual(['2 days ago']);
  });

  it('the scheduled cleanup deletes old messages in every chat, and only old ones', async () => {
    const trip = await group();
    await rpc(ana, 'set_chat_history', [ben, null, 30]);
    await rpc(ana, 'set_chat_history', [null, trip, 365]);
    await sent(40, ana, { user: ben });
    await sent(20, ana, { user: ben });
    await sent(400, ana, { group: trip });
    await sent(300, ana, { group: trip });
    await sent(1000, ana, { user: cat });
    await db.query('select public.delete_old_messages()');
    expect(await bodies()).toEqual(['20 days ago', '300 days ago', '1000 days ago']);
  });

  it("can't be run as cleanup by clients", async () => {
    await expect(rpc(ana, 'delete_old_messages')).rejects.toThrow('permission denied');
  });
});
