-- 교실 재판소 Phase 2: 선택적 QR 실시간 교실 투표
-- 적용: Supabase SQL 편집기 또는 `supabase db push`

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

create table if not exists public.court_rooms (
  code text primary key check (code ~ '^[A-HJ-NP-Z2-9]{6}$'),
  case_id text not null check (case_id ~ '^c(0[1-9]|1[0-9]|2[0-4])$'),
  host_token_hash text not null,
  phase text not null default 'open' check (phase in ('open', 'closed', 'revealed')),
  expected_count smallint not null default 30 check (expected_count between 2 and 30),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '24 hours'
);

create table if not exists public.court_votes (
  id bigserial primary key,
  room_code text not null references public.court_rooms(code) on delete cascade,
  case_id text not null check (case_id ~ '^c(0[1-9]|1[0-9]|2[0-4])$'),
  voter_id uuid not null,
  choice text not null check (choice in ('a', 'b', 'abstain')),
  created_at timestamptz not null default now(),
  unique (room_code, case_id, voter_id)
);

create index if not exists court_votes_room_case_idx
  on public.court_votes (room_code, case_id);
create index if not exists court_rooms_expires_idx
  on public.court_rooms (expires_at);

-- RLS: 정책을 만들지 않고 테이블 권한을 모두 회수해 anon/authenticated의 직접 조회를 막는다.
alter table public.court_rooms enable row level security;
alter table public.court_votes enable row level security;
revoke all on table public.court_rooms from public, anon, authenticated;
revoke all on table public.court_votes from public, anon, authenticated;
revoke all on sequence public.court_votes_id_seq from public, anon, authenticated;

-- 교사: 방 생성 (6자리 코드, 호스트 토큰은 bcrypt 해시만 저장)
create or replace function public.court_create_room(
  p_case_id text,
  p_expected_count integer,
  p_host_token text
)
returns text
language plpgsql
security definer
set search_path = extensions, public, pg_temp
as $$
declare
  v_alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_code text;
  v_attempt integer;
  v_i integer;
  v_byte integer;
  v_hash text;
begin
  if p_case_id is null or p_case_id !~ '^c(0[1-9]|1[0-9]|2[0-4])$' then
    raise exception 'INVALID_INPUT';
  end if;
  if p_expected_count is null or p_expected_count < 2 or p_expected_count > 30 then
    raise exception 'INVALID_INPUT';
  end if;
  if p_host_token is null or length(p_host_token) < 16 or length(p_host_token) > 120 then
    raise exception 'INVALID_INPUT';
  end if;

  v_hash := crypt(p_host_token, gen_salt('bf', 8));

  for v_attempt in 1..10 loop
    v_code := '';
    for v_i in 1..6 loop
      v_byte := get_byte(gen_random_bytes(1), 0);
      v_code := v_code || substr(v_alphabet, (v_byte % 32) + 1, 1);
    end loop;
    begin
      insert into public.court_rooms (code, case_id, host_token_hash, expected_count)
      values (v_code, p_case_id, v_hash, p_expected_count);
      return v_code;
    exception
      when unique_violation then
        continue;
    end;
  end loop;

  raise exception 'ROOM_CODE_EXHAUSTED';
end;
$$;

