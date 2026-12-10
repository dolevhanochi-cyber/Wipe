// Shared PGlite harness for the v7.3 social tests (wow, reactions, recycle bin).
// Same Supabase stubs as the other files in this folder, then every migration in order.
import { PGlite } from '@electric-sql/pglite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export async function setup() {
  const db = new PGlite();
  let fails = 0;
  const check = (name, cond, detail = '') => {
    if (!cond) fails += 1;
    console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
  };
  await db.exec(`
    create role anon nologin;
    create role authenticated nologin;
    create role service_role nologin bypassrls;
    create schema auth;
    create table auth.users (
      id uuid primary key default gen_random_uuid(),
      email text,
      raw_user_meta_data jsonb,
      email_confirmed_at timestamptz
    );
    create function auth.uid() returns uuid
    language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
    $$;
    grant usage on schema auth to anon, authenticated, service_role;
    create schema storage;
    create table storage.buckets (
      id text primary key,
      name text,
      public boolean,
      file_size_limit bigint,
      allowed_mime_types text[]
    );
    create table storage.objects (
      id uuid primary key default gen_random_uuid(),
      bucket_id text references storage.buckets (id),
      name text,
      owner uuid,
      created_at timestamptz not null default now(),
      unique (bucket_id, name)
    );
    alter table storage.objects enable row level security;
    create function storage.foldername(name text) returns text[]
    language plpgsql as $$
    declare
      parts text[];
    begin
      parts := string_to_array(name, '/');
      return parts[1:array_length(parts, 1) - 1];
    end
    $$;
    grant usage on schema storage to anon, authenticated, service_role;
    grant all on storage.objects to anon, authenticated, service_role;
    grant usage on schema public to anon, authenticated, service_role;
    create function storage.protect_delete()
    returns trigger
    language plpgsql
    as $$
    begin
      raise exception 'protect_buckets_delete';
    end
    $$;
    create trigger protect_buckets_delete
      before delete on storage.buckets
      for each statement
      execute function storage.protect_delete();
  `);
  for (const name of fs.readdirSync(path.join(root, 'migrations')).filter((n) => n.endsWith('.sql')).sort()) {
    await db.exec(fs.readFileSync(path.join(root, 'migrations', name), 'utf8'));
  }

  async function query(sql, params) {
    try {
      const result = await db.query(sql, params);
      return { rows: result.rows };
    } catch (error) {
      return { error: error instanceof Error ? error.message : String(error) };
    }
  }
  async function as(uid, sql, params) {
    await db.exec(
      `reset role; select set_config('request.jwt.claim.sub', '${uid ?? ''}', false); set role ${uid ? 'authenticated' : 'anon'}`,
    );
    const result = await query(sql, params);
    await db.exec('reset role');
    return result;
  }
  async function su(sql, params) {
    await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false)`);
    return query(sql, params);
  }
  async function user(name, verified = true) {
    const made = await su(
      `insert into auth.users (email, raw_user_meta_data, email_confirmed_at)
       values ($1, $2::jsonb, ${verified ? 'now()' : 'null'}) returning id`,
      [`${name}@x.co`, JSON.stringify({ username: name, age_confirmed_16: 'true' })],
    );
    if (made.error) throw new Error(`user ${name}: ${made.error}`);
    return made.rows[0].id;
  }
  async function photo(ownerId, file) {
    const made = await as(
      ownerId,
      `insert into public.photos (owner_id, storage_path) values ($1, $2) returning id`,
      [ownerId, `${ownerId}/${file}.jpg`],
    );
    if (made.error) throw new Error(`photo ${file}: ${made.error}`);
    return made.rows[0].id;
  }
  function done(label) {
    if (fails) {
      console.error('FAILS', fails);
      process.exit(1);
    }
    console.log(label);
  }
  return { db, check, query, as, su, user, photo, done };
}
