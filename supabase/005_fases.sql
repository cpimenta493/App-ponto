-- ObraFácil: fases de obra com fotos.
-- Dados da obra partilhados: todos os utilizadores ativos veem e editam. Fica registado quem criou e quem alterou.
-- Correr uma vez no Supabase: SQL Editor > New query > colar > Run (depois do 004_material.sql).

create table if not exists public.fases (
  id               uuid primary key default gen_random_uuid(),
  obra_id          uuid not null references public.obras(id) on delete cascade,
  nome             text not null,
  ordem            integer not null default 0,
  estado           text not null default 'por_iniciar' check (estado in ('por_iniciar', 'em_curso', 'concluida')),
  percentagem      integer not null default 0 check (percentagem between 0 and 100),
  inicio_previsto  date,
  fim_previsto     date,
  inicio_real      date,
  fim_real         date,
  notas            text,
  criado_por       uuid references public.trabalhadores(id) default auth.uid(),
  criado_em        timestamptz not null default now(),
  alterado_por     uuid references public.trabalhadores(id),
  alterado_em      timestamptz
);
create index if not exists fases_obra on public.fases (obra_id, ordem);

create table if not exists public.fotos_fase (
  id          uuid primary key default gen_random_uuid(),
  fase_id     uuid not null references public.fases(id) on delete cascade,
  obra_id     uuid not null references public.obras(id) on delete cascade,
  caminho     text not null,          -- ficheiro no Storage (bucket "fotos")
  legenda     text,
  criado_por  uuid references public.trabalhadores(id) default auth.uid(),
  criado_em   timestamptz not null default now()
);
create index if not exists fotos_fase_idx on public.fotos_fase (fase_id);

create or replace function public.marcar_alteracao_fase()
returns trigger language plpgsql as $$
begin
  new.alterado_por = auth.uid();
  new.alterado_em = now();
  new.criado_por = old.criado_por;
  return new;
end $$;
drop trigger if exists fases_alterado on public.fases;
create trigger fases_alterado before update on public.fases
  for each row execute function public.marcar_alteracao_fase();

alter table public.fases enable row level security;
alter table public.fotos_fase enable row level security;
drop policy if exists "fases partilhadas" on public.fases;
create policy "fases partilhadas" on public.fases
  for all to authenticated using (public.e_ativo()) with check (public.e_ativo());
drop policy if exists "fotos partilhadas" on public.fotos_fase;
create policy "fotos partilhadas" on public.fotos_fase
  for all to authenticated using (public.e_ativo()) with check (public.e_ativo());

-- Ficheiros das fotos (privados: só utilizadores ativos com sessão iniciada)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('fotos', 'fotos', false, 10485760, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

drop policy if exists "fotos ver" on storage.objects;
create policy "fotos ver" on storage.objects
  for select to authenticated using (bucket_id = 'fotos' and public.e_ativo());
drop policy if exists "fotos enviar" on storage.objects;
create policy "fotos enviar" on storage.objects
  for insert to authenticated with check (bucket_id = 'fotos' and public.e_ativo());
drop policy if exists "fotos apagar" on storage.objects;
create policy "fotos apagar" on storage.objects
  for delete to authenticated using (bucket_id = 'fotos' and public.e_ativo());
