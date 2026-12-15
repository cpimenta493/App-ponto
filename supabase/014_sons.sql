-- ObraFácil: sons dos botões "Registar dias" e "WhatsApp", ligados ou desligados pelo administrador para cada pessoa.
alter table public.trabalhadores add column if not exists som_registar boolean not null default true;
alter table public.trabalhadores add column if not exists som_whatsapp boolean not null default true;

-- Só o administrador muda estes campos (acrescenta som_* aos campos protegidos)
create or replace function public.proteger_trabalhador()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return new; end if;
  if not public.e_admin() and (
       new.admin is distinct from old.admin or new.papel is distinct from old.papel
    or new.ativo is distinct from old.ativo or new.email is distinct from old.email
    or new.utilizador is distinct from old.utilizador or new.pendente is distinct from old.pendente
    or new.acesso_obras is distinct from old.acesso_obras
    or new.som_registar is distinct from old.som_registar or new.som_whatsapp is distinct from old.som_whatsapp) then
    raise exception 'Só um administrador pode alterar estes dados.';
  end if;
  if old.id = auth.uid() and old.admin and not new.admin then
    raise exception 'Não pode retirar a si próprio o acesso de administrador.';
  end if;
  return new;
end $$;
