-- LA DERNIÈRE CÈNE — base de données Supabase
-- À exécuter dans Supabase > SQL Editor.
-- Activez Anonymous Sign-Ins dans Authentication > Providers avant utilisation.

create extension if not exists pgcrypto;

create table if not exists public.rooms (
  id uuid primary key default gen_random_uuid(),
  code text unique not null,
  host_user_id uuid not null,
  host_player_id uuid,
  version text not null check (version in ('small','large')),
  director text not null check (director in ('automatic','host')),
  phase text not null default 'lobby' check (phase in ('lobby','intro','night','day','finished')),
  created_at timestamptz not null default now()
);

create table if not exists public.room_players (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id) on delete cascade,
  user_id uuid not null,
  nickname text not null,
  is_host boolean not null default false,
  is_alive boolean not null default true,
  intro_skipped boolean not null default false,
  joined_at timestamptz not null default now(),
  unique(room_id,user_id),
  unique(room_id,nickname)
);

create table if not exists public.private_roles (
  player_id uuid primary key references public.room_players(id) on delete cascade,
  role_name text not null
);

alter table public.rooms enable row level security;
alter table public.room_players enable row level security;
alter table public.private_roles enable row level security;

-- Le client peut lire les rooms et la liste publique des joueurs.
create policy "rooms readable" on public.rooms for select to authenticated using (true);
create policy "players readable" on public.room_players for select to authenticated using (true);
-- Les rôles secrets ne sont lisibles que par leur propriétaire.
create policy "own role readable" on public.private_roles for select to authenticated
using (exists (select 1 from public.room_players p where p.id = player_id and p.user_id = auth.uid()));

create or replace function public.make_room_code()
returns text language plpgsql as $$
declare v_code text;
begin
  loop
    v_code := upper(substr(encode(gen_random_bytes(5),'hex'),1,6));
    exit when not exists(select 1 from public.rooms where code=v_code);
  end loop;
  return v_code;
end; $$;

create or replace function public.create_room(p_nickname text,p_version text,p_director text)
returns jsonb language plpgsql security definer set search_path=public as $$
declare v_room rooms; v_player room_players;
begin
  if auth.uid() is null then raise exception 'Connecte-toi pour créer une salle.'; end if;
  if length(trim(p_nickname)) not between 1 and 18 then raise exception 'Pseudonyme invalide.'; end if;
  if p_version not in ('small','large') then raise exception 'Version invalide.'; end if;
  if p_director not in ('automatic','host') then raise exception 'Mode de direction invalide.'; end if;
  insert into rooms(code,host_user_id,version,director)
  values(make_room_code(),auth.uid(),p_version,p_director) returning * into v_room;
  insert into room_players(room_id,user_id,nickname,is_host)
  values(v_room.id,auth.uid(),trim(p_nickname),true) returning * into v_player;
  update rooms set host_player_id=v_player.id where id=v_room.id;
  return jsonb_build_object('room_id',v_room.id,'player_id',v_player.id,'code',v_room.code);
end; $$;

create or replace function public.join_room(p_room_code text,p_nickname text)
returns jsonb language plpgsql security definer set search_path=public as $$
declare v_room rooms; v_player room_players; v_count integer; v_limit integer;
begin
  if auth.uid() is null then raise exception 'Connecte-toi pour rejoindre une salle.'; end if;
  if length(trim(p_nickname)) not between 1 and 18 then raise exception 'Pseudonyme invalide.'; end if;
  select * into v_room from rooms where code=upper(trim(p_room_code)) for update;
  if not found then raise exception 'Cette room est introuvable.'; end if;
  if v_room.phase <> 'lobby' then raise exception 'Cette partie a déjà commencé.'; end if;
  v_limit := case when v_room.version='small' then 7 else 12 end;
  select count(*) into v_count from room_players where room_id=v_room.id;
  if v_count >= v_limit then raise exception 'Cette room est complète.'; end if;
  if exists(select 1 from room_players where room_id=v_room.id and user_id=auth.uid()) then
    select * into v_player from room_players where room_id=v_room.id and user_id=auth.uid();
  else
    insert into room_players(room_id,user_id,nickname)
    values(v_room.id,auth.uid(),trim(p_nickname)) returning * into v_player;
  end if;
  return jsonb_build_object('room_id',v_room.id,'player_id',v_player.id,'code',v_room.code);
end; $$;

