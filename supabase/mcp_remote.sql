-- =====================================================================
-- Cópias de segurança do servidor MCP remoto (/api/mcp).
--
-- Como usar: painel do Supabase > SQL Editor > New query > cole tudo
-- isto > Run. É seguro rodar mais de uma vez e não altera o conteúdo.
--
-- Antes de cada gravação, o servidor remoto guarda aqui o documento como
-- estava; restore_post e restore_project leem daqui. Sem esta tabela ele
-- se recusa a gravar (a leitura continua funcionando).
-- =====================================================================
begin;

create table if not exists public.portfolio_mcp_backups (
  id          bigint generated always as identity primary key,
  created_at  timestamptz not null default now(),
  owner       uuid not null default auth.uid(),
  name        text not null unique check (length(name) <= 200),
  data        jsonb not null
);

alter table public.portfolio_mcp_backups enable row level security;
revoke all on public.portfolio_mcp_backups from anon, authenticated;
grant select, insert, delete on public.portfolio_mcp_backups to authenticated;

-- Cada usuário só enxerga e apaga as próprias cópias.
drop policy if exists "portfolio_mcp_backups_owner" on public.portfolio_mcp_backups;
create policy "portfolio_mcp_backups_owner"
  on public.portfolio_mcp_backups for all to authenticated
  using (owner = (select auth.uid()))
  with check (owner = (select auth.uid()));

-- Retenção: as 50 cópias mais recentes de cada usuário.
create or replace function public.prune_portfolio_mcp_backups() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  delete from public.portfolio_mcp_backups
  where owner = new.owner and id not in (
    select id from public.portfolio_mcp_backups where owner = new.owner order by id desc limit 50);
  return null;
end $$;
drop trigger if exists portfolio_mcp_backups_prune on public.portfolio_mcp_backups;
create trigger portfolio_mcp_backups_prune
  after insert on public.portfolio_mcp_backups
  for each row execute function public.prune_portfolio_mcp_backups();

notify pgrst, 'reload schema';
commit;
select 'Cópias do MCP remoto instaladas.' as resultado;
