# Servidores MCP do portfólio

Permitem que uma IA (Claude Code, Claude Desktop ou outro cliente MCP) leia e
edite o conteúdo do site sem passar pelo painel: atualizar a página de um
projeto, escrever e revisar posts do blog, enviar prints, recortar capas,
reorganizar o banco de imagens.

| Servidor | Comando | O que faz |
| --- | --- | --- |
| `portfolio-projects` | `node mcp/run.mjs projects` | Projetos: listar, ler, criar, alterar campos, editar trechos do Markdown, enviar imagens do projeto |
| `portfolio-blog` | `node mcp/run.mjs blog` | Posts do blog: listar, ler, criar, alterar campos, editar trechos do Markdown, enviar imagens do post |
| `portfolio-media` | `node mcp/run.mjs media` | Imagens do site inteiro: listar, ver, enviar, editar, recortar capa, mover, apagar, colocar em qualquer lugar do conteúdo |
| `portfolio-painel` | `node mcp/run.mjs painel` | Dicas do dia no Hoje do painel pessoal (inglês e outras séries) e o Plano da Sapê: ver, registrar estudo, marcar temas e remarcar o atrasado |

Para usar de fora desta máquina (Claude Duet, claude.ai, celular), há uma versão
remota com as ferramentas de posts e projetos: [docs/mcp-remoto.md](../docs/mcp-remoto.md).
O resto deste arquivo trata dos servidores locais.

## Como funciona

```
 Claude Code ──stdio──▶ node mcp/run.mjs projects ──HTTPS──▶ Supabase
 (sua máquina)          (processo local)                    ├─ tabela portfolio (linha "main")
                                                            └─ bucket images
                                                                   │
                                          site na Vercel ◀── lê ───┘
```

1. O cliente MCP inicia o servidor como um processo na sua máquina e conversa
   com ele por stdin/stdout, em JSON-RPC. Nada fica exposto na internet.
2. Ao conectar, o servidor anuncia as ferramentas (nome, descrição, parâmetros)
   e um texto de instruções. A IA decide quando chamar cada uma.
3. Cada ferramenta lê ou grava no Supabase — o mesmo documento que o painel
   edita. O site publicado lê dali, então a alteração aparece sem deploy.
   (Páginas pré-renderizadas para SEO só se atualizam no próximo build.)

O servidor segue as regras do painel:

- **Mesma validação.** O documento passa por `parseResumeData`
  (`src/lib/contentSchema.ts`) antes de ser gravado.
- **Sem atropelar o painel.** A gravação é condicionada ao `updated_at` lido;
  se o painel salvou no meio-tempo, o servidor relê e reaplica a alteração.
  No sentido inverso, um painel aberto durante a edição de um agente avisa
  que há uma versão mais nova e pede para recarregar, em vez de sobrescrevê-la.
- **Mesmos endereços.** O `codigo` sai do título com o mesmo `slugify` do
  formulário, e renomear guarda o código antigo em `codigosAntigos`.
- **Mesmas imagens.** PNG/JPG/WebP viram WebP de até 1600 px; capas são
  recortes 16:9 salvos como `<original>.capa.webp`; o conteúdo cita arquivos
  como `db:<caminho>`.

## Instalação

Pré-requisito: Node 20 ou mais novo e as dependências instaladas neste
repositório (`npm install`).

### 1. Credencial (`.env` na raiz do portfólio)

O servidor lê o mesmo `.env` do site, esteja onde estiver a pasta atual.
Precisa de `VITE_SUPABASE_URL` e de **uma** das credenciais abaixo:

```env
# Recomendado: login do administrador (o mesmo do painel).
# Passa pelas políticas RLS e fica registrado como autor nas revisões.
VITE_SUPABASE_ANON_KEY="..."
PORTFOLIO_MCP_EMAIL="seu-email-de-admin"
PORTFOLIO_MCP_PASSWORD="sua-senha"

# Alternativa: a chave de serviço que os scripts já usam (ignora o RLS).
SUPABASE_SERVICE_KEY="..."
```

O `.env` está no `.gitignore`; essas credenciais nunca saem da sua máquina.

### 2. Registrar no Claude Code

Com escopo de usuário, os servidores ficam disponíveis em qualquer pasta —
é o que permite atualizar o portfólio de dentro do repositório de outro projeto.
Use o caminho absoluto deste repositório:

```bash
# Windows (PowerShell)
claude mcp add portfolio-projects --scope user -- node "C:\caminho\para\portfolio\mcp\run.mjs" projects
claude mcp add portfolio-blog     --scope user -- node "C:\caminho\para\portfolio\mcp\run.mjs" blog
claude mcp add portfolio-media    --scope user -- node "C:\caminho\para\portfolio\mcp\run.mjs" media
claude mcp add portfolio-painel   --scope user -- node "C:\caminho\para\portfolio\mcp\run.mjs" painel

# macOS / Linux
claude mcp add portfolio-projects --scope user -- node /caminho/para/portfolio/mcp/run.mjs projects
claude mcp add portfolio-blog     --scope user -- node /caminho/para/portfolio/mcp/run.mjs blog
claude mcp add portfolio-media    --scope user -- node /caminho/para/portfolio/mcp/run.mjs media
claude mcp add portfolio-painel   --scope user -- node /caminho/para/portfolio/mcp/run.mjs painel
```

Confira com `claude mcp list` ou, dentro do Claude Code, `/mcp`.

**Claude Desktop:** em `claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "portfolio-projects": { "command": "node", "args": ["C:\\caminho\\para\\portfolio\\mcp\\run.mjs", "projects"] },
    "portfolio-blog": { "command": "node", "args": ["C:\\caminho\\para\\portfolio\\mcp\\run.mjs", "blog"] },
    "portfolio-media": { "command": "node", "args": ["C:\\caminho\\para\\portfolio\\mcp\\run.mjs", "media"] },
    "portfolio-painel": { "command": "node", "args": ["C:\\caminho\\para\\portfolio\\mcp\\run.mjs", "painel"] }
  }
}
```

Não há passo de build: `run.mjs` carrega os arquivos TypeScript na hora, então
depois de um `git pull` basta reiniciar o cliente.

### 3. Testar sem IA (opcional)

```bash
npx @modelcontextprotocol/inspector node mcp/run.mjs projects
```

Abre uma página onde dá para chamar cada ferramenta à mão.

## Ferramentas

### `portfolio-projects`

| Ferramenta | Uso |
| --- | --- |
| `list_projects` | Resumo de todos os projetos; filtra por texto (título, código, repositório, tags) |
| `get_project` | Projeto completo, por `slug` (código/id/código antigo) **ou** `repoUrl` (o remote do git, em qualquer formato) |
| `list_categories` | IDs de categoria aceitos |
| `create_project` | Cria um projeto — nasce **rascunho** e "em andamento" |
| `update_project` | Altera só os campos enviados; `null` remove um campo; `situacao` = `planejamento` / `andamento` / `concluido` |
| `edit_project_text` | Troca um trecho exato do Markdown, ou acrescenta ao fim — sem reenviar o texto inteiro |
| `upload_project_image` | Envia imagem (arquivo ou URL) para `projects/<codigo>/` e, opcionalmente, já põe como capa ou na galeria |
| `apply_cover_pack` | Aplica um **pacote de capas** (pasta ou `.zip` da skill `portfolio-capas`): confere nomes, proporções e SVGs, gera a prévia do link e grava `coverPack` |
| `list_backups` | Cópias locais salvas antes de cada gravação |
| `restore_project` | **Desfaz**: devolve um projeto ao estado de uma cópia, sem mexer no resto do site |

### `portfolio-blog`

| Ferramenta | Uso |
| --- | --- |
| `list_posts` | Resumo de todos os posts, do mais recente ao mais antigo; filtra por texto (título, código, categoria, tags, projeto relacionado) |
| `get_post` | Post completo por `slug` (código, id ou código antigo), com o tempo de leitura exibido e os links da página e do editor |
| `create_post` | Cria um post — nasce **rascunho**, com a data de hoje; o `codigo` sai do título |
| `update_post` | Altera só os campos enviados; `null` remove um campo. Categoria sugerida ganha o nome em inglês sozinha; `projetos` precisa citar projetos que existem |
| `edit_post_text` | Troca um trecho exato de `content`, `contentEn`, `summary` ou `summaryEn`, ou acrescenta ao fim |
| `upload_post_image` | Envia imagem (arquivo ou URL) para `posts/<codigo>/`, devolve o Markdown pronto e, com `cover: true`, já põe como capa |
| `list_backups` | Cópias locais salvas antes de cada gravação (as mesmas do `portfolio-projects`) |
| `restore_post` | **Desfaz**: devolve um post ao estado de uma cópia, sem mexer no resto do site |

### `portfolio-media`