create or replace function public.start_room(p_room_code text)
returns void language plpgsql security definer set search_path=public as $$
declare v_room rooms; v_count integer; v_roles text[]; v_player record; v_role text; v_i integer:=1;
begin
  select * into v_room from rooms where code=upper(trim(p_room_code)) for update;
  if not found then raise exception 'Room introuvable.'; end if;
  if v_room.host_user_id <> auth.uid() then raise exception 'Seul le créateur peut lancer la partie.'; end if;
  if v_room.phase <> 'lobby' then raise exception 'La partie a déjà commencé.'; end if;
  select count(*) into v_count from room_players where room_id=v_room.id;
  if v_count < 4 then raise exception 'Il faut au moins 4 joueurs.'; end if;
  if v_room.version='small' then
    if v_count > 7 then raise exception 'La version 4–7 accepte au maximum 7 joueurs.'; end if;
    v_roles := array['Jean — Le Capitaine','Thomas — Le Voyant','Pierre — Le Chasseur','Judas'];
  else
    if v_count < 8 or v_count > 12 then raise exception 'La version 8–12 nécessite 8 à 12 joueurs.'; end if;
    v_roles := array['Jean — Le Capitaine','Thomas — Le Voyant','Pierre — Le Chasseur','Matthieu — Le Collecteur','Jacques — Le Veilleur','Judas','Judas'];
  end if;
  for v_i in 1..(v_count-cardinality(v_roles)) loop
    v_roles := array_append(v_roles,'Disciple fidèle');
  end loop;
  -- Mélange des rôles avant attribution.
  select array_agg(role_name order by random()) into v_roles
  from unnest(v_roles) as role_name;
  v_i := 1;
  for v_player in select id from room_players where room_id=v_room.id order by joined_at loop
    v_role := v_roles[v_i];
    insert into private_roles(player_id,role_name) values(v_player.id,v_role);
    v_i := v_i + 1;
  end loop;
  update rooms set phase='intro' where id=v_room.id;
end; $$;

create or replace function public.get_my_role(p_room_code text)
returns jsonb language plpgsql security definer set search_path=public as $$
declare v_result jsonb;
begin
  select jsonb_build_object('role_name',pr.role_name)
  into v_result
  from private_roles pr
  join room_players p on p.id=pr.player_id
  join rooms r on r.id=p.room_id
  where r.code=upper(trim(p_room_code)) and p.user_id=auth.uid();
  if v_result is null then raise exception 'Rôle indisponible.'; end if;
  return v_result;
end; $$;

create or replace function public.skip_intro(p_room_code text)
returns void language plpgsql security definer set search_path=public as $$
declare v_room rooms; v_player room_players; v_total integer; v_skipped integer;
begin
  select * into v_room from rooms where code=upper(trim(p_room_code)) for update;
  if not found or v_room.phase <> 'intro' then raise exception 'Introduction indisponible.'; end if;
  select * into v_player from room_players where room_id=v_room.id and user_id=auth.uid();
  if not found then raise exception 'Tu ne fais pas partie de cette room.'; end if;
  update room_players set intro_skipped=true where id=v_player.id;
  select count(*) into v_total from room_players where room_id=v_room.id;
  select count(*) into v_skipped from room_players where room_id=v_room.id and intro_skipped;
  if v_skipped >= v_total then update rooms set phase='night' where id=v_room.id; end if;
end; $$;

create or replace function public.leave_room(p_room_code text)
returns void language plpgsql security definer set search_path=public as $$
declare v_room rooms;
begin
  select * into v_room from rooms where code=upper(trim(p_room_code));
  if not found then return; end if;
  delete from room_players where room_id=v_room.id and user_id=auth.uid();
  if not exists(select 1 from room_players where room_id=v_room.id) then
    delete from rooms where id=v_room.id;
  elsif v_room.host_user_id=auth.uid() then
    update rooms set host_user_id=(select user_id from room_players where room_id=v_room.id order by joined_at limit 1),
                     host_player_id=(select id from room_players where room_id=v_room.id order by joined_at limit 1)
    where id=v_room.id;
    update room_players set is_host=false where room_id=v_room.id;
    update room_players set is_host=true where id=(select host_player_id from rooms where id=v_room.id);
  end if;
end; $$;

grant execute on function public.create_room(text,text,text) to authenticated;
grant execute on function public.join_room(text,text) to authenticated;
grant execute on function public.start_room(text) to authenticated;
grant execute on function public.get_my_role(text) to authenticated;
grant execute on function public.skip_intro(text) to authenticated;
grant execute on function public.leave_room(text) to authenticated;

-- Realtime : ajoutez rooms et room_players à la publication supabase_realtime
-- via Database > Replication si elles n'y figurent pas déjà.
