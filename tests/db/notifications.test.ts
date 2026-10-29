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
  for (const [a, b] of [
    [ana, ben],
    [ana, cat],
    [ben, cat],
  ])
    await db.query("insert into public.connections (requester_id, addressee_id, status) values ($1, $2, 'accepted')", [a, b]);
});
afterEach(() => db.close());

const register = (as: string, token: string) =>
  asUser(db, as, () => db.query('select public.register_push_token($1)', [token]));

async function send(as: string, to: { user?: string; group?: number }, body: string) {
  await asUser(db, as, () =>
    db.query('insert into public.messages (sender_id, recipient_id, group_id, body) values ($1, $2, $3, $4)', [
      as,
      to.user ?? null,
      to.group ?? null,
      body,
    ]),
  );
}

type Note = { to: string; title: string; body: string; data: Record<string, unknown> };

// The notifications sent to Expo since the last call.
async function sent() {
  const { rows } = await db.query<{ body: Note[] }>('delete from net.requests returning body');
  return rows.flatMap((r) => r.body);
}

describe('push notifications', () => {
  it('go to the recipient of a 1:1 message, without the message text', async () => {
    await register(ana, 'ana-phone');
    await register(ben, 'ben-phone');
    await register(ben, 'ben-tablet');

    await send(ana, { user: ben }, 'secret plans');
    const notes = await sent();
    expect(notes.map((n) => n.to).sort()).toEqual(['ben-phone', 'ben-tablet']);
    expect(notes[0]).toMatchObject({ title: 'ana', body: 'Sent you a message', data: { user: ana, name: 'ana' } });
    expect(JSON.stringify(notes)).not.toContain('secret');
  });

  it('go to every group member but the sender', async () => {
    const { rows } = await db.query<{ id: number }>("insert into public.groups (owner_id, name) values ($1, 'Trip') returning id", [ana]);
    const trip = rows[0].id;
    for (const m of [ana, ben]) await db.query('insert into public.group_members (group_id, member_id) values ($1, $2)', [trip, m]);
    for (const [u, t] of [
      [ana, 'ana-phone'],
      [ben, 'ben-phone'],
      [cat, 'cat-phone'],
    ])
      await register(u, t);

    await send(ana, { group: trip }, 'hi all');
    expect(await sent()).toMatchObject([
      { to: 'ben-phone', title: 'Trip', body: 'ana sent a message', data: { group: trip, name: 'Trip' } },
    ]);
  });

  it('follow a device to whoever signed in on it last, and stop after sign-out', async () => {
    await register(ben, 'shared-phone');
    await register(cat, 'shared-phone');
    await send(ana, { user: ben }, 'hi');
    expect(await sent()).toEqual([]);

    // Ben can't unregister a device that's now Cat's.
    await asUser(db, ben, () => db.query('select public.unregister_push_token($1)', ['shared-phone']));
    await send(ana, { user: cat }, 'hi');
    expect((await sent()).map((n) => n.to)).toEqual(['shared-phone']);

    await asUser(db, cat, () => db.query('select public.unregister_push_token($1)', ['shared-phone']));
    await send(ana, { user: cat }, 'hi again');
    expect(await sent()).toEqual([]);
  });

  it('keeps tokens private', async () => {
    await register(ben, 'ben-phone');
    await expect(asUser(db, ana, () => db.query('select * from public.push_tokens'))).rejects.toThrow('permission denied');
  });
});
