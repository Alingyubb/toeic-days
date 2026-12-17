import { readdirSync, readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'

export const A = '00000000-0000-4000-8000-00000000000a'
export const B = '00000000-0000-4000-8000-00000000000b'

const DIR = new URL('../supabase/migrations/', import.meta.url)

/** 在記憶體中模擬 Supabase：只補上 migration 用到的角色、auth schema 和預設授權。 */
export async function createDb() {
  const db = new PGlite({ extensions: { pgcrypto } })
  await db.exec(`
    create role anon nologin; create role authenticated nologin;
    create schema auth;
    create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb, encrypted_password text);
    create schema extensions;
    create extension pgcrypto with schema extensions;
    create function auth.uid() returns uuid language sql stable
      as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema auth, public to anon, authenticated;
    -- 刻意模擬最寬鬆的預設授權，確認 migration 會自行收回
    alter default privileges in schema public grant all on tables to anon, authenticated;
    alter default privileges in schema public grant all on functions to anon, authenticated;
  `)
  for (const file of readdirSync(DIR).filter((f) => f.endsWith('.sql')).sort())
    await db.exec(readFileSync(new URL(file, DIR), 'utf8'))
  await db.exec(`
    insert into private.allowed_emails values ('a@example.test'), ('b@example.test');
    insert into auth.users values
      ('${A}', 'a@example.test', '{"display_name":"甲"}'), ('${B}', 'B@example.test', '{"display_name":"乙"}');
    update auth.users set encrypted_password = extensions.crypt('local-test-only', extensions.gen_salt('bf', 4));
  `)

  /** 以指定使用者的身分執行；null 代表未登入。 */
  async function as<T = Record<string, unknown>>(user: string | null, sql: string, params: unknown[] = []): Promise<T[]> {
    return db.transaction(async (tx) => {
      await tx.query(`select set_config('request.jwt.claim.sub', $1, true)`, [user ?? ''])
      await tx.exec(`set local role ${user ? 'authenticated' : 'anon'}`)
      return (await tx.query<T>(sql, params)).rows
    })
  }
  return { db, as }
}
