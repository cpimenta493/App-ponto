-- ObraFácil: administradores e gestão de utilizadores.
-- Correr uma vez no Supabase: SQL Editor > New query > colar > Run.

-- 1. Novas colunas
alter table public.trabalhadores add column if not exists admin boolean not null default false;
alter table public.trabalhadores add column if not exists email text;

-- Preencher o email das contas que já existem
update public.trabalhadores t set email = u.email from auth.users u where u.id = t.id and t.email is null;

-- Contas novas passam a guardar o email
create or replace function public.novo_trabalhador()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.trabalhadores (id, nome, email)
  values (new.id, coalesce(nullif(new.raw_user_meta_data->>'nome', ''), split_part(new.email, '@', 1)), new.email);
  return new;
end $$;

-- 2. Saber se quem está a usar a app é administrador
create or replace function public.e_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select admin and ativo from public.trabalhadores where id = auth.uid()), false);
$$;

-- 3. Só um administrador pode mudar papel, ativo, admin ou email
create or replace function public.proteger_trabalhador()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  -- Sem utilizador (SQL Editor do Supabase): permitido.
  if auth.uid() is null then return new; end if;
  if not public.e_admin() and (
       new.admin is distinct from old.admin or new.papel is distinct from old.papel
    or new.ativo is distinct from old.ativo or new.email is distinct from old.email) then
    raise exception 'Só um administrador pode alterar estes dados.';
  end if;
  if old.id = auth.uid() and old.admin and not new.admin then
    raise exception 'Não pode retirar a si próprio o acesso de administrador.';
  end if;
  return new;
end $$;
drop trigger if exists trabalhadores_proteger on public.trabalhadores;
create trigger trabalhadores_proteger before update on public.trabalhadores
  for each row execute function public.proteger_trabalhador();

-- 4. Permissões dos administradores
drop policy if exists "admin edita trabalhadores" on public.trabalhadores;
create policy "admin edita trabalhadores" on public.trabalhadores
  for update to authenticated using (public.e_admin()) with check (public.e_admin());

drop policy if exists "admin ve registos" on public.registos;
create policy "admin ve registos" on public.registos
  for select to authenticated using (public.e_admin());
drop policy if exists "admin gere registos" on public.registos;
create policy "admin gere registos" on public.registos
  for all to authenticated using (public.e_admin()) with check (public.e_admin());

-- 5. Contas desativadas deixam de poder registar
drop policy if exists "criar os meus registos" on public.registos;
create policy "criar os meus registos" on public.registos
  for insert to authenticated with check (
    trabalhador_id = auth.uid()
    and exists (select 1 from public.trabalhadores where id = auth.uid() and ativo));

-- 6. Carlos é administrador (a conta tem de já existir na app)
update public.trabalhadores set admin = true, papel = 'responsavel'
  where lower(email) = 'carlospimenta493@gmail.com';

-- Confirmação: deve aparecer uma linha com admin = true
select nome, email, papel, admin from public.trabalhadores where admin;
