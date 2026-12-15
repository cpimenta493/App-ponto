// ObraFácil: função de servidor para o administrador criar contas, repor palavras-passe e apagar contas.
// Só um administrador ativo da app a pode usar. Publicar com verify_jwt = false
// (a própria função confirma quem chama através do token da sessão).
import { createClient } from 'npm:@supabase/supabase-js@2';

const DOMINIO = 'utilizador.obrafacil.pt';
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const resposta = (corpo: unknown, status = 200) =>
  new Response(JSON.stringify(corpo), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
    const { data: quem } = await sb.auth.getUser(token);
    if (!quem?.user) return resposta({ erro: 'Sessão inválida. Entre de novo.' }, 401);
    const { data: eu } = await sb.from('trabalhadores').select('admin, ativo').eq('id', quem.user.id).single();
    if (!eu?.admin || !eu?.ativo) return resposta({ erro: 'Só um administrador pode fazer isto.' }, 403);

    const corpo = await req.json();

    if (corpo.acao === 'apagar') {
      const id = String(corpo.id ?? '');
      if (!id || id === quem.user.id) return resposta({ erro: 'Não pode apagar a sua própria conta.' }, 400);
      // Apaga a conta: o perfil e os registos de ponto dela vão em cascata; o que criou nas obras
      // fica sem autor (chaves "on delete set null", SQL 013).
      const { error } = await sb.auth.admin.deleteUser(id);
      if (error) {
        const msg = /foreign key|violates|Database error/i.test(error.message)
          ? 'Não foi possível apagar: falta correr o 013_apagar_utilizadores.sql no Supabase.' : error.message;
        return resposta({ erro: msg }, 400);
      }
      return resposta({ ok: true });
    }

    const pass = String(corpo.palavra_passe ?? '');
    if (pass.length < 6) return resposta({ erro: 'A palavra-passe tem de ter pelo menos 6 caracteres.' }, 400);

    if (corpo.acao === 'criar') {
      const utilizador = String(corpo.utilizador ?? '').trim().toLowerCase();
      const nome = String(corpo.nome ?? '').trim() || utilizador;
      if (!/^[a-z0-9][a-z0-9._-]{2,29}$/.test(utilizador)) {
        return resposta({ erro: 'Nome de utilizador inválido: 3 a 30 letras minúsculas, números, ponto, hífen ou _ (sem espaços nem acentos).' }, 400);
      }
      const { data: existe } = await sb.from('trabalhadores').select('id').eq('utilizador', utilizador).maybeSingle();
      if (existe) return resposta({ erro: 'Já existe esse nome de utilizador.' }, 409);
      const { data, error } = await sb.auth.admin.createUser({
        email: `${utilizador}@${DOMINIO}`,
        password: pass,
        email_confirm: true,
        user_metadata: { nome, utilizador },
        app_metadata: { criado_admin: true },
      });
      if (error) return resposta({ erro: error.message }, 400);
      const papel = corpo.papel === 'responsavel' ? 'responsavel' : 'trabalhador';
      await sb.from('trabalhadores').update({ papel, ativo: true, pendente: false }).eq('id', data.user.id);
      return resposta({ id: data.user.id });
    }

    if (corpo.acao === 'repor') {
      const { error } = await sb.auth.admin.updateUserById(String(corpo.id), { password: pass });
      if (error) return resposta({ erro: error.message }, 400);
      return resposta({ ok: true });
    }
    return resposta({ erro: 'Ação desconhecida.' }, 400);
  } catch (e) {
    return resposta({ erro: (e as Error).message }, 500);
  }
});
