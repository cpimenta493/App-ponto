-- ObraFácil: permitir apagar utilizadores (Admin > Apagar).
-- Ao apagar uma conta: o perfil e os registos de ponto dessa pessoa são apagados;
-- o que ela criou nas obras (material, fases, fotos, ficheiros, diário) fica, mas sem autor.
-- Correr uma vez no Supabase (depois do 012; tabelas que ainda não existam são ignoradas).

-- 1. "Criado por" / "alterado por" passam a ficar vazios quando a pessoa é apagada
do $$
declare
  t text; c text;
begin
  foreach t in array array['materiais', 'movimentos_material', 'fases', 'fotos_fase', 'ficheiros_obra', 'diario_obra', 'fotos_diario'] loop
    foreach c in array array['criado_por', 'alterado_por'] loop
      if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = t and column_name = c) then
        execute format('alter table public.%I drop constraint if exists %I', t, t || '_' || c || '_fkey');
        execute format('alter table public.%I add constraint %I foreign key (%I) references public.trabalhadores(id) on delete set null',
                       t, t || '_' || c || '_fkey', c);
      end if;
    end loop;
  end loop;
end $$;

-- 2. Os triggers que guardam o autor original deixam-no ficar vazio (necessário para o ponto 1)
create or replace function public.marcar_alteracao_material()
returns trigger language plpgsql as $$
begin
  new.alterado_por = auth.uid();
  new.alterado_em = now();
  if new.criado_por is not null then new.criado_por = old.criado_por; end if;  -- o autor original não muda
  return new;
end $$;

create or replace function public.marcar_alteracao_fase()
returns trigger language plpgsql as $$
begin
  new.alterado_por = auth.uid();
  new.alterado_em = now();
  if new.criado_por is not null then new.criado_por = old.criado_por; end if;
  return new;
end $$;

create or replace function public.marcar_alteracao_diario()
returns trigger language plpgsql as $$
begin
  new.alterado_por = auth.uid();
  new.alterado_em = now();
  if new.criado_por is not null then new.criado_por = old.criado_por; end if;
  return new;
end $$;
