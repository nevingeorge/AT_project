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

async function connect(a: string, b: string, status = 'accepted') {
  await db.query('insert into public.connections (requester_id, addressee_id, status) values ($1, $2, $3)', [
    a,
    b,
    status,
  ]);
}

async function post(as: string, body: string, imagePaths: string[] = []) {
  const { rows } = await asUser(db, as, () =>
    db.query<{ id: number }>(
      'insert into public.posts (author_id, body, image_paths, image_captions) values ($1, $2, $3, $4) returning id',
      [as, body, imagePaths, imagePaths.map(() => '')],
    ),
  );
  return rows[0].id;
}

async function unseen(as: string) {
  const { rows } = await asUser(db, as, () =>
    db.query<{ post: { body: string } }>('select public.unseen_posts() as post'),
  );
  return rows.map((r) => r.post.body);
}

const markSeen = (as: string, ids: number[]) =>
  asUser(db, as, () => db.query('select public.mark_posts_seen($1)', [ids]));

describe('posts', () => {
  it("shows connections' unseen posts, newest first, until each viewer has seen them", async () => {
    await connect(ana, ben);
    await connect(ana, cat);
    const first = await post(ana, 'first');
    await db.query("update public.posts set created_at = now() - interval '1 hour' where id = $1", [first]);
    await post(ana, 'second');

    expect(await unseen(ben)).toEqual(['second', 'first']);
    expect(await unseen(ana)).toEqual([]); // not your own posts

    await markSeen(ben, [first]);
    expect(await unseen(ben)).toEqual(['second']);
    expect(await unseen(cat)).toEqual(['second', 'first']);
  });

  it('hides posts from people who are not connected, or only requested', async () => {
    await connect(ana, ben, 'pending');
    const id = await post(ana, 'hello');

    expect(await unseen(ben)).toEqual([]);
    expect(await unseen(cat)).toEqual([]);
    const { rows } = await asUser(db, cat, () => db.query('select * from public.posts'));
    expect(rows).toEqual([]);

    // Marking a post you can't see does nothing.
    await markSeen(cat, [id]);
    expect((await db.query('select * from public.post_views')).rows).toEqual([]);
  });

  it('hides posts again once the connection is removed', async () => {
    await connect(ana, ben);
    await post(ana, 'hello');
    expect(await unseen(ben)).toEqual(['hello']);

    await db.query('delete from public.connections');
    expect(await unseen(ben)).toEqual([]);
  });

  it('only lets you post as yourself, with images from your own folder', async () => {
    await expect(asUser(db, ana, () =>
      db.query('insert into public.posts (author_id, body) values ($1, $2)', [ben, 'fake']),
    )).rejects.toThrow();
    await expect(post(ana, '', [`${ana}/x.jpg`, `${ben}/x.jpg`])).rejects.toThrow();
    await expect(post(ana, '')).rejects.toThrow(); // empty
    await post(ana, '', [`${ana}/x.jpg`, `${ana}/y.jpg`]);
  });

  it('only lets the author delete a post', async () => {
    await connect(ana, ben);
    await post(ana, 'hello');

    await asUser(db, ben, () => db.query('delete from public.posts'));
    expect(await unseen(ben)).toEqual(['hello']);

    await asUser(db, ana, () => db.query('delete from public.posts'));
    expect(await unseen(ben)).toEqual([]);
  });

  it("doesn't let clients read or write views directly", async () => {
    await expect(asUser(db, ana, () => db.query('select * from public.post_views'))).rejects.toThrow();
  });
});

describe('post images', () => {
  const upload = (as: string, name: string) =>
    asUser(db, as, () =>
      db.query("insert into storage.objects (bucket_id, name) values ('post-images', $1)", [name]),
    );
  const visibleImages = async (as: string) => {
    const { rows } = await asUser(db, as, () => db.query<{ name: string }>('select name from storage.objects'));
    return rows.map((r) => r.name);
  };

  it('can only be uploaded to your own folder', async () => {
    await upload(ana, `${ana}/a.jpg`);
    await expect(upload(ana, `${ben}/a.jpg`)).rejects.toThrow();
  });

  it('are visible to the author and to connections who can see the post', async () => {
    await connect(ana, ben);
    await upload(ana, `${ana}/a.jpg`);
    expect(await visibleImages(ben)).toEqual([]); // not posted yet

    await post(ana, '', [`${ana}/a.jpg`]);
    expect(await visibleImages(ana)).toEqual([`${ana}/a.jpg`]);
    expect(await visibleImages(ben)).toEqual([`${ana}/a.jpg`]);
    expect(await visibleImages(cat)).toEqual([]);
  });

  it('are queued for deletion when the post goes', async () => {
    await post(ana, '', [`${ana}/a.jpg`, `${ana}/b.jpg`]);
    await asUser(db, ana, () => db.query('delete from public.posts'));
    const { rows } = await db.query('select bucket, path from public.storage_cleanup order by path');
    expect(rows).toEqual([
      { bucket: 'post-images', path: `${ana}/a.jpg` },
      { bucket: 'post-images', path: `${ana}/b.jpg` },
    ]);
  });
});

