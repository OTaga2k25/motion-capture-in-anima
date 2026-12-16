-- Anonymous community: profiles with made-up names, posts with anime selfies, likes,
-- comments, reports and blocks. Emails stay in Supabase's private auth.users table;
-- no table here stores an email, phone number or real name.
-- Run this once in the Supabase SQL editor (or with `supabase db push`).

create extension if not exists citext;

-- ---------- helpers ----------
-- true when text contains an email, a phone number (10+ digits), a @handle or a chat link
create or replace function public.has_contact(t text) returns boolean
language sql immutable as $$
  select t ~* '[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}'
      or regexp_replace(t, '(\d)[\s.()-]+(?=\d)', '\1', 'g') ~ '\+?\d{10,}'
      or t ~ '(^|\s)@[A-Za-z0-9_.]{3,}'
      or t ~* '(instagram\.com|wa\.me|t\.me|snapchat\.com|facebook\.com)'
$$;

-- ---------- tables ----------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  handle citext not null unique
    check (handle ~ '^[A-Za-z][A-Za-z0-9_]{2,19}$' and handle !~ '\d{5,}'
           and handle !~* '^(admin|moderator|support|official)'),
  character text not null default 'girl' check (character in ('girl', 'boy')),
  top text check (top ~ '^#[0-9a-fA-F]{6}$'),
  bottom text check (bottom ~ '^#[0-9a-fA-F]{6}$'),
  role text not null default 'member' check (role in ('member', 'admin')),
  banned boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.posts (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references public.profiles (id) on delete cascade,
  text text not null default '' check (char_length(text) <= 500 and not public.has_contact(text)),
  image_path text,
  hidden boolean not null default false,
  created_at timestamptz not null default now(),
  check (char_length(trim(text)) > 0 or image_path is not null)
);
create index posts_created on public.posts (created_at desc);

create table public.likes (
  post_id uuid not null references public.posts (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  primary key (post_id, user_id)
);

create table public.comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts (id) on delete cascade,
  author_id uuid not null references public.profiles (id) on delete cascade,
  text text not null check (char_length(trim(text)) between 1 and 300 and not public.has_contact(text)),
  created_at timestamptz not null default now()
);
create index comments_post on public.comments (post_id, created_at);

create table public.reports (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('post', 'user')),
  target_id uuid not null,
  reason text not null default 'No reason given' check (char_length(reason) <= 200),
  reporter_id uuid not null references public.profiles (id) on delete cascade,
  resolved boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.blocks (
  user_id uuid not null references public.profiles (id) on delete cascade,
  blocked_id uuid not null references public.profiles (id) on delete cascade,
  primary key (user_id, blocked_id),
  check (user_id <> blocked_id)
);

-- ---------- who is who ----------
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and role = 'admin' and not banned)
$$;
create or replace function public.can_write() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and not banned)
$$;
create or replace function public.hidden_from_me(author uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from blocks where user_id = auth.uid() and blocked_id = author)
      or exists (select 1 from profiles where id = author and banned)
$$;

-- students cannot make themselves admins or unban themselves
create or replace function public.guard_profile() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then
    if tg_op = 'INSERT' then
      new.role := 'member'; new.banned := false;
    else
      new.role := old.role; new.banned := old.banned;
    end if;
  end if;
  return new;
end $$;
create trigger guard_profile before insert or update on public.profiles
  for each row execute function public.guard_profile();

-- ---------- row level security ----------
alter table public.profiles enable row level security;
alter table public.posts enable row level security;
alter table public.likes enable row level security;
alter table public.comments enable row level security;
alter table public.reports enable row level security;
alter table public.blocks enable row level security;

create policy "profiles are visible to members" on public.profiles for select to authenticated using (true);
create policy "make your own profile" on public.profiles for insert to authenticated with check (id = auth.uid());
create policy "edit your own profile, admins any" on public.profiles for update to authenticated
  using (id = auth.uid() or public.is_admin()) with check (id = auth.uid() or public.is_admin());

create policy "read posts" on public.posts for select to authenticated
  using (public.is_admin() or (not hidden and not public.hidden_from_me(author_id)));
create policy "write your own posts" on public.posts for insert to authenticated
  with check (author_id = auth.uid() and public.can_write() and not hidden);
create policy "admins hide posts" on public.posts for update to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy "delete your own posts, admins any" on public.posts for delete to authenticated
  using (author_id = auth.uid() or public.is_admin());

create policy "read likes" on public.likes for select to authenticated using (true);
create policy "like" on public.likes for insert to authenticated with check (user_id = auth.uid() and public.can_write());
create policy "unlike" on public.likes for delete to authenticated using (user_id = auth.uid());

create policy "read comments" on public.comments for select to authenticated
  using (public.is_admin() or not public.hidden_from_me(author_id));
create policy "write comments" on public.comments for insert to authenticated
  with check (author_id = auth.uid() and public.can_write());
create policy "delete your own comments, admins any" on public.comments for delete to authenticated
  using (author_id = auth.uid() or public.is_admin());

create policy "send reports" on public.reports for insert to authenticated with check (reporter_id = auth.uid());
create policy "admins read reports" on public.reports for select to authenticated using (public.is_admin());
create policy "admins resolve reports" on public.reports for update to authenticated using (public.is_admin());

create policy "your own blocks" on public.blocks for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ---------- anime selfies ----------
-- Only pictures taken in the anime studio are uploaded (the app has no real-photo upload).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('selfies', 'selfies', true, 400000, array['image/webp', 'image/png', 'image/jpeg'])
on conflict (id) do nothing;
create policy "upload your own selfies" on storage.objects for insert to authenticated
  with check (bucket_id = 'selfies' and (storage.foldername(name))[1] = auth.uid()::text and public.can_write());
create policy "delete your own selfies" on storage.objects for delete to authenticated
  using (bucket_id = 'selfies' and (storage.foldername(name))[1] = auth.uid()::text);

-- To make someone an admin, run in the SQL editor (with their made-up name):
--   update public.profiles set role = 'admin' where handle = 'TheirName';
