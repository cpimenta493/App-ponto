-- ObraFácil: stock mínimo por material (alertas no painel inicial) e cliente/contacto de cada obra.
-- Correr uma vez no Supabase: SQL Editor > New query > colar > Run (depois do 004_material.sql).

-- Material: avisa no painel quando o stock fica igual ou abaixo deste valor
alter table public.materiais add column if not exists stock_minimo numeric(12, 2) check (stock_minimo is null or stock_minimo >= 0);

-- Obra: cliente, telemóvel e email (todos veem; responsáveis e administradores editam, como o resto da obra)
alter table public.obras add column if not exists cliente text;
alter table public.obras add column if not exists cliente_telefone text;
alter table public.obras add column if not exists cliente_email text;
