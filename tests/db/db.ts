import { PGlite } from '@electric-sql/pglite';
import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';

const migrationsDir = join(__dirname, '../../supabase/migrations');

// A fresh in-memory database with all migrations applied.
export async function createDb() {
  const db = new PGlite();
  await db.exec(readFileSync(join(__dirname, 'supabase-stub.sql'), 'utf8'));
  for (const file of readdirSync(migrationsDir).sort()) {
    const sql = readFileSync(join(migrationsDir, file), 'utf8');
    // PGlite has no pg_net; supabase-stub.sql defines a stand-in.
    await db.exec(sql.replace(/^create extension if not exists pg_net.*$/m, ''));
  }
  return db;
}

// Creates an auth user with a profile, as the app would after sign-up.
export async function createUser(db: PGlite, username: string, opts: { minor?: boolean } = {}) {
  const { rows } = await db.query<{ id: string }>('insert into auth.users default values returning id');
  const id = rows[0].id;
  await db.query(
    'insert into public.profiles (id, username, display_name, is_verified_minor) values ($1, $2, $2, $3)',
    [id, username, opts.minor ?? false],
  );
  return id;
}

// Runs fn as a signed-in user, the way PostgREST does for client requests.
export async function asUser<T>(db: PGlite, userId: string | null, fn: () => Promise<T>): Promise<T> {
  await db.exec(`set role ${userId ? 'authenticated' : 'anon'}`);
  await db.query(`select set_config('request.jwt.claims', $1, false)`, [
    userId ? JSON.stringify({ sub: userId }) : '',
  ]);
  try {
    return await fn();
  } finally {
    await db.exec('reset role');
    await db.query(`select set_config('request.jwt.claims', '', false)`);
  }
}
