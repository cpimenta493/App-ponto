# Ponto

App de registo de ponto da equipa: web app (telemóvel e computador) e APK Android, a partir do mesmo código.

- Cada trabalhador entra com a sua conta e marca **Entrada / Saída** num só ecrã, escolhendo a obra.
- "Mudar de obra" fecha o registo atual e abre outro na obra nova, à mesma hora.
- Lista da semana agrupada por dia, com resumo diário (como na folha de ponto).
- "Registo esquecido" e correção de registos pendentes.
- Separador **Obras** para criar e arquivar obras.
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
2. **GitHub:** no repositório, *Settings > Secrets and variables > Actions*, criar
   `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` (Supabase: *Project Settings > API*).
3. *Settings > Pages > Source*: **GitHub Actions**.
4. Cada push para `main` publica a web app e põe o `ponto.apk` em *Releases*.

## Desenvolvimento

```bash
npm install
npm run dev        # http://localhost:5173
npm test
npm run build
npx cap sync android   # depois abrir a pasta android no Android Studio (precisa Node 24)
```