| Ferramenta | Uso |
| --- | --- |
| `list_images` | Imagens do bucket com **onde cada uma é usada**; filtros por pasta e "só as não usadas" |
| `get_image` | Dimensões, formato, URL, usos, recorte de capa — e uma **cópia local** que a IA pode abrir para ver |
| `upload_image` | Envia para qualquer pasta (`geral/` por padrão) |
| `upload_video` | Envia uma animação em MP4, com todas as versões de tema e idioma juntas (`-claro-pt`, `-escuro-pt`, `-claro-en`, `-escuro-en`); o player do site escolhe a certa |
| `edit_image` | Girar, espelhar, recortar, redimensionar, converter. Cria arquivo novo; `replaceReferences` faz o site usar a versão nova |
| `crop_cover` | Recorte de capa 16:9 (1600×900), por foco + zoom ou região exata |
| `move_image` | Move/renomeia, leva junto o recorte de capa e **atualiza todas as referências** |
| `delete_image` | Apaga; **recusa** se a imagem estiver em uso (a não ser com `force`) |
| `set_image` | Põe a imagem num lugar: avatar, ícone do perfil, capa de projeto/post, galeria de projeto/experiência/atividade |
| `insert_image_in_text` | Insere `![legenda](db:...)` no Markdown de projeto ou post, ao fim ou depois de um trecho (ex.: `## Resultados`) |

### `portfolio-painel`

| Ferramenta | Uso |
| --- | --- |
| `list_daily_updates` | Dicas já publicadas, por série; serve para não repetir um tema recente |
| `publish_daily_update` | Publica a dica do dia de uma série (`ingles`, `alemao` ou outra). Uma por série e por dia: publicar de novo substitui. `quiet: true` corrige sem marcar como não lida |
| `get_study_plan` | Plano da Sapê: o item de hoje no calendário, o próximo, os atrasados, os dias livres da reserva, o ritmo e o progresso por tema. `includeCalendar: true` devolve o calendário inteiro |
| `log_study_session` | Registra estudo: um item (`"sessão 5"`, `"leitura 3"`, `"hoje"`) ou um tema (estudo fora do calendário, com `minutes`). Recusa dia futuro e item já registrado (a não ser com `allowDuplicate`). Devolve o resumo novo do plano |
| `update_study_topic` | Muda a situação de um tema (`a_fazer`, `fazendo`, `feito`) e marca, desmarca ou acrescenta itens do checklist, por id (`"s3"`) ou texto. Relê o tema antes de gravar; tudo ou nada |
| `reschedule_study_sessions` | Empurra o que está atrasado para frente, na ordem, pulando 25/12 e 01/01 e gastando a reserva até 31/01. **Só simula por padrão** (`dryRun: true`); com `dryRun: false` grava (sempre a partir de hoje: `day` de outro dia só vale na simulação) e deixa no Hoje o aviso "Plano remarcado". `overflow: "reserva"` deixa sem dia o que não couber |

Onde cada coisa aparece no painel (`/admin/painel`):

- **Dicas**: no Hoje, no bloco "Dicas do dia" da coluna ao lado da semana.
  Só as de hoje aparecem; abrir uma marca como lida. Rode **uma vez**
  `supabase/daily_updates.sql` no SQL Editor para criar a tabela.
- **Compromissos**: o Hoje lê o Google Agenda direto. A série `agenda` não é
  mais mostrada.
- **Plano de estudo**: as sessões e leituras do dia na lista do dia do Hoje,
  "Sapê: 12 de 30 sessões" no bloco Estudo ao lado e o Plano da Sapê
  (`/admin/painel/estudos`). A remarcação grava uma linha `kind = "plano"` em
  `admin_daily_updates`, que aparece no Hoje como "Plano remarcado".

As ferramentas de estudo leem as tabelas de `supabase/study_plan.sql`, que têm
dono por linha. Com o login do administrador, o dono é o usuário logado. Com
`SUPABASE_SERVICE_KEY`, defina também `PORTFOLIO_MCP_USER_ID` (o id do seu
usuário em Authentication > Users), porque a chave de serviço não tem usuário.

Toda ferramenta do `portfolio-projects`, do `portfolio-blog` e do `portfolio-media` que grava aceita `note`: uma frase do agente dizendo o que fez
e por quê, que aparece no registro de edições.

## Skill `/portfolio`

A pasta `skills/portfolio/` tem uma skill que usa estes servidores para criar
e atualizar posts de projetos: `/portfolio` sincroniza o post com o
repositório atual, `/portfolio novo` cria o post de um projeto novo e
`/portfolio <pedido>` faz o que você pedir (imagem, capa, referência,
situação, publicar, desfazer).

- **Claude Code:** `npm run skill:install` copia as skills para
  `~/.claude/skills/`. Reinstale depois de editar a fonte.
- **claude.ai / Claude Desktop:** `npm run skill:zip` gera
  `mcp/skills/dist/portfolio.zip` (e `portfolio-capas.zip`); envie em
  **Customize > Skills** e ative.

## Skill `portfolio-capas` (pacote de capas)

Desenha, no Claude Design ou no claude.ai, as capas de um projeto para cada
lugar do site — cartão (16:9), cartão no celular (4:3), topo da página,
quadrado e prévia do link — em tema claro e escuro, como SVG num `.zip`. Não
usa os servidores MCP: envie `mcp/skills/dist/portfolio-capas.zip` em
**Customize > Skills** e peça "faz o pacote de capas do projeto X".

