-- ObraFácil: acesso à aba Obras controlado pelo administrador.
--   Por defeito, um trabalhador só tem Início, Calendário (o seu ponto) e Definições.
--   O administrador liga "Acesso a Obras" a quem quiser. Responsáveis e administradores têm sempre acesso.
-- Correr uma vez no Supabase (depois do 009).

alter table public.trabalhadores add column if not exists acesso_obras boolean not null default false;

-- Quem pode ver e editar os dados das obras (material, fases, fotos, ficheiros)
create or replace function public.pode_obras()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select ativo and (admin or papel = 'responsavel' or acesso_obras)
                   from public.trabalhadores where id = auth.uid()), false);
$$;

drop policy if exists "material partilhado" on public.materiais;
create policy "material partilhado" on public.materiais
  for all to authenticated using (public.pode_obras()) with check (public.pode_obras());
drop policy if exists "movimentos partilhados" on public.movimentos_material;
create policy "movimentos partilhados" on public.movimentos_material
  for all to authenticated using (public.pode_obras()) with check (public.pode_obras());
drop policy if exists "fases partilhadas" on public.fases;
create policy "fases partilhadas" on public.fases
  for all to authenticated using (public.pode_obras()) with check (public.pode_obras());
drop policy if exists "fotos partilhadas" on public.fotos_fase;
create policy "fotos partilhadas" on public.fotos_fase
  for all to authenticated using (public.pode_obras()) with check (public.pode_obras());
drop policy if exists "ficheiros partilhados" on public.ficheiros_obra;
create policy "ficheiros partilhados" on public.ficheiros_obra
  for all to authenticated using (public.pode_obras()) with check (public.pode_obras());

drop policy if exists "fotos ver" on storage.objects;
create policy "fotos ver" on storage.objects
  for select to authenticated using (bucket_id = 'fotos' and public.pode_obras());
drop policy if exists "fotos enviar" on storage.objects;
create policy "fotos enviar" on storage.objects
  for insert to authenticated with check (bucket_id = 'fotos' and public.pode_obras());
drop policy if exists "fotos apagar" on storage.objects;
create policy "fotos apagar" on storage.objects
  for delete to authenticated using (bucket_id = 'fotos' and public.pode_obras());
drop policy if exists "ficheiros ver" on storage.objects;
create policy "ficheiros ver" on storage.objects
  for select to authenticated using (bucket_id = 'ficheiros' and public.pode_obras());
drop policy if exists "ficheiros enviar" on storage.objects;
create policy "ficheiros enviar" on storage.objects
  for insert to authenticated with check (bucket_id = 'ficheiros' and public.pode_obras());
drop policy if exists "ficheiros apagar" on storage.objects;
create policy "ficheiros apagar" on storage.objects
  for delete to authenticated using (bucket_id = 'ficheiros' and public.pode_obras());

-- Só o administrador muda o acesso (acrescenta acesso_obras aos campos protegidos)
create or replace function public.proteger_trabalhador()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return new; end if;
  if not public.e_admin() and (
       new.admin is distinct from old.admin or new.papel is distinct from old.papel
    or new.ativo is distinct from old.ativo or new.email is distinct from old.email
    or new.utilizador is distinct from old.utilizador or new.pendente is distinct from old.pendente
    or new.acesso_obras is distinct from old.acesso_obras) then
    raise exception 'Só um administrador pode alterar estes dados.';
  end if;
  if old.id = auth.uid() and old.admin and not new.admin then
    raise exception 'Não pode retirar a si próprio o acesso de administrador.';
  end if;
  return new;
end $$;
