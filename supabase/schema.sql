-- App de Ponto: esquema da base de dados (Supabase / Postgres)
-- Correr uma vez no Supabase: SQL Editor > New query > colar > Run.

-- 1. Trabalhadores (um perfil por conta de utilizador)
create table if not exists public.trabalhadores (
  id          uuid primary key references auth.users(id) on delete cascade,
  nome        text not null,
  -- Papel informativo: ainda não muda permissões (passo 3 do plano).
  papel       text not null default 'trabalhador'
              check (papel in ('trabalhador', 'responsavel')),
  ativo       boolean not null default true,
  criado_em   timestamptz not null default now()
);

-- 2. Obras
create table if not exists public.obras (
  id          uuid primary key default gen_random_uuid(),
  nome        text not null unique,   -- ex.: "Posto Médico Arcos de Valdevez"
  morada      text,
  ativa       boolean not null default true,
  criado_em   timestamptz not null default now()
);

-- 3. Registos de ponto: cada linha = um par Entrada/Saída numa obra.
--    É exatamente a linha da folha de ponto (Data | Entrada | Saída | Trab. no dia).
create table if not exists public.registos (
  id              uuid primary key default gen_random_uuid(),
  trabalhador_id  uuid not null references public.trabalhadores(id) on delete cascade,
  obra_id         uuid not null references public.obras(id),
  entrada         timestamptz not null,
  saida           timestamptz,                 -- null = ainda a trabalhar
  -- "pendente" por defeito, como no extrato ("Inclui registos pendentes de aprovação").
  estado          text not null default 'pendente'
                  check (estado in ('pendente', 'aprovado')),
  nota            text,
  criado_em       timestamptz not null default now(),
  alterado_em     timestamptz not null default now(),
  check (saida is null or saida > entrada)
);

-- Só pode haver um registo aberto (sem saída) por trabalhador.
create unique index if not exists registos_um_aberto
  on public.registos (trabalhador_id) where saida is null;
-- Para gerar o PDF por obra e período (passo 2).
create index if not exists registos_obra_entrada on public.registos (obra_id, entrada);
create index if not exists registos_trab_entrada on public.registos (trabalhador_id, entrada);

-- Criar o perfil automaticamente quando alguém cria conta.
create or replace function public.novo_trabalhador()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.trabalhadores (id, nome)
  values (new.id, coalesce(nullif(new.raw_user_meta_data->>'nome', ''), split_part(new.email, '@', 1)));
  return new;
end $$;

drop trigger if exists ao_criar_conta on auth.users;
create trigger ao_criar_conta after insert on auth.users
  for each row execute function public.novo_trabalhador();

create or replace function public.tocar_alterado_em()
returns trigger language plpgsql as $$
begin new.alterado_em = now(); return new; end $$;

drop trigger if exists registos_alterado on public.registos;
create trigger registos_alterado before update on public.registos
  for each row execute function public.tocar_alterado_em();

-- Segurança (Row Level Security)
alter table public.trabalhadores enable row level security;
alter table public.obras         enable row level security;
alter table public.registos      enable row level security;

-- Todos os trabalhadores com sessão iniciada veem a equipa e as obras.
drop policy if exists "ver equipa" on public.trabalhadores;
create policy "ver equipa" on public.trabalhadores
  for select to authenticated using (true);
drop policy if exists "editar o proprio nome" on public.trabalhadores;
create policy "editar o proprio nome" on public.trabalhadores
  for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

-- Por agora qualquer membro pode criar/editar obras (o papel ainda não tem efeito).
drop policy if exists "ver obras" on public.obras;
create policy "ver obras" on public.obras
  for select to authenticated using (true);
drop policy if exists "criar obras" on public.obras;
create policy "criar obras" on public.obras
  for insert to authenticated with check (true);
drop policy if exists "editar obras" on public.obras;
create policy "editar obras" on public.obras
  for update to authenticated using (true);

-- Cada trabalhador vê, cria e corrige apenas os seus registos.
drop policy if exists "ver os meus registos" on public.registos;
create policy "ver os meus registos" on public.registos
  for select to authenticated using (trabalhador_id = auth.uid());
drop policy if exists "criar os meus registos" on public.registos;
create policy "criar os meus registos" on public.registos
  for insert to authenticated with check (trabalhador_id = auth.uid());
drop policy if exists "corrigir os meus registos" on public.registos;
create policy "corrigir os meus registos" on public.registos
  for update to authenticated
  using (trabalhador_id = auth.uid() and estado = 'pendente')
  with check (trabalhador_id = auth.uid() and estado = 'pendente');
drop policy if exists "apagar os meus registos" on public.registos;
create policy "apagar os meus registos" on public.registos
  for delete to authenticated
  using (trabalhador_id = auth.uid() and estado = 'pendente');
