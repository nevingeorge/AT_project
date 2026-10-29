import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';
import type { PGlite } from '@electric-sql/pglite';
import { asUser, createDb, createUser } from './db';

let db: PGlite;
beforeEach(async () => {
  db = await createDb();
});
afterEach(() => db.close());

const rpc = (fn: string, args: unknown[] = []) =>
  db.query(`select * from public.${fn}(${args.map((_, i) => `$${i + 1}`).join(', ')})`, args);

const sendRequest = (from: string, toUsername: string) =>
  asUser(db, from, () => rpc('send_connection_request', [toUsername]));

const respond = (as: string, requestId: number, accept: boolean) =>
  asUser(db, as, () => rpc('respond_to_connection_request', [requestId, accept]));

async function pendingRequestId(from: string, to: string) {
  const { rows } = await db.query<{ id: number }>(
    'select id from public.connections where requester_id = $1 and addressee_id = $2',
    [from, to],
  );
  return rows[0].id;
}

async function visibleProfiles(as: string) {
  const { rows } = await asUser(db, as, () =>
    db.query<{ username: string }>('select username from public.profiles order by username'),
  );
  return rows.map((r) => r.username);
}

// Gives a user `count` accepted connections with fresh users.
async function addConnections(userId: string, count: number) {
  await db.query(
    `with others as (
       insert into auth.users select from generate_series(1, $2) returning id
     ), profiles as (
       insert into public.profiles (id, username, display_name)
       select id, 'u' || substr(replace(id::text, '-', ''), 1, 19), 'x' from others returning id
     )
     insert into public.connections (requester_id, addressee_id, status, accepted_at)
     select $1, id, 'accepted', now() from profiles`,
    [userId, count],
  );
}

describe('connection requests', () => {
  it('connects two people once the request is accepted', async () => {
    const ana = await createUser(db, 'ana');
    const ben = await createUser(db, 'ben');

    await sendRequest(ana, 'Ben ');
    await respond(ben, await pendingRequestId(ana, ben), true);

    const { rows } = await asUser(db, ana, () => rpc('list_connections'));
    expect(rows).toMatchObject([{ username: 'ben', display_name: 'ben', status: 'accepted' }]);
    expect(await visibleProfiles(ana)).toEqual(['ana', 'ben']);
    expect(await visibleProfiles(ben)).toEqual(['ana', 'ben']);
  });

  it('keeps profiles private until accepted', async () => {
    const ana = await createUser(db, 'ana');
    const ben = await createUser(db, 'ben');
    await createUser(db, 'cat');

    await sendRequest(ana, 'ben');

    // Ben can see who's asking; Ana can't see Ben's profile yet.
    expect(await visibleProfiles(ben)).toEqual(['ana', 'ben']);
    expect(await visibleProfiles(ana)).toEqual(['ana']);
    const { rows } = await asUser(db, ana, () => rpc('list_connections'));
    expect(rows).toMatchObject([{ username: 'ben', display_name: null, incoming: false }]);
  });

  it('rejects unknown users, yourself, and duplicates in either direction', async () => {
    const ana = await createUser(db, 'ana');
    const ben = await createUser(db, 'ben');

    await expect(sendRequest(ana, 'nobody')).rejects.toThrow('user_not_found');
    await expect(sendRequest(ana, 'ana')).rejects.toThrow('cannot_connect_to_self');
    await sendRequest(ana, 'ben');
    await expect(sendRequest(ana, 'ben')).rejects.toThrow('already_exists');
    await expect(sendRequest(ben, 'ana')).rejects.toThrow('already_exists');
  });

  it('only lets the addressee accept', async () => {
    const ana = await createUser(db, 'ana');
    const ben = await createUser(db, 'ben');
    await sendRequest(ana, 'ben');
    const id = await pendingRequestId(ana, ben);

    await expect(respond(ana, id, true)).rejects.toThrow('request_not_found');
  });

  it('deletes a declined request so it can be sent again later', async () => {
    const ana = await createUser(db, 'ana');
    const ben = await createUser(db, 'ben');
    await sendRequest(ana, 'ben');
    await respond(ben, await pendingRequestId(ana, ben), false);

    expect(await visibleProfiles(ben)).toEqual(['ben']);
    await sendRequest(ana, 'ben');
  });

  it('lets either person remove a connection, but nobody else', async () => {
    const ana = await createUser(db, 'ana');
    const ben = await createUser(db, 'ben');
    const cat = await createUser(db, 'cat');
    await sendRequest(ana, 'ben');
    const id = await pendingRequestId(ana, ben);
    await respond(ben, id, true);

    await asUser(db, cat, () => rpc('remove_connection', [id]));
    expect(await visibleProfiles(ana)).toEqual(['ana', 'ben']);
    await asUser(db, ben, () => rpc('remove_connection', [id]));
    expect(await visibleProfiles(ana)).toEqual(['ana']);
  });
});

