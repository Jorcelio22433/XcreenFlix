# Histórico de Produção — XcreenFlix

Atualizado em: 06/11/2026  
Produção: https://xcreenflix.vercel.app  
Service Worker atual: `xf-v58`

## Estado atual

- Embed público por TMDB: `/movie/:id` e `/tv/:id`
- Temporada e episódio na URL: `/tv/1396/1/2`
- Temporada e episódio por query: `?season=1&episode=2`
- Pré-visualização de links no WhatsApp/Telegram/Facebook com imagem e sinopse
- Chave de site com validade e domínio, sem obrigação de guardar registo
- Painel admin mostra exemplos de uso e iframe funcional
- Banner da home ligado ao slider real do SmartPlay

## Deploys

### 1. Banner SmartPlay

Deploy: `dpl_HJvTH6Vhm9UFLzCUrFkWjXvRKW1D`  
Service Worker: `xf-v49`

- `/api/home` passou a devolver `featured` com 8 itens do slider real do SmartPlay.
- `api/_smartplay_catalog.js`: `parseSlider` passou a usar backdrop `w1280`.
- `public/index.html`: o hero usa `featured`, removeu o “VisionQuest” estático e enriquece os destaques com `/api/details?light=1`.
- Primeiro destaque validado em produção: “Apocalipse Z: Novo Mundo”.

### 2. Embed público por TMDB

Deploy: `dpl_YRQ84WEuf6icpB9QXECf6XwdVXcM`  
Service Worker: `xf-v50`

- Novas rotas:
  - `/movie/550`
  - `/tv/1396`
- Novos modos sem chave:
  - `/embed.html?tmdb=550`
  - `/embed.html?id=550`
- `api/sources.js`: novo caminho público TMDB com limite por IP.
- `vercel.json`: rewrites e CSP `frame-ancestors *` para `/movie/:id` e `/tv/:id`.
- `?id` numérico sem chave passa a ser interpretado como TMDB.
- Modo com chave (`?key=...`) mantém IDs SmartPlay e TMDB.
- Validação:
  - `/movie/550` → Clube da Luta
  - `/tv/1396` → Breaking Bad

### 3. Pré-visualização em redes sociais

Deploy: `dpl_CtVnn4dKisES8uURSHervXVsU5M8`

- Robôs de WhatsApp, Telegram, Facebook, Discord e outros passam a receber uma página com Open Graph.
- `api/share.js`: novo modo `page=player`.
- Usa os detalhes do SmartPlay para obter título, sinopse e imagem.
- Imagem normalizada para `w780`.
- `og:url` e canonical apontam para o link original `/movie/:id` ou `/tv/:id`.
- Pessoas normais continuam a receber o player.

Exemplo validado:

- `/movie/1294189` → “Fuga Mortal”
- `/tv/1396` → “Breaking Bad: A Química do Mal”

### 4. Temporada e episódio nas séries

Deploy: `dpl_85LEGRFfjaMn9HMoggUZWfR2vV3L`  
Service Worker: `xf-v55`

- Novos formatos:
  - `/tv/1396/1/2` → temporada 1, episódio 2
  - `/tv/1396/1` → temporada 1, episódio 1
  - `/tv/1396?season=1&episode=2`
- O player passa a enviar `season` e `episode` ao `/api/sources`.
- O título do player mostra `EP 1x2`.
- A pré-visualização social mantém temporada/episódio no canonical.
- Validação:
  - `/tv/1396/1/2` → `EP 1x2`
  - `/tv/1396/3` → `EP 3x1`

### 5. Chave do site sem registo obrigatório

Deploy: `dpl_Aa8vcfS3qyn45pj9KfJPhYxCoEr5`  
Service Worker: `xf-v56`

- Painel passou de “Registar site” para “Gerar chave do site”.
- A chave continua a incluir:
  - validade;
  - domínio autorizado;
  - tipo de ID (SmartPlay ou TMDB).
