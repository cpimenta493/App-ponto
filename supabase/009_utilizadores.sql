-- ObraFácil: contas com nome de utilizador, criadas pelo administrador, e aprovação de inscrições por email.
-- Correr uma vez no Supabase (depois do 008). Precisa também da função "utilizadores" (supabase/functions/utilizadores).
--
-- Como funciona:
--  * Contas criadas pelo administrador: entram com nome de utilizador (ex.: "joao"). Por trás, a conta usa um
--    email interno joao@utilizador.obrafacil.pt que ninguém precisa de ter. Ficam logo ativas.
--  * Quem se inscreve sozinho com email fica "pendente" (sem acesso) até o administrador aceitar.
--  * As contas que já existem não mudam.

alter table public.trabalhadores add column if not exists utilizador text;
alter table public.trabalhadores add column if not exists email_contacto text;
alter table public.trabalhadores add column if not exists pendente boolean not null default false;
create unique index if not exists trabalhadores_utilizador on public.trabalhadores (lower(utilizador));

create or replace function public.novo_trabalhador()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  pelo_admin boolean := coalesce((new.raw_app_meta_data->>'criado_admin')::boolean, false);
  interno boolean := new.email like '%@utilizador.obrafacil.pt';
begin
  insert into public.trabalhadores (id, nome, email, utilizador, ativo, pendente)
  values (
    new.id,
    coalesce(nullif(new.raw_user_meta_data->>'nome', ''), split_part(new.email, '@', 1)),
    case when interno then null else new.email end,
    case when interno then split_part(new.email, '@', 1) else null end,
    pelo_admin,          -- criada pelo administrador: ativa logo
    not pelo_admin       -- inscrição própria: espera aprovação
  );
  return new;
end $$;

-- Só um administrador pode mudar papel, ativo, admin, email, utilizador ou pendente.
-- (O próprio pode mudar o nome e o email de contacto.)
create or replace function public.proteger_trabalhador()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return new; end if;
  if not public.e_admin() and (
       new.admin is distinct from old.admin or new.papel is distinct from old.papel
    or new.ativo is distinct from old.ativo or new.email is distinct from old.email
    or new.utilizador is distinct from old.utilizador or new.pendente is distinct from old.pendente) then
    raise exception 'Só um administrador pode alterar estes dados.';
  end if;
  if old.id = auth.uid() and old.admin and not new.admin then
    raise exception 'Não pode retirar a si próprio o acesso de administrador.';
  end if;
  return new;
end $$;

-- Confirmação
select nome, email, utilizador, ativo, pendente, admin from public.trabalhadores order by nome;
