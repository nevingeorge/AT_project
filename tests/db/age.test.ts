import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';
import type { PGlite } from '@electric-sql/pglite';
import { asUser, createDb, createUser } from './db';

let db: PGlite;
let ana: string;
beforeEach(async () => {
  db = await createDb();
  ana = await createUser(db, 'ana');
});
afterEach(() => db.close());

const status = async () =>
  (
    await asUser(db, ana, () =>
      db.query<{ under_18: boolean; age_known: boolean }>('select * from public.my_age_status()'),
    )
  ).rows[0];
const cap = async () =>
  (await asUser(db, ana, () => db.query<{ cap: number }>('select cap from public.my_connection_limit()'))).rows[0].cap;
const range = (lower: number | null, upper: number | null) =>
  asUser(db, ana, () => db.query('select public.record_age_range($1, $2)', [lower, upper]));
const birthDate = (yearsAgo: number, daysAgo = 0) =>
  asUser(db, ana, () =>
    db.query(`select public.record_birth_date((current_date - make_interval(years => $1, days => $2))::date)`, [
      yearsAgo,
      daysAgo,
    ]),
  );

describe('age check', () => {
  it('starts unknown, as an adult', async () => {
    expect(await status()).toEqual({ under_18: false, age_known: false });
  });

  it('puts someone the phone says is under 18 in under-18 mode, and lifts it at 18+', async () => {
    await range(16, 17);
    expect(await status()).toEqual({ under_18: true, age_known: true });
    expect(await cap()).toBe(150);

    await range(18, null);
    expect(await status()).toEqual({ under_18: false, age_known: true });
    expect(await cap()).toBe(250);
  });

  it('lets the phone override a typed birth date', async () => {
    await birthDate(30);
    await range(13, 15);
    expect((await status()).under_18).toBe(true);
  });

  it('uses a typed birth date, and ends under-18 mode on the 18th birthday', async () => {
    await birthDate(17, 300);
    expect(await status()).toEqual({ under_18: true, age_known: true });

    // Time passes until today is their 18th birthday.
    await db.query(`update public.profiles set birth_date = current_date - interval '18 years' where id = $1`, [ana]);
    expect((await status()).under_18).toBe(false);
    expect(await cap()).toBe(250);
  });

  it("won't take a second birth date, so under-18 mode can't be typed away", async () => {
    await birthDate(15);
    await expect(birthDate(30)).rejects.toThrow('age_already_set');
    expect((await status()).under_18).toBe(true);
  });

  it('turns away under-13s', async () => {
    await expect(birthDate(12, 360)).rejects.toThrow('too_young');
    await expect(range(0, 12)).rejects.toThrow('too_young');
    expect((await status()).age_known).toBe(false);
  });

  it('keeps the birth date and under-18 status from clients', async () => {
    await birthDate(15);
    await asUser(db, ana, async () => {
      await expect(db.query('select birth_date from public.profiles')).rejects.toThrow('permission denied');
      await expect(db.query('update public.profiles set age_checked_at = null where id = $1', [ana])).rejects.toThrow(
        'permission denied',
      );
    });
  });
});
