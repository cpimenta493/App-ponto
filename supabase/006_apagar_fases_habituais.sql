-- ObraFácil: apagar as fases habituais que foram criadas automaticamente.
-- Só apaga as que ninguém alterou e que não têm fotos. As que foram editadas ficam
-- (pode apagá-las na app: tocar na fase > Mais opções > Apagar fase).
-- Correr uma vez no Supabase: SQL Editor > New query > colar > Run.

delete from public.fases f
where f.nome in (
  'Estaleiro',
  'Demolições e movimento de terras',
  'Fundações',
  'Estrutura',
  'Alvenarias',
  'Cobertura',
  'Redes de águas e esgotos',
  'Instalações elétricas',
  'Caixilharia',
  'Rebocos e isolamentos',
  'Pavimentos e revestimentos',
  'Pinturas',
  'Acabamentos',
  'Limpeza e entrega'
)
and f.alterado_por is null
and f.percentagem = 0
and f.estado = 'por_iniciar'
and f.notas is null
and not exists (select 1 from public.fotos_fase x where x.fase_id = f.id);

-- Fases que ficaram (para confirmar)
select o.nome as obra, f.nome as fase, f.estado, f.percentagem
from public.fases f join public.obras o on o.id = f.obra_id
order by o.nome, f.ordem;