-- 학생/누구나: 방의 공개 상태. 집계는 phase = 'revealed'일 때만 포함한다.
create or replace function public.court_public_room(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = extensions, public, pg_temp
as $$
declare
  v_room public.court_rooms%rowtype;
  v_joined integer;
  v_result jsonb;
  v_a integer;
  v_b integer;
  v_abstain integer;
begin
  if p_code is null or p_code !~ '^[A-HJ-NP-Z2-9]{6}$' then
    raise exception 'ROOM_NOT_FOUND';
  end if;

  select * into v_room from public.court_rooms where code = p_code;
  if not found then
    raise exception 'ROOM_NOT_FOUND';
  end if;
  if v_room.expires_at <= now() then
    raise exception 'ROOM_EXPIRED';
  end if;

  select count(*)::integer into v_joined
  from public.court_votes
  where room_code = p_code and case_id = v_room.case_id;

  v_result := jsonb_build_object(
    'case_id', v_room.case_id,
    'phase', v_room.phase,
    'expected_count', v_room.expected_count,
    'joined', v_joined,
    'expires_at', v_room.expires_at
  );

  if v_room.phase = 'revealed' then
    select
      count(*) filter (where choice = 'a')::integer,
      count(*) filter (where choice = 'b')::integer,
      count(*) filter (where choice = 'abstain')::integer
    into v_a, v_b, v_abstain
    from public.court_votes
    where room_code = p_code and case_id = v_room.case_id;

    v_result := v_result || jsonb_build_object(
      'counts', jsonb_build_object('a', v_a, 'b', v_b, 'abstain', v_abstain)
    );
  end if;

  return v_result;
end;
$$;

-- 학생: 1표 제출. 같은 기기(동일 voter_id)의 재시도는 상태와 무관하게 idempotent하게 처리한다.
create or replace function public.court_submit_vote(
  p_code text,
  p_case_id text,
  p_voter_id uuid,
  p_choice text
)
returns jsonb
language plpgsql
security definer
set search_path = extensions, public, pg_temp
as $$
declare
  v_room public.court_rooms%rowtype;
  v_exists boolean;
  v_joined integer;
begin
  if p_code is null or p_code !~ '^[A-HJ-NP-Z2-9]{6}$'
     or p_case_id is null or p_case_id !~ '^c(0[1-9]|1[0-9]|2[0-4])$'
     or p_voter_id is null
     or p_choice is null or p_choice not in ('a', 'b', 'abstain') then
    raise exception 'INVALID_INPUT';
  end if;

  select * into v_room from public.court_rooms where code = p_code for share;
  if not found then
    raise exception 'ROOM_NOT_FOUND';
  end if;
  if v_room.expires_at <= now() then
    raise exception 'ROOM_EXPIRED';
  end if;
  if p_case_id <> v_room.case_id then
    raise exception 'CASE_MISMATCH';
  end if;

  select exists(
    select 1 from public.court_votes
    where room_code = p_code and case_id = p_case_id and voter_id = p_voter_id
  ) into v_exists;

  if not v_exists then
    if v_room.phase = 'closed' then
      raise exception 'ROOM_CLOSED';
    end if;
    if v_room.phase = 'revealed' then
      raise exception 'ROOM_REVEALED';
    end if;
    insert into public.court_votes (room_code, case_id, voter_id, choice)
    values (p_code, p_case_id, p_voter_id, p_choice)
    on conflict (room_code, case_id, voter_id) do nothing;
  end if;

  select count(*)::integer into v_joined
  from public.court_votes
  where room_code = p_code and case_id = p_case_id;

  return jsonb_build_object('joined', v_joined);
end;
$$;

-- 교사: 현재 사건의 집계와 참여 수 (호스트 토큰 필요)
create or replace function public.court_tally(
  p_code text,
  p_host_token text
)
returns jsonb
language plpgsql
security definer
set search_path = extensions, public, pg_temp
as $$
declare
  v_room public.court_rooms%rowtype;
  v_a integer;
  v_b integer;
  v_abstain integer;
  v_joined integer;
begin
  if p_code is null or p_code !~ '^[A-HJ-NP-Z2-9]{6}$' then
    raise exception 'ROOM_NOT_FOUND';
  end if;
  select * into v_room from public.court_rooms where code = p_code;
  if not found then
    raise exception 'ROOM_NOT_FOUND';
  end if;
  if v_room.expires_at <= now() then
    raise exception 'ROOM_EXPIRED';
  end if;
  if p_host_token is null
     or crypt(p_host_token, v_room.host_token_hash) <> v_room.host_token_hash then
    raise exception 'HOST_AUTH_FAILED';
  end if;

  select
    count(*) filter (where choice = 'a')::integer,
    count(*) filter (where choice = 'b')::integer,
    count(*) filter (where choice = 'abstain')::integer,
    count(*)::integer
  into v_a, v_b, v_abstain, v_joined
  from public.court_votes
  where room_code = p_code and case_id = v_room.case_id;

  return jsonb_build_object(
    'joined', v_joined,
    'counts', jsonb_build_object('a', v_a, 'b', v_b, 'abstain', v_abstain)
  );
end;
$$;

-- 교사: 투표 마감 (공개 전 closed, 이미 공개된 방은 종료)
create or replace function public.court_close(
  p_code text,
  p_host_token text
)
returns void
language plpgsql
security definer
set search_path = extensions, public, pg_temp
as $$
declare
  v_room public.court_rooms%rowtype;
begin
  if p_code is null or p_code !~ '^[A-HJ-NP-Z2-9]{6}$' then
    raise exception 'ROOM_NOT_FOUND';
  end if;
  select * into v_room from public.court_rooms where code = p_code for update;
  if not found then
    raise exception 'ROOM_NOT_FOUND';
  end if;
  if v_room.expires_at <= now() then
    raise exception 'ROOM_EXPIRED';
  end if;
  if p_host_token is null
     or crypt(p_host_token, v_room.host_token_hash) <> v_room.host_token_hash then
    raise exception 'HOST_AUTH_FAILED';
  end if;

  update public.court_rooms set phase = 'closed' where code = p_code and phase <> 'closed';
end;
$$;

-- 교사: 결과 공개. open/closed 모두에서 가능하고, 이미 공개된 방은 집계를 그대로 반환한다.
create or replace function public.court_reveal(
  p_code text,
  p_host_token text
)
returns jsonb
language plpgsql
security definer
set search_path = extensions, public, pg_temp
as $$
declare
  v_room public.court_rooms%rowtype;
  v_a integer;
  v_b integer;
  v_abstain integer;
begin
  if p_code is null or p_code !~ '^[A-HJ-NP-Z2-9]{6}$' then
    raise exception 'ROOM_NOT_FOUND';
  end if;
  select * into v_room from public.court_rooms where code = p_code for update;
  if not found then
    raise exception 'ROOM_NOT_FOUND';
  end if;
  if v_room.expires_at <= now() then
    raise exception 'ROOM_EXPIRED';
  end if;
  if p_host_token is null
     or crypt(p_host_token, v_room.host_token_hash) <> v_room.host_token_hash then
    raise exception 'HOST_AUTH_FAILED';
  end if;

  if v_room.phase <> 'revealed' then
    update public.court_rooms set phase = 'revealed' where code = p_code;
  end if;

  select
    count(*) filter (where choice = 'a')::integer,
    count(*) filter (where choice = 'b')::integer,
    count(*) filter (where choice = 'abstain')::integer
  into v_a, v_b, v_abstain
  from public.court_votes
  where room_code = p_code and case_id = v_room.case_id;

  return jsonb_build_object('a', v_a, 'b', v_b, 'abstain', v_abstain);
end;
$$;

-- 교사: 같은 방에서 새 사건 시작. 이전 사건 표는 남기고(사건별 1회), 표가 이미 있는 사건은 다시 시작할 수 없다.
create or replace function public.court_start_case(
  p_code text,
  p_host_token text,
  p_case_id text
)
returns jsonb
language plpgsql
security definer
set search_path = extensions, public, pg_temp
as $$
declare
  v_room public.court_rooms%rowtype;
begin
  if p_code is null or p_code !~ '^[A-HJ-NP-Z2-9]{6}$' then
    raise exception 'ROOM_NOT_FOUND';
  end if;
  if p_case_id is null or p_case_id !~ '^c(0[1-9]|1[0-9]|2[0-4])$' then
    raise exception 'INVALID_INPUT';
  end if;

  select * into v_room from public.court_rooms where code = p_code for update;
  if not found then
    raise exception 'ROOM_NOT_FOUND';
  end if;
  if v_room.expires_at <= now() then
    raise exception 'ROOM_EXPIRED';
  end if;
  if p_host_token is null
     or crypt(p_host_token, v_room.host_token_hash) <> v_room.host_token_hash then
    raise exception 'HOST_AUTH_FAILED';
  end if;
  if p_case_id = v_room.case_id then
    raise exception 'CASE_ALREADY_USED';
  end if;
  if exists(
    select 1 from public.court_votes
    where room_code = p_code and case_id = p_case_id
  ) then
    raise exception 'CASE_ALREADY_USED';
  end if;

  update public.court_rooms
  set case_id = p_case_id, phase = 'open'
  where code = p_code;

  return jsonb_build_object('case_id', p_case_id, 'phase', 'open');
end;
$$;

-- 만료 방 정리: 스케줄러(service_role/postgres)만 실행한다.
create or replace function public.court_cleanup_expired()
returns integer
language plpgsql
security definer
set search_path = extensions, public, pg_temp
as $$
declare
  v_deleted integer;
begin
  delete from public.court_rooms where expires_at < now();
  get diagnostics v_deleted = row_count;
  return v_deleted;
end;
$$;

-- 함수 실행 권한: anon에는 공개 RPC만 허용한다.
revoke all on function public.court_create_room(text, integer, text) from public;
revoke all on function public.court_public_room(text) from public;
revoke all on function public.court_submit_vote(text, text, uuid, text) from public;
revoke all on function public.court_tally(text, text) from public;
revoke all on function public.court_close(text, text) from public;
revoke all on function public.court_reveal(text, text) from public;
revoke all on function public.court_start_case(text, text, text) from public;
revoke all on function public.court_cleanup_expired() from public, anon, authenticated;
grant execute on function public.court_cleanup_expired() to service_role;

grant execute on function public.court_create_room(text, integer, text) to anon;
grant execute on function public.court_public_room(text) to anon;
grant execute on function public.court_submit_vote(text, text, uuid, text) to anon;
grant execute on function public.court_tally(text, text) to anon;
grant execute on function public.court_close(text, text) to anon;
grant execute on function public.court_reveal(text, text) to anon;
grant execute on function public.court_start_case(text, text, text) to anon;

-- pg_cron이 준비된 프로젝트에서는 매시 정각에 만료 방을 정리한다.
do $do$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule(
      'classroom-court-cleanup',
      '0 * * * *',
      $schedule$select public.court_cleanup_expired();$schedule$
    );
  end if;
end;
$do$;
