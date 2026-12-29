# MCP remoto (Claude Duet, claude.ai, celular)

`https://pedroazara.vercel.app/api/mcp` oferece as ferramentas de posts e
projetos por HTTP, sem depender do seu computador ligado. Os servidores locais
(`mcp/README.md`) continuam iguais.

## Ativar (uma vez)

Os passos 1 a 3 vêm **antes** de conectar o Claude.

1. **Feche o cadastro no Supabase.** Authentication > Sign In / Providers >
   desligue **Allow new users to sign up**. As políticas do banco deixam
   qualquer usuário logado gravar; com o cadastro aberto, qualquer pessoa pode
   virar um. Em Authentication > Users, confira se só existe o seu usuário.
2. **Crie a tabela de cópias.** SQL Editor > cole `supabase/mcp_remote.sql` > Run.
3. **Ligue o OAuth.** Authentication > OAuth Server:
   - ative o servidor OAuth 2.1;
   - Authorization path: `/oauth/consent`;
   - ative o registro dinâmico de clientes (Dynamic Client Registration).

   Em Authentication > URL Configuration, o **Site URL** precisa ser
   `https://pedroazara.vercel.app`.
4. **Variáveis na Vercel** (Settings > Environment Variables):
   `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` e `ADMIN_USER_IDS` (seu User
   UID, em Authentication > Users). Não coloque lá `SUPABASE_SERVICE_KEY` nem
   `PORTFOLIO_MCP_PASSWORD`: o servidor remoto não as usa.
5. **Publique o site** com este código.

## Conectar

1. Em `claude.ai/customize/connectors`: **Add > Custom > Web**.
2. URL: `https://pedroazara.vercel.app/api/mcp`, exatamente assim.
3. Autenticação: OAuth ("Sign in now"), cliente **Register automatically**.
4. O navegador abre `/oauth/consent`. Entre, confira que o acesso vai para
   `claude.ai` e autorize.
5. No Duet: "liste os posts do meu portfólio".

## Diferenças em relação ao local

- Só posts e projetos; `portfolio-media` e `portfolio-painel` seguem locais.
- Imagens entram por URL https (não há `filePath`), e `apply_cover_pack` não existe.
- As cópias para desfazer ficam na tabela `portfolio_mcp_backups`. Sem ela, o
  servidor lê, mas se recusa a gravar.

## Segurança

- Cada chamada confere o token no Supabase e exige um usuário de `ADMIN_USER_IDS`.
- A tela de autorização só devolve acesso a endereços do Claude
  (`src/lib/oauthConsent.ts`).
- O token do Claude vale o mesmo que a sua sessão do painel: o Supabase não
  tem escopos próprios para limitá-lo a posts e projetos.
- Para cortar o acesso, remova o conector no Claude e desligue o OAuth Server
  no Supabase.

## Se algo falhar

| Sintoma | Causa provável |
| --- | --- |
| Conector não acha a autorização | OAuth Server ou registro dinâmico desligado |
| Tela de autorização abre em outro endereço | Site URL errado no Supabase |
| 503 "Configure..." | Falta variável na Vercel, ou o deploy é anterior a ela |
| 403 | `ADMIN_USER_IDS` não tem o seu User UID |
| "Rode supabase/mcp_remote.sql" | Passo 2 pendente |
