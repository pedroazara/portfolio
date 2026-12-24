-- Data opcional nas tarefas do painel (o dia em que a tarefa aparece no
-- calendário). Execute depois de admin_tools.sql. É seguro rodar de novo.
--
-- Como usar: painel do Supabase > SQL Editor > New query > cole tudo
-- isto > Run. As políticas de admin_tasks já cobrem a coluna nova.
begin;

alter table public.admin_tasks add column if not exists due_date date;

create index if not exists admin_tasks_due_date_idx
  on public.admin_tasks (due_date)
  where due_date is not null;

notify pgrst, 'reload schema';
commit;
