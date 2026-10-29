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
  const { rows } = await db.query<{ id: number }>(
    "insert into public.connections (requester_id, addressee_id, status) values ($1, $2, 'accepted') returning id",
    [a, b],
  );
  return rows[0].id;
}

const rpc = <T = Record<string, unknown>>(as: string, fn: string, args: unknown[] = []) =>
  asUser(db, as, () =>
    db.query<T>(`select * from public.${fn}(${args.map((_, i) => `$${i + 1}`).join(', ')})`, args),
  );

// A group owned by Ana with the given members, set up directly.
async function group(...others: string[]) {
  const { rows } = await db.query<{ id: number }>("insert into public.groups (owner_id, name) values ($1, 'Trip') returning id", [
    ana,
  ]);
  for (const m of [ana, ...others])
    await db.query('insert into public.group_members (group_id, member_id) values ($1, $2)', [rows[0].id, m]);
  return rows[0].id;
}

async function send(as: string, to: { user?: string; group?: number }, body: string) {
  const { rows } = await asUser(db, as, () =>
    db.query<{ id: number }>(
      'insert into public.messages (sender_id, recipient_id, group_id, body) values ($1, $2, $3, $4) returning id',
      [as, to.user ?? null, to.group ?? null, body],
    ),
  );
  return rows[0].id;
}

async function chat(as: string, to: { user?: string; group?: number }) {
  const { rows } = await rpc<{ body: string }>(as, 'chat_messages', [to.user ?? null, to.group ?? null]);
  return rows.map((r) => r.body);
}

async function chats(as: string) {
  const { rows } = await rpc<{ name: string; unread: number }>(as, 'list_chats');
  return Object.fromEntries(rows.map((r) => [r.name, r.unread]));
}

describe('1:1 messages', () => {
  it('only go between connections, and only the two of you see them', async () => {
    const connection = await connect(ana, ben);
    await send(ana, { user: ben }, 'hi ben');
    await send(ben, { user: ana }, 'hi ana');
    await expect(send(ana, { user: cat }, 'hi cat')).rejects.toThrow('row-level security');

    expect(await chat(ben, { user: ana })).toEqual(['hi ben', 'hi ana']);
    expect(await chat(cat, { user: ana })).toEqual([]);
    const { rows } = await asUser(db, cat, () => db.query('select * from public.messages'));
    expect(rows).toEqual([]);

    // Removing the connection hides the chat from both of you.
    await rpc(ana, 'remove_connection', [connection]);
    expect(await chat(ben, { user: ana })).toEqual([]);
    await expect(send(ben, { user: ana }, 'still there?')).rejects.toThrow('row-level security');
  });

  it("can't be sent as someone else", async () => {
    await connect(ana, ben);
    await expect(
      asUser(db, cat, () =>
        db.query('insert into public.messages (sender_id, recipient_id, body) values ($1, $2, $3)', [ana, ben, 'fake']),
      ),
    ).rejects.toThrow('row-level security');
  });

  it('can only be deleted by the sender', async () => {
    await connect(ana, ben);
    const id = await send(ana, { user: ben }, 'oops');
    await asUser(db, ben, () => db.query('delete from public.messages where id = $1', [id]));
    expect(await chat(ana, { user: ben })).toEqual(['oops']);
    await asUser(db, ana, () => db.query('delete from public.messages where id = $1', [id]));
    expect(await chat(ana, { user: ben })).toEqual([]);
  });
});

describe('group messages', () => {
  it('are seen by members who were in the group when they were sent', async () => {
    const trip = await group(ben);
    await send(ana, { group: trip }, 'before cat');
    await expect(send(cat, { group: trip }, 'let me in')).rejects.toThrow('row-level security');
    expect(await chat(cat, { group: trip })).toEqual([]);

    // Move what's happened so far into the past, then Cat joins.
    await db.query("update public.messages set created_at = now() - interval '1 minute'");
    await db.query("update public.group_members set added_at = now() - interval '2 minutes'");
    await db.query('insert into public.group_members (group_id, member_id) values ($1, $2)', [trip, cat]);
    await send(ben, { group: trip }, 'welcome cat');
    expect(await chat(cat, { group: trip })).toEqual(['welcome cat']);
    expect(await chat(ben, { group: trip })).toEqual(['before cat', 'welcome cat']);
  });

  it('stop being seen when you leave', async () => {
    const trip = await group(ben);
    await send(ana, { group: trip }, 'hello');
    await rpc(ben, 'remove_group_member', [trip, ben]);
    expect(await chat(ben, { group: trip })).toEqual([]);
  });
});

