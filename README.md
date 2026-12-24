# ObraFácil

App de registo de ponto da equipa: web app (telemóvel e computador) e APK Android, a partir do mesmo código.

- Ecrã Início (painel): horas de hoje, semana e mês, dias úteis em falta, últimos 7 dias, horas por obra e resumo da equipa (admin).
- Calendário do mês; cada trabalhador regista os seus dias (obra, entrada, pausa, saída).
- "Mudar de obra" fecha o registo atual e abre outro na obra nova, à mesma hora.
- Lista da semana agrupada por dia, com resumo diário (como na folha de ponto).
- "Registar dia à mão" (entrada, pausa, saída) e correção de registos pendentes.
- Calendário do mês com as obras de cada dia e horas por obra.
- Material por obra (partilhado, todos editam): materiais, entradas, saídas, stock e histórico com quem registou. Requer `supabase/004_material.sql`.
- Fases de obra (partilhadas): estado, %, datas previstas e reais, atrasos, notas e fotos. Requer `supabase/005_fases.sql`.
- Ficheiros da obra (partilhados): plantas, orçamentos, licenças, etc. até 50 MB; os PDFs abrem dentro da app (pdf.js). Requer `supabase/007_ficheiros.sql`.
- Painel Início informativo: saudação, alertas (fases atrasadas, material abaixo do stock mínimo, dias sem ponto), situação de cada obra e o meu ponto. Cliente (nome, telemóvel, email) em cada obra. Requer `supabase/008_stock_minimo_e_cliente.sql`.
- Contas: entrada com nome de utilizador ou email. O administrador cria contas (nome de utilizador + palavra-passe, sem email) e repõe palavras-passe através da função de servidor `supabase/functions/utilizadores` (publicar com verify_jwt = false). Inscrições por email ficam pendentes até o administrador aceitar. Em Definições cada pessoa guarda o seu email de contacto e muda a palavra-passe. Requer `supabase/009_utilizadores.sql`.
- Acesso a Obras: por defeito um trabalhador só vê Calendário e Definições; o administrador liga "Acesso a Obras" (Início + Obras). Responsáveis e admins têm sempre. Também imposto na base de dados (função pode_obras). Requer `supabase/010_acesso_obras.sql`.
- Diário de obra: tópicos por dia com prioridade (alta/média/baixa), marcar resolvido, filtros. Material e Diário em secções expansíveis fechadas. Requer `supabase/011_diario.sql`.
- Baixa material: as saídas de material somam-se por material na tabela "Baixa material" da obra; a caixa confirma a baixa dessa quantidade (não mexe no stock) e a linha volta a somar na próxima saída. Tópicos do diário abrem sempre fechados. Requer `supabase/015_baixa_material.sql`.
- Atualização automática (APK, desde build-42): cada build publica `web.zip` e a impressão digital da parte nativa (`scripts/nativo.mjs`) nas Releases. A app descarrega a versão nova em segundo plano com @capgo/capacitor-updater (modo manual, sem servidor Capgo) e aplica-a ao reabrir; se não arrancar, volta à anterior. Se a parte nativa mudar, mostra o aviso para instalar o APK. Definições > Atualizações liga/desliga (por telemóvel).
- Fotos nos tópicos do diário (bucket "fotos", tabela fotos_diario, `supabase/012_fotos_diario.sql`). Aviso de nova versão na app Android (src/versao.js compara VITE_BUILD com o último release do GitHub).
- Modo offline (src/offline.js): sem rede mostra os últimos dados guardados; registos de ponto e tópicos do diário ficam numa fila no telemóvel e são enviados quando volta a rede. Na web, public/sw.js guarda a app para abrir sem rede.
- Definições: lembretes no telemóvel (ligar/desligar, horas e dias), só na app Android.
- Exportar a folha de ponto em PDF (uma por obra, formato do extrato) e partilhar no WhatsApp.
- Papéis: administrador (tudo), responsável (obras e folha da equipa), trabalhador (só o seu). Requer `supabase/003_responsavel.sql`.
- Separador **Obras** (responsáveis e admins): criar e arquivar obras e exportar a folha de ponto da equipa por obra.
- Separador **Admin** (só administradores): papel, ativo, admin, nome, horas do mês e PDF de cada pessoa. Requer `supabase/002_admin.sql`.
- Sem configuração do Supabase, a app abre em **modo demonstração** (dados só no dispositivo).

## Stack

| Parte | Escolha | Porquê |
|---|---|---|
| Interface | Vite + JavaScript simples (PWA) | Leve, rápido no telemóvel, sem framework para manter |
| APK Android | Capacitor | Empacota a mesma web app num APK |
| Dados e contas | Supabase (Postgres + Auth) | Plano gratuito, login por email, regras de acesso na base de dados |
| Alojamento e APK | GitHub Actions + GitHub Pages | Cada alteração publica a web app e gera o APK |

## Modelo de dados (`supabase/schema.sql`)

- `trabalhadores`: nome, `papel` (`trabalhador` / `responsavel`, informativo por agora), ativo.
- `obras`: nome, morada, ativa.
- `registos`: trabalhador, obra, entrada, saída, estado (`pendente` / `aprovado`), nota.
  Cada registo é uma linha da folha de ponto (Data | Entrada | Saída | Trab. no dia).
  O PDF por obra (passo 2) é uma consulta por `obra_id` + período, agrupada por trabalhador e dia.

## Pôr a funcionar

1. **Supabase:** criar projeto em supabase.com (região UE), abrir *SQL Editor*, colar `supabase/schema.sql` e correr.
   Em *Authentication > Sign In / Providers > Email*, desligar "Confirm email" se não quiser confirmação por email.
2. O URL e a chave pública do Supabase estão em `.env.production`.
3. *Settings > Pages > Source*: **GitHub Actions**.
4. Segredos do APK (*Settings > Secrets and variables > Actions*): `ANDROID_KEYSTORE_BASE64` e `ANDROID_KEYSTORE_PASSWORD`. Com eles, todas as versões têm a mesma assinatura e atualizam por cima.
5. Cada push para `main` publica a web app e põe o `ponto.apk` em *Releases*.

## Desenvolvimento

```bash
npm install
npm run dev        # http://localhost:5173
npm test
npm run build
npx cap sync android   # depois abrir a pasta android no Android Studio (precisa Node 24)
```