- “Guardar nos registos” passou a ser opcional.
- O resultado mostra “Válida até …” e o domínio.
- Não é necessário registar cada embed; a mesma chave serve para vários títulos no domínio indicado.

### 6. Exemplos de uso no painel

Deploy: `dpl_HPXGyqN7yoYehCsqgUQ4ZQkDeVen`  
Service Worker: `xf-v57`

- Adicionada a secção “Como usar”.
- Exemplos para filme e série.
- Botões para copiar cada link.
- Exemplos com `season` e `episode`.

### 7. Iframe de exemplo funcional

Deploy: `dpl_F3kLCPsSFrfCmadWicNfg3pCAgSu`  
Service Worker: `xf-v58`

- O iframe copiado já inclui um título de exemplo:
  - TMDB: `&tmdb=550`
  - SmartPlay: `&id=15277`
- O botão “Abrir player” abre o exemplo funcional.
- A lista de registos também copia/abre um iframe de exemplo em vez da chave isolada.

## Rotas e comportamentos atuais

### Filmes

```text
/movie/550
/embed.html?tmdb=550
/embed.html?id=550
```

### Séries

```text
/tv/1396
/tv/1396/1
/tv/1396/1/2
/embed.html?tmdb=1396&kind=series&season=1&episode=2
```

### Com chave de site

```text
/embed.html?key=CHAVE&tmdb=550
/embed.html?key=CHAVE&tmdb=1396&kind=series&season=1&episode=2
/embed.html?key=CHAVE&id=15277
/embed.html?key=CHAVE&id=4094&kind=series&season=1&episode=2
```

## Observações

- O TMDB é usado apenas como identificador público; a fonte de vídeo continua a ser o SmartPlay.
- Sem chave, `id` numérico é tratado como TMDB.
- Para usar o ID interno do SmartPlay é necessário usar uma chave de site.
- A chave de site é stateless: validade e domínio vão dentro da própria chave.
- O WhatsApp pode guardar cache do preview; usar `?v=2` força uma nova leitura.
- Nenhum segredo, chave privada ou token foi incluído neste histórico.

## Correção do rate limit distribuído

Deploy: `dpl_FzRzJqRR4RNQSAfQzg4PX2yhrArd`

- Corrigido `401` do Realtime Database no rate limit.
- O token OAuth2 passou a incluir os scopes `firebase.database` e `userinfo.email`.
- Adicionada normalização do JSON da service account e diagnóstico seguro de falhas.
- `/api/home`, `/api/list`, `/api/sources?tmdb=550`, `/api/share?page=player&tmdb=550`, `/movie/550`, `/tv/1396/1/2` e `/embed.html?tmdb=550` validados com `200`.

## Endurecimento de segurança

Deploy: `dpl_3hEZWWFHf4kLh7T1thCajo7a6dZe`  
Service Worker: `xf-v58`

- CSP completa com allowlist para Firebase/GIS, Google Fonts, hls.js, TMDB e frames de autenticação.
- `frame-ancestors 'none'` nas páginas normais; `frame-ancestors *` apenas em `/embed` e `/movie|tv`.
- HSTS, COOP `same-origin-allow-popups`, CORP, `X-Permitted-Cross-Domain-Policies` e `X-DNS-Prefetch-Control`.
- Validação de host em `XF_SITE_URL`/`X-Forwarded-Host` no `api/sources.js` e `api/share.js`.
- Admin exige conta ativa (`disabled !== true`), email verificado e email na allowlist.
- Rate limit na geração de embeds/chaves/tokens e no fluxo server-to-server.
- Slugs restritos a `[a-z0-9]+(-[a-z0-9]+)*`.
- `api/_firebase-auth.js` passou a delegar no fluxo OAuth central.
- `.vercelignore` exclui todos os `.env.*`; `.env.example` sem a chave web real.
- `package-lock.json` adicionado; `npm audit --omit=dev` sem vulnerabilidades conhecidas.
- Ainda pendente: revogar a service account exposta e publicar `database.rules.json`.
