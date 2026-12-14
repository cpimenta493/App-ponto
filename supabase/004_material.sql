-- ObraFácil: controlo de material por obra.
-- Regra: os dados da obra são partilhados. Todos veem e todos podem criar, editar e apagar.
-- Cada movimento guarda quem o registou e quem o alterou por último.
-- Correr uma vez no Supabase: SQL Editor > New query > colar > Run.

create table if not exists public.materiais (
  id          uuid primary key default gen_random_uuid(),
  obra_id     uuid not null references public.obras(id) on delete cascade,
  nome        text not null,
  unidade     text not null default 'un',
  notas       text,
  criado_por  uuid references public.trabalhadores(id) default auth.uid(),
  criado_em   timestamptz not null default now(),
  unique (obra_id, nome)
);

create table if not exists public.movimentos_material (
  id            uuid primary key default gen_random_uuid(),
  material_id   uuid not null references public.materiais(id) on delete cascade,
  obra_id       uuid not null references public.obras(id) on delete cascade,
  tipo          text not null check (tipo in ('entrada', 'saida')),
  quantidade    numeric(12, 2) not null check (quantidade > 0),
  data          timestamptz not null default now(),
  nota          text,
  criado_por    uuid references public.trabalhadores(id) default auth.uid(),
  criado_em     timestamptz not null default now(),
  alterado_por  uuid references public.trabalhadores(id),
  alterado_em   timestamptz
);
create index if not exists movimentos_obra on public.movimentos_material (obra_id, data);
create index if not exists movimentos_material_idx on public.movimentos_material (material_id);

-- Quem alterou por último
create or replace function public.marcar_alteracao_material()
returns trigger language plpgsql as $$
begin
  new.alterado_por = auth.uid();
  new.alterado_em = now();
  new.criado_por = old.criado_por;  -- o autor original não muda
  return new;
end $$;
drop trigger if exists movimentos_alterado on public.movimentos_material;
create trigger movimentos_alterado before update on public.movimentos_material
  for each row execute function public.marcar_alteracao_material();

alter table public.materiais enable row level security;
alter table public.movimentos_material enable row level security;

-- Partilhado: qualquer utilizador ativo vê e edita
create or replace function public.e_ativo()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select ativo from public.trabalhadores where id = auth.uid()), false);
$$;

drop policy if exists "material partilhado" on public.materiais;
create policy "material partilhado" on public.materiais
  for all to authenticated using (public.e_ativo()) with check (public.e_ativo());
drop policy if exists "movimentos partilhados" on public.movimentos_material;
create policy "movimentos partilhados" on public.movimentos_material
  for all to authenticated using (public.e_ativo()) with check (public.e_ativo());
