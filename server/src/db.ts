import pg from 'pg'
import { config } from './config.js'

export const pool = new pg.Pool({ connectionString: config.databaseUrl, max: 20 })

const schema = `
create table if not exists users (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  name text not null,
  password_hash text not null,
  role text not null default 'fan' check (role in ('fan','admin')),
  created_at timestamptz not null default now()
);
create table if not exists matches (
  id text primary key,
  team_a text not null,
  team_b text not null,
  overs int not null default 20,
  status text not null default 'live'
);
create table if not exists balls (
  match_id text not null references matches(id),
  seq int not null,
  innings int not null,
  over int not null,
  ball int not null,
  legal boolean not null,
  batter text not null,
  bowler text not null,
  runs int not null,
  extras int not null default 0,
  extra_type text,
  wicket boolean not null default false,
  wicket_kind text,
  out_player text,
  commentary text,
  created_at timestamptz not null default now(),
  primary key (match_id, seq)
);
create table if not exists predictions (
  id bigserial primary key,
  user_id uuid not null references users(id),
  match_id text not null,
  innings int not null,
  over int not null,
  bucket text not null check (bucket in ('0-5','6-10','11+')),
  points int,
  created_at timestamptz not null default now(),
  unique (user_id, match_id, innings, over)
);
create table if not exists chat_messages (
  id bigserial primary key,
  match_id text not null,
  user_id uuid not null references users(id),
  name text not null,
  text text not null,
  created_at timestamptz not null default now()
);
create index if not exists chat_match_idx on chat_messages (match_id, id desc);
`

export async function migrate() {
  await pool.query(schema)
}
