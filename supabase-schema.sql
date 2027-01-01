-- 《百日謊言・京城世界觀地圖》Supabase 建表 + RLS
-- 用法：Supabase 後台 → SQL Editor → 貼上整份 → Run

create extension if not exists pgcrypto;

-- 留言表：典當舖吊牌（board='pawn'）＋京城日報粉絲留言（board='newspaper'）
create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  board text not null check (board in ('pawn','newspaper')),
  nickname text not null default '無名密探' check (char_length(nickname) between 1 and 12),
  content text not null check (char_length(content) between 1 and 40),
  password_hash text,               -- 前端 SHA-256 後的字串，可為 null（沒設密碼）
  report_count int not null default 0,
  is_hidden boolean not null default false,
  created_at timestamptz not null default now()
);

-- 喜園遊戲成績表
create table if not exists public.scores (
  id uuid primary key default gen_random_uuid(),
  nickname text not null default '無名密探' check (char_length(nickname) between 1 and 12),
  score int not null check (score >= 0 and score <= 10000),
  cake int not null default 0 check (cake between 0 and 99),
  cert int not null default 0 check (cert between 0 and 99),
  life int not null default 0 check (life between 0 and 9),
  time_left int not null default 0 check (time_left between 0 and 999),
  win boolean not null default false,
  outfit jsonb not null default '{}'::jsonb,   -- {hat,top,bottom,acc}
  outfit_summary text check (char_length(outfit_summary) <= 80),
  created_at timestamptz not null default now()
);

create index if not exists messages_board_created_idx on public.messages(board, created_at desc);
create index if not exists scores_score_idx on public.scores(score desc, created_at desc);

alter table public.messages enable row level security;
alter table public.scores enable row level security;

-- 公開讀（被檢舉隱藏的不顯示）
drop policy if exists "messages public read" on public.messages;
create policy "messages public read" on public.messages
  for select to anon, authenticated using (is_hidden = false);

drop policy if exists "scores public read" on public.scores;
create policy "scores public read" on public.scores
  for select to anon, authenticated using (true);

-- 公開新增（長度由 check 約束把關）
drop policy if exists "messages public insert" on public.messages;
create policy "messages public insert" on public.messages
  for insert to anon, authenticated with check (is_hidden = false and report_count = 0);

drop policy if exists "scores public insert" on public.scores;
create policy "scores public insert" on public.scores
  for insert to anon, authenticated with check (true);

-- 不開放直接 update/delete：刪除與檢舉走下面的 RPC

-- 密碼刪除：密碼正確才刪；沒設密碼的留言不能用這個刪（站主到後台刪）
create or replace function public.delete_message(p_id uuid, p_password_hash text)
returns boolean
language plpgsql security definer set search_path = public
as $$
declare n int;
begin
  delete from public.messages
   where id = p_id
     and password_hash is not null
     and password_hash = p_password_hash;
  get diagnostics n = row_count;
  return n > 0;
end $$;

-- 檢舉：累計 5 次自動隱藏
create or replace function public.report_message(p_id uuid)
returns boolean
language plpgsql security definer set search_path = public
as $$
declare n int;
begin
  update public.messages
     set report_count = report_count + 1,
         is_hidden = (report_count + 1 >= 5)
   where id = p_id;
  get diagnostics n = row_count;
  return n > 0;
end $$;

grant execute on function public.delete_message(uuid, text) to anon, authenticated;
grant execute on function public.report_message(uuid) to anon, authenticated;
