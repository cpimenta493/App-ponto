-- ObraFácil: o papel "responsável" passa a ter efeito.
--   Administrador: acesso a tudo (parte técnica: utilizadores; parte de obras).
--   Responsável:   parte de obras (obras e registos/folhas de ponto de toda a equipa).
--   Trabalhador:   só os seus registos.
-- Correr uma vez no Supabase: SQL Editor > New query > colar > Run (depois do 002_admin.sql).

create or replace function public.e_gestor()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select ativo and (admin or papel = 'responsavel')
                   from public.trabalhadores where id = auth.uid()), false);
$$;

-- Responsáveis e administradores veem os registos de toda a equipa
drop policy if exists "gestor ve registos" on public.registos;
create policy "gestor ve registos" on public.registos
  for select to authenticated using (public.e_gestor());

-- Só responsáveis e administradores criam e editam obras
drop policy if exists "criar obras" on public.obras;
create policy "criar obras" on public.obras
  for insert to authenticated with check (public.e_gestor());
drop policy if exists "editar obras" on public.obras;
create policy "editar obras" on public.obras
  for update to authenticated using (public.e_gestor()) with check (public.e_gestor());
