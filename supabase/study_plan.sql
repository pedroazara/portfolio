-- =====================================================================
-- Aba "Estudos" do painel: planos de estudo com horas e checklist por tema.
--
-- Como usar: painel do Supabase > SQL Editor > New query > cole tudo
-- isto > Run. É seguro rodar mais de uma vez, inclusive por cima da
-- versão anterior (painel-estudo.sql), se ela já tiver sido rodada.
--
-- Diferente das outras ferramentas do painel, aqui cada linha tem dono
-- (user_id) e a RLS só deixa o próprio dono ler e escrever. Nada vai
-- para `anon`, então nada disso aparece no portfólio público.
--
-- Os temas do plano da Sapê não vêm aqui: a aba oferece um botão para
-- carregá-los na primeira vez, já com o seu usuário como dono.
-- =====================================================================

begin;

-- 1. Temas ---------------------------------------------------------------

create table if not exists public.study_topics (
  id            bigint generated always as identity primary key,
  user_id       uuid not null default auth.uid() references auth.users (id) on delete cascade,
  plan          text not null default 'sape',
  position      smallint not null,
  title         text not null,
  hours_before  numeric(5,1) not null default 0,   -- horas antes do 1º dia
  hours_after   numeric(5,1) not null default 0,   -- horas depois de entrar
  status        text not null default 'a_fazer'
                check (status in ('a_fazer', 'fazendo', 'feito')),
  notes         text,
  created_at    timestamptz not null default now(),
  unique (user_id, plan, position)
);

-- Checklist do tema: [{ "id": "...", "text": "...", "done": false }, ...]
alter table public.study_topics
  add column if not exists checklist jsonb not null default '[]'::jsonb;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'study_topics_checklist_array'
  ) then
    alter table public.study_topics
      add constraint study_topics_checklist_array
      check (jsonb_typeof(checklist) = 'array' and jsonb_array_length(checklist) <= 100);
  end if;
end;
$$;

-- 2. Sessões de estudo ---------------------------------------------------

create table if not exists public.study_sessions (
  id          bigint generated always as identity primary key,
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  topic_id    bigint not null references public.study_topics (id) on delete cascade,
  studied_on  date not null default current_date,
  minutes     integer not null check (minutes > 0 and minutes <= 720),
  notes       text,
  created_at  timestamptz not null default now()
);

create index if not exists study_sessions_topic_idx on public.study_sessions (topic_id);
create index if not exists study_sessions_user_day_idx on public.study_sessions (user_id, studied_on);

-- 3. RLS: cada usuário só vê e mexe no que é dele ------------------------

alter table public.study_topics   enable row level security;
alter table public.study_sessions enable row level security;

drop policy if exists "topics: dono" on public.study_topics;
create policy "topics: dono" on public.study_topics
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists "sessions: dono" on public.study_sessions;
create policy "sessions: dono" on public.study_sessions
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.study_topics t
      where t.id = topic_id and t.user_id = (select auth.uid())
    )
  );

revoke all on public.study_topics, public.study_sessions from anon;
grant select, insert, update, delete on public.study_topics, public.study_sessions to authenticated;

-- 4. Progresso por tema (respeita a RLS de quem consulta) -----------------
-- A aba calcula o progresso sozinha; a visão fica para consultas no SQL
-- Editor e para agentes.

create or replace view public.study_progress
with (security_invoker = true) as
select
  t.id,
  t.plan,
  t.position,
  t.title,
  t.status,
  t.hours_before,
  t.hours_after,
  round(coalesce(sum(s.minutes), 0) / 60.0, 1) as hours_done,
  max(s.studied_on)                            as last_studied
from public.study_topics t
left join public.study_sessions s on s.topic_id = t.id
group by t.id;

revoke all on public.study_progress from anon;
grant select on public.study_progress to authenticated;

notify pgrst, 'reload schema';

commit;
