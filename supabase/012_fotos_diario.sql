-- ObraFácil: fotos nos tópicos do Diário de obra.
-- Ficheiros no bucket privado "fotos" (já existe desde o 005; políticas pelo pode_obras() do 010).
-- Correr uma vez no Supabase (depois do 011).

create table if not exists public.fotos_diario (
  id          uuid primary key default gen_random_uuid(),
  topico_id   uuid not null references public.diario_obra(id) on delete cascade,
  obra_id     uuid not null references public.obras(id) on delete cascade,
  caminho     text not null,
  criado_por  uuid references public.trabalhadores(id) default auth.uid(),
  criado_em   timestamptz not null default now()
);
create index if not exists fotos_diario_idx on public.fotos_diario (topico_id);

alter table public.fotos_diario enable row level security;
drop policy if exists "fotos diario partilhadas" on public.fotos_diario;
create policy "fotos diario partilhadas" on public.fotos_diario
  for all to authenticated using (public.pode_obras()) with check (public.pode_obras());