describe('connection caps', () => {
  it('stops an adult at 250', async () => {
    const ana = await createUser(db, 'ana');
    const ben = await createUser(db, 'ben');
    const cat = await createUser(db, 'cat');
    await addConnections(ana, 249);

    await sendRequest(ben, 'ana');
    await respond(ana, await pendingRequestId(ben, ana), true);
    const { rows } = await asUser(db, ana, () => rpc('my_connection_limit'));
    expect(rows).toEqual([{ used: 250, cap: 250 }]);

    // At the cap: can't send, can't accept, and others can't add them.
    await expect(sendRequest(ana, 'cat')).rejects.toThrow('cap_reached');
    await sendRequest(cat, 'ana');
    await expect(respond(ana, await pendingRequestId(cat, ana), true)).rejects.toThrow('cap_reached');
  });

  it("checks the requester's cap too when accepting", async () => {
    const ana = await createUser(db, 'ana');
    const ben = await createUser(db, 'ben');
    await sendRequest(ana, 'ben');
    await addConnections(ana, 250);

    await expect(respond(ben, await pendingRequestId(ana, ben), true)).rejects.toThrow(
      'other_cap_reached',
    );
  });

  it('stops a verified under-18 user at 150', async () => {
    const kid = await createUser(db, 'kid', { minor: true });
    await createUser(db, 'ben');
    await addConnections(kid, 150);

    const { rows } = await asUser(db, kid, () => rpc('my_connection_limit'));
    expect(rows).toEqual([{ used: 150, cap: 150 }]);
    await expect(sendRequest(kid, 'ben')).rejects.toThrow('cap_reached');
  });
});

describe('client permissions', () => {
  it("can't mark yourself as a verified minor or read the flag", async () => {
    const ana = await createUser(db, 'ana');
    await asUser(db, ana, async () => {
      await expect(
        db.query('update public.profiles set is_verified_minor = true where id = $1', [ana]),
      ).rejects.toThrow('permission denied');
      await expect(db.query('select is_verified_minor from public.profiles')).rejects.toThrow(
        'permission denied',
      );
    });
  });

  it('tells you, and only you, whether you are in under-18 mode', async () => {
    const ana = await createUser(db, 'ana');
    const kid = await createUser(db, 'kid', { minor: true });
    await asUser(db, kid, async () => expect((await rpc('am_i_under_18')).rows).toEqual([{ am_i_under_18: true }]));
    await asUser(db, ana, async () => expect((await rpc('am_i_under_18')).rows).toEqual([{ am_i_under_18: false }]));
  });

  it("can't write connections directly, which would skip the cap", async () => {
    const ana = await createUser(db, 'ana');
    const ben = await createUser(db, 'ben');
    await asUser(db, ana, () =>
      expect(
        db.query(
          `insert into public.connections (requester_id, addressee_id, status) values ($1, $2, 'accepted')`,
          [ana, ben],
        ),
      ).rejects.toThrow('permission denied'),
    );
  });

  it("can only create your own profile", async () => {
    const ana = await createUser(db, 'ana');
    const { rows } = await db.query<{ id: string }>('insert into auth.users default values returning id');
    await asUser(db, ana, () =>
      expect(
        db.query(`insert into public.profiles (id, username, display_name) values ($1, 'fake', 'x')`, [
          rows[0].id,
        ]),
      ).rejects.toThrow('row-level security'),
    );
  });

  it('gives signed-out users nothing', async () => {
    await createUser(db, 'ana');
    await asUser(db, null, async () => {
      await expect(db.query('select username from public.profiles')).rejects.toThrow('permission denied');
      await expect(rpc('send_connection_request', ['ana'])).rejects.toThrow('permission denied');
    });
  });
});
