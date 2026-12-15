-- ObraFácil: Diário de Obra — tópicos por dia, com prioridade.
-- Dados da obra: quem tem acesso às obras (pode_obras()) vê e edita. Correr uma vez no Supabase (depois do 010).

create table if not exists public.diario_obra (
  id            uuid primary key default gen_random_uuid(),
  obra_id       uuid not null references public.obras(id) on delete cascade,
  data          date not null default current_date,
  texto         text not null,
  prioridade    text not null default 'media' check (prioridade in ('alta', 'media', 'baixa')),
  resolvido     boolean not null default false,
  criado_por    uuid references public.trabalhadores(id) default auth.uid(),
  criado_em     timestamptz not null default now(),
  alterado_por  uuid references public.trabalhadores(id),
  alterado_em   timestamptz
);
create index if not exists diario_obra_idx on public.diario_obra (obra_id, data desc);

create or replace function public.marcar_alteracao_diario()
returns trigger language plpgsql as $$
begin
  new.alterado_por = auth.uid();
  new.alterado_em = now();
  new.criado_por = old.criado_por;
  return new;
end $$;
drop trigger if exists diario_alterado on public.diario_obra;
create trigger diario_alterado before update on public.diario_obra
  for each row execute function public.marcar_alteracao_diario();

alter table public.diario_obra enable row level security;
drop policy if exists "diario partilhado" on public.diario_obra;
create policy "diario partilhado" on public.diario_obra
  for all to authenticated using (public.pode_obras()) with check (public.pode_obras());
