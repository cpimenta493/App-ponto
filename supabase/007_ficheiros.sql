-- ObraFácil: ficheiros da obra (PDFs, plantas, orçamentos, fotos, etc.).
-- Dados da obra partilhados: todos os utilizadores ativos veem, enviam e apagam.
-- Correr uma vez no Supabase: SQL Editor > New query > colar > Run (depois do 005_fases.sql).

create table if not exists public.ficheiros_obra (
  id          uuid primary key default gen_random_uuid(),
  obra_id     uuid not null references public.obras(id) on delete cascade,
  nome        text not null,          -- nome mostrado na app
  caminho     text not null,          -- ficheiro no Storage (bucket "ficheiros")
  tipo        text,                   -- ex.: application/pdf
  tamanho     bigint,
  criado_por  uuid references public.trabalhadores(id) default auth.uid(),
  criado_em   timestamptz not null default now()
);
create index if not exists ficheiros_obra_idx on public.ficheiros_obra (obra_id, criado_em desc);

alter table public.ficheiros_obra enable row level security;
drop policy if exists "ficheiros partilhados" on public.ficheiros_obra;
create policy "ficheiros partilhados" on public.ficheiros_obra
  for all to authenticated using (public.e_ativo()) with check (public.e_ativo());

-- Ficheiros privados (só utilizadores ativos com sessão iniciada), até 50 MB cada
insert into storage.buckets (id, name, public, file_size_limit)
values ('ficheiros', 'ficheiros', false, 52428800)
on conflict (id) do nothing;

drop policy if exists "ficheiros ver" on storage.objects;
create policy "ficheiros ver" on storage.objects
  for select to authenticated using (bucket_id = 'ficheiros' and public.e_ativo());
drop policy if exists "ficheiros enviar" on storage.objects;
create policy "ficheiros enviar" on storage.objects
  for insert to authenticated with check (bucket_id = 'ficheiros' and public.e_ativo());
drop policy if exists "ficheiros apagar" on storage.objects;
create policy "ficheiros apagar" on storage.objects
  for delete to authenticated using (bucket_id = 'ficheiros' and public.e_ativo());
