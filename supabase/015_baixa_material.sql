-- ObraFácil: Baixa material. Cada saída de material pode ter a baixa confirmada (caixa na tabela da obra).
-- Confirmar a baixa não mexe no stock (a saída já descontou). Guarda quem confirmou e quando.

alter table public.movimentos_material
  add column if not exists baixa_confirmada boolean not null default false,
  add column if not exists baixa_por uuid references public.trabalhadores(id) on delete set null,
  add column if not exists baixa_em timestamptz;

-- Marcar/desmarcar a baixa regista quem o fez; não conta como "alterado" o movimento em si
create or replace function public.marcar_alteracao_material()
returns trigger language plpgsql as $$
begin
  if new.baixa_confirmada is distinct from old.baixa_confirmada then
    new.baixa_por = case when new.baixa_confirmada then auth.uid() end;
    new.baixa_em  = case when new.baixa_confirmada then now() end;
  else
    if new.baixa_por is not null then new.baixa_por = old.baixa_por; end if;  -- deixa passar o null do 'on delete set null'
    new.baixa_em  = old.baixa_em;
  end if;
  if (new.material_id, new.tipo, new.quantidade, new.data, new.nota)
     is distinct from (old.material_id, old.tipo, old.quantidade, old.data, old.nota) then
    new.alterado_por = auth.uid();
    new.alterado_em = now();
  else
    if new.alterado_por is not null then new.alterado_por = old.alterado_por; end if;
    new.alterado_em = old.alterado_em;
  end if;
  if new.criado_por is not null then new.criado_por = old.criado_por; end if;  -- o autor original não muda
  return new;
end $$;