describe('post videos and voice memos', () => {
  const visibleMedia = async (as: string) => {
    const { rows } = await asUser(db, as, () =>
      db.query<{ name: string }>("select name from storage.objects where bucket_id = 'post-media' order by name"),
    );
    return rows.map((r) => r.name);
  };
  const postMedia = (as: string, column: 'video_path' | 'audio_path', path: string) =>
    asUser(db, as, () => db.query(`insert into public.posts (author_id, ${column}) values ($1, $2)`, [as, path]));

  it('are visible to people who can see the post, and queued for deletion with it', async () => {
    await connect(ana, ben);
    for (const name of [`${ana}/v.mp4`, `${ana}/a.m4a`]) {
      await asUser(db, ana, () =>
        db.query("insert into storage.objects (bucket_id, name) values ('post-media', $1)", [name]),
      );
    }
    expect(await visibleMedia(ben)).toEqual([]);

    await postMedia(ana, 'video_path', `${ana}/v.mp4`);
    await postMedia(ana, 'audio_path', `${ana}/a.m4a`);
    await expect(postMedia(ana, 'video_path', `${ben}/v.mp4`)).rejects.toThrow();
    expect(await visibleMedia(ben)).toEqual([`${ana}/a.m4a`, `${ana}/v.mp4`]);
    expect(await visibleMedia(cat)).toEqual([]);

    await asUser(db, ana, () => db.query('delete from public.posts'));
    const { rows } = await db.query('select bucket, path from public.storage_cleanup order by path');
    expect(rows).toEqual([
      { bucket: 'post-media', path: `${ana}/a.m4a` },
      { bucket: 'post-media', path: `${ana}/v.mp4` },
    ]);
  });
});

describe('drawings', () => {
  const draw = (drawing: unknown) =>
    asUser(db, ana, () =>
      db.query('insert into public.posts (author_id, drawing) values ($1, $2)', [ana, JSON.stringify(drawing)]),
    );

  it('are a non-empty list of strokes, up to a size limit', async () => {
    await draw([{ c: '#000', w: 6, d: 'M1 1L2 2' }]);
    await expect(draw([])).rejects.toThrow();
    await expect(draw({ c: '#000' })).rejects.toThrow();
    await expect(draw([{ c: '#000', w: 6, d: 'L1 1'.repeat(60000) }])).rejects.toThrow();
  });
});

describe('polls', () => {
  const rpc = async (as: string, fn: string, args: unknown[]) => {
    const { rows } = await asUser(db, as, () =>
      db.query<{ counts: number[] | null; my_choice: number | null }>(
        `select * from public.${fn}(${args.map((_, i) => `$${i + 1}`).join(', ')})`,
        args,
      ),
    );
    return rows;
  };
  const poll = async (options: string[], body = 'Pizza or tacos?') => {
    const { rows } = await asUser(db, ana, () =>
      db.query<{ id: number }>(
        'insert into public.posts (author_id, body, poll_options) values ($1, $2, $3) returning id',
        [ana, body, options],
      ),
    );
    return rows[0].id;
  };

  it('need a question and 2 to 6 options', async () => {
    await expect(poll(['Pizza'])).rejects.toThrow();
    await expect(poll(['Pizza', ''])).rejects.toThrow();
    await expect(poll(['Pizza', 'Tacos'], '')).rejects.toThrow();
    await poll(['Pizza', 'Tacos']);
  });

  it('show counts to the author and to voters only, and allow changing a vote', async () => {
    await connect(ana, ben);
    await connect(ana, cat);
    const id = await poll(['Pizza', 'Tacos']);

    expect(await rpc(ben, 'poll_results', [id])).toEqual([{ counts: null, my_choice: null }]);
    expect(await rpc(ana, 'poll_results', [id])).toEqual([{ counts: [0, 0], my_choice: null }]);

    expect(await rpc(ben, 'vote_in_poll', [id, 1])).toEqual([{ counts: [0, 1], my_choice: 1 }]);
    expect(await rpc(cat, 'poll_results', [id])).toEqual([{ counts: null, my_choice: null }]);
    expect(await rpc(cat, 'vote_in_poll', [id, 1])).toEqual([{ counts: [0, 2], my_choice: 1 }]);
    expect(await rpc(ben, 'vote_in_poll', [id, 0])).toEqual([{ counts: [1, 1], my_choice: 0 }]);
    await expect(rpc(ben, 'vote_in_poll', [id, 2])).rejects.toThrow('poll_not_found');
  });

  it("can't be seen or voted on without seeing the post", async () => {
    const id = await poll(['Pizza', 'Tacos']);
    expect(await rpc(ben, 'poll_results', [id])).toEqual([]);
    await expect(rpc(ben, 'vote_in_poll', [id, 0])).rejects.toThrow('poll_not_found');
  });
});