Para aplicar, no Claude Code desta máquina: `/portfolio aplica as capas de
<caminho do .zip>`. A ferramenta `apply_cover_pack` confere o pacote (nomes,
proporções, SVG sem script nem arquivo externo), converte a prévia do link
em JPEG de até 300 kB (as redes não leem SVG) e grava o campo `coverPack`; o
site mostra a arte de cada lugar e troca a versão clara pela escura com o
tema. As medidas estão em `src/lib/coverPack.ts` e na especificação da skill.

Os dois comandos validam o `SKILL.md` antes (campos aceitos, nome e tamanho da
descrição). A skill só funciona onde os servidores MCP estão disponíveis: no
Claude Code ou no Claude Desktop do computador onde eles foram registrados.

## Registro de edições ("quem mexeu")

O **Histórico de edições**, em **Ajustes** do painel
(`/admin/painel/ajustes#historico`), mostra cada edição do portfólio com o
autor:

- **Você** — gravações pelo painel do site. O salvamento automático grava a
  cada pausa na digitação; gravações seguidas nos mesmos itens, com menos de
  15 minutos entre elas, aparecem como uma linha só ("7 gravações desde 16:57").
- **Cada agente** — Claude Code, Claude Desktop etc., com a versão, a
  **sessão** (cada conversa inicia o próprio processo do servidor, com um id
  próprio), a ferramenta usada e a nota. Operações só de arquivo (enviar,
  recortar, apagar imagem) também entram.
- **Sistema** — scripts com a chave de serviço ou o SQL Editor.

O filtro Todos · Você · Agentes separa a lista (scripts e o SQL Editor só
aparecem em Todos), agrupada por dia, 10 linhas por vez. Cada linha diz o que
mudou — "14:02 · Claude Code · alterou projeto “YOLOcraft” — texto da página,
título (EN)" — com link para a página.

Como funciona: um gatilho no banco (`supabase/edit_log.sql`) anota toda
gravação na tabela `portfolio`, venha de onde vier, comparando a versão
anterior com a nova item a item. Os servidores MCP se identificam no
cabeçalho `x-portfolio-edit`; sem ele, a gravação é sua (sessão do painel) ou
do sistema. Um erro no registro nunca impede a gravação. Para dar um nome
fixo a um agente (ex.: "Claude no notebook"), defina `PORTFOLIO_MCP_AGENT` no
`.env` da máquina dele.

## Segurança e desfazer

- **Rascunho por padrão.** Projetos e posts criados pela IA não ficam
  públicos até alguém pedir `draft: false`.
- **Simulação.** As ferramentas que gravam conteúdo aceitam `dryRun: true`.
- **Nada é sobrescrito no Storage.** Envios e edições com nome repetido ganham
  sufixo. (A exceção é o recorte de capa, que o painel também substitui no
  mesmo caminho.)
- **Cópia antes de cada gravação.** O documento anterior é salvo em
  `mcp/.history/` (as 50 últimas; fora do git). A resposta traz o
  `backupPath`; `restore_project` e `restore_post` usam essa cópia para
  desfazer — é só pedir "desfaz a última alteração no projeto X" (ou no post X).
- O painel continua tendo backups diários e, se `supabase/technical-upgrade.sql`
  tiver sido aplicado, o histórico de revisões no próprio banco.

## Vercel e Supabase

- **Vercel:** nada a configurar para os servidores locais. Só a versão remota
  (`api/mcp.ts`) é publicada; ver [docs/mcp-remoto.md](../docs/mcp-remoto.md). O Histórico de edições
  vai junto com o próximo deploy do site.
- **Supabase:** rode **uma vez** `supabase/edit_log.sql` no SQL Editor (cria a
  tabela do registro e o gatilho; pode rodar de novo sem problema). Sem ele,
  os MCPs funcionam normalmente e o Histórico de edições mostra como ativar. O resto
  usa o que já existe: tabela `portfolio`, bucket `images` e o usuário do
  painel para o login do administrador.

## Próximos servidores

A pasta `core/` concentra o que é comum: credenciais (`supabase.ts`), leitura
e gravação segura do documento (`portfolioDocument.ts`), arquivos do bucket
(`images.ts`) e referências `db:` (`references.ts`). Um servidor novo só
precisa das próprias regras e de uma linha em `run.mjs`. As regras de cada
servidor ficam em `tools.ts` (ferramentas, sem o transporte) e em funções puras (`projectOps.ts`, `blogOps.ts`, `mediaOps.ts`)
testadas com `npm test`, sem rede.