describe('unread', () => {
  it('counts messages from others since you last read the chat', async () => {
    await connect(ana, ben);
    const trip = await group(ben);
    await send(ana, { user: ben }, 'one');
    const two = await send(ana, { user: ben }, 'two');
    await send(ana, { group: trip }, 'group one');
    await send(ben, { group: trip }, 'mine');

    expect(await chats(ben)).toMatchObject({ ana: 2, Trip: 1, 'Close friends': 0 });
    expect(await chats(ana)).toMatchObject({ ben: 0, Trip: 1 });

    await rpc(ben, 'mark_chat_read', [ana, null, two]);
    await rpc(ben, 'mark_chat_read', [null, trip, 2 ** 40]);
    expect(await chats(ben)).toMatchObject({ ana: 0, Trip: 0 });

    // Marking an earlier message read doesn't bring anything back.
    await send(ana, { user: ben }, 'three');
    await rpc(ben, 'mark_chat_read', [ana, null, 1]);
    expect(await chats(ben)).toMatchObject({ ana: 1 });
  });

  it('lists chats with the newest messages first', async () => {
    await connect(ana, ben);
    await connect(ana, cat);
    await send(cat, { user: ana }, 'first');
    await send(ben, { user: ana }, 'second');
    const { rows } = await rpc<{ name: string }>(ana, 'list_chats');
    expect(rows.map((r) => r.name)).toEqual(['ben', 'cat', 'Close friends', 'Family']);
  });
});

describe('chat photos', () => {
  const upload = (as: string, name: string) =>
    asUser(db, as, () => db.query("insert into storage.objects (bucket_id, name) values ('chat-images', $1)", [name]));
  const sendPhoto = (as: string, to: { user?: string; group?: number }, path: string) =>
    asUser(db, as, () =>
      db.query('insert into public.messages (sender_id, recipient_id, group_id, body, image_path) values ($1, $2, $3, $4, $5)', [
        as,
        to.user ?? null,
        to.group ?? null,
        '',
        path,
      ]),
    );
  const visible = async (as: string) => {
    const { rows } = await asUser(db, as, () => db.query<{ name: string }>('select name from storage.objects'));
    return rows.map((r) => r.name);
  };

  it('can be sent without text, only from your own folder', async () => {
    await connect(ana, ben);
    await sendPhoto(ana, { user: ben }, `${ana}/a.jpg`);
    await expect(sendPhoto(ana, { user: ben }, `${ben}/b.jpg`)).rejects.toThrow('row-level security');
    await expect(send(ana, { user: ben }, '')).rejects.toThrow('messages_body_check');
    const { rows } = await rpc<{ image_path: string }>(ben, 'chat_messages', [ana, null]);
    expect(rows.map((r) => r.image_path)).toEqual([`${ana}/a.jpg`]);
  });

  it('are seen only by people who can see the message', async () => {
    await connect(ana, ben);
    const trip = await group(cat);
    await upload(ana, `${ana}/direct.jpg`);
    await upload(ana, `${ana}/group.jpg`);
    await expect(upload(ana, `${ben}/x.jpg`)).rejects.toThrow('row-level security');
    expect(await visible(ben)).toEqual([]); // not sent yet

    await sendPhoto(ana, { user: ben }, `${ana}/direct.jpg`);
    await sendPhoto(ana, { group: trip }, `${ana}/group.jpg`);
    expect(await visible(ana)).toEqual([`${ana}/direct.jpg`, `${ana}/group.jpg`]);
    expect(await visible(ben)).toEqual([`${ana}/direct.jpg`]);
    expect(await visible(cat)).toEqual([`${ana}/group.jpg`]);
  });
});

describe('photo cleanup', () => {
  it('queues the photo of every deleted message, however it was deleted', async () => {
    await connect(ana, ben);
    const trip = await group(ben);
    await asUser(db, ana, () =>
      db.query(
        `insert into public.messages (sender_id, recipient_id, group_id, body, image_path)
         values ($1, $2, null, '', $3), ($1, null, $4, '', $5), ($1, $2, null, 'no photo', null)`,
        [ana, ben, `${ana}/direct.jpg`, trip, `${ana}/group.jpg`],
      ),
    );
    await asUser(db, ana, () => db.query('delete from public.messages where image_path = $1', [`${ana}/direct.jpg`]));
    await db.query('delete from public.groups where id = $1', [trip]);
    await db.query('delete from public.messages');
    const { rows } = await db.query<{ bucket: string; path: string }>('select bucket, path from public.storage_cleanup order by id');
    expect(rows).toEqual([
      { bucket: 'chat-images', path: `${ana}/direct.jpg` },
      { bucket: 'chat-images', path: `${ana}/group.jpg` },
    ]);
    // Clients can't read or change the queue.
    await expect(asUser(db, ana, () => db.query('select * from public.storage_cleanup'))).rejects.toThrow('permission denied');
  });
});
