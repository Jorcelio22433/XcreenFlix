# Problemas encontrados no XcreenFlix

Data: 2026-11-03
Último deploy: `dpl_FZsuL7TuPhEpSBksihFZmBrEpZ9P`
Backup: `/storage/emulated/0/Download/XcreenFlix-backup-20261103-104242.tar.gz`

Este ficheiro é um relatório local de segurança. Não contém chaves, tokens ou segredos.

## Resumo

O problema principal não é apenas a chave do SHAZAM IPTV. O modelo atual entrega uma chave ao navegador, e qualquer chave entregue ao navegador pode ser copiada. A chave do SHAZAM deve ser revogada, mas gerar outra sem mudar o modelo apenas repete o problema.

O XcreenFlix também expõe URLs diretas de reprodução em `/api/play?json=1`, aceita validação de domínio por `ref` enviado pelo cliente, permite domínio curinga `*` e tem limites de taxa que falham abertos. Estas falhas permitem reutilização de conteúdo mesmo com uma chave nova.

## Exploit encontrado em `os problemastãoaqui.json`

O ficheiro é um script que:

- usa `https://xcreenflix.vercel.app/` como catálogo;
- passa os pedidos por relays públicos (`r.jina.ai`, `codetabs.com`, `allorigins.win`);
- lê `catalogo.html?kind=...&page=...` e extrai `slug`, título e poster de `detalhes.html`;
- substitui `window.fetch` para responder falsamente a `/api/me`, `/api/login`, `/api/catalogo/*`, `/api/iptv/*` e temporadas/episódios;
- injeta o `js/app.js` do SHAZAM IPTV e usa `window.__shz` para renderizar.

Importante: este ficheiro não contém `XCREENFLIX_KEY` e não usa a chave de site. Ele copia o catálogo público e falsifica as respostas da API no browser. Revogar apenas a chave não impede este ficheiro. Para travar scraping de páginas públicas é necessário challenge/sessão no catálogo, bloqueio de relays conhecidos ou proteção na edge/CDN.

## Críticos

### 1. Chave de site visível no JavaScript e no URL

**Ficheiros:**
- `public/embed.html:75-76`
- `public/embed.html:102-106`
- `public/embed.html:150-156`
- Integração externa: `js/app.js` do SHAZAM IPTV, fora deste repositório

**Problema:**
A chave é recebida pelo browser, adicionada ao URL e enviada em cada pedido. Quem abrir o código ou o histórico de rede copia a chave. A chave do SHAZAM deve ser considerada exposta.

**Estado:** confirmado.

**Ação:**
Revogar a chave exposta. O formato atual não tem ID individual, por isso a revogação exige denylist/ID ou rotação global de `XF_EMBED_SECRET`. Gerar uma nova chave sem alterar o modelo não impede nova cópia.

### 2. Validação de domínio baseada em `ref` controlado pelo cliente

**Ficheiros:**
- `api/sources.js:377-378`
- `api/sources.js:445-450`
- `public/embed.html:103-106`

**Problema:**
O servidor confia em `query.ref` para validar o domínio. Um atacante pode chamar a API diretamente com um `ref` falso do domínio autorizado. A chave pode ser usada fora do iframe.

**Estado:** confirmado.

**Ação:**
Não usar apenas `ref`. Validar `Origin`/`Referer` no servidor, emitir tokens curtos ligados ao domínio e à sessão e aplicar limites por chave e por IP. Ainda assim, chamadas servidor-a-servidor podem falsificar cabeçalhos; para proteção real é necessário autenticação ou proxy no backend do cliente.

### 3. Sessão pública permite usar a API principal

**Ficheiros:**
- `api/sources.js:136-143`
- `api/sources.js:519-520`

**Problema:**
`action=session` cria uma sessão para qualquer IP, sem login. Com essa sessão é possível consultar fontes e obter tokens de reprodução. O limite de taxa reduz abuso, mas não impede acesso automatizado.

**Estado:** confirmado.

**Ação:**
Manter sessão pública apenas se for aceite que a API é pública. Para proteger conteúdo, exigir login opcional para fontes, CAPTCHA/WAF, ou mover a emissão de tokens para um backend autenticado.

### 4. URL direta do vídeo é devolvida ao browser

**Ficheiros:**
- `api/play.js:21-27`
- `api/play.js:31`
- `public/player/index.html:95-105`
- `public/embed.html:118-128`

**Problema:**
`/api/play?json=1` devolvia `{ url: payload.u }` com a URL direta do vídeo. O player usava essa URL em `v.src`. Quem tiver o token obtém a URL real e pode copiá-la, partilhá-la ou descarregá-la.

**Estado:** mitigado.

`/api/play` já não devolve JSON com `url`; responde com `302` para o player. `public/player/index.html` e `public/embed.html` deixaram de pedir `json=1`. A URL final continua visível na resposta 302 e no painel de rede durante a reprodução.

**Ação:**
Para proteção total, fazer proxy do stream no servidor ou usar URLs assinadas de curta duração com regras no CDN. Sem DRM/proxy, a URL direta será sempre exposta durante a reprodução.

### 5. Domínio curinga `*` permitido

**Ficheiros:**
- `api/sources.js:287`
- `api/sources.js:328`
- `api/_embed.js:105`

**Problema:**
A API aceitava `domain=*` e criava chaves/tokens válidos para qualquer domínio.

**Estado:** resolvido para novos registos.

`sendSiteKey` e `sendEmbedUrl` agora rejeitam domínio vazio ou `*` com `400 invalid_domain`. Chaves antigas com domínio curinga continuam válidas até expirarem; para as anular é necessário rodar `SITE_VERSION`.

## Altos

### 6. Segredos com fallback fraco se a env faltar

**Ficheiros:**
- `api/_embed.js:3-8`
- `api/_security.js:3-8`

**Problema:**
Se `XF_EMBED_SECRET`/`XF_SECRET` não estiver definido, o código usa um segredo local previsível. Uma má configuração de produção permite forjar chaves e tokens.

**Estado:** confirmado.

**Ação:**
Falhar fechado: se o segredo não existir em produção, devolver erro de configuração em vez de usar fallback.

### 7. Rate limit falha aberto e contadores são públicos

**Ficheiros:**
- `api/sources.js:107-125`
- `database.rules.json:11-16`

**Problema:**
Em erro de Firebase, `rateLimit` devolve `true`, permitindo pedidos sem limite. Além disso, `xf_rate` tem leitura e escrita públicas, pelo que os contadores podem ser alterados ou apagados.

**Estado:** confirmado.

**Ação:**
Falhar fechado em produção ou usar limite local. Proteger `xf_rate` com credenciais de servidor e impedir escrita pública.

### 8. Token de reprodução no URL quando `sessionStorage` falha

**Ficheiros:**
- `public/js/watch.js:284-286`

**Problema:**
Se `sessionStorage` não estiver disponível, o token era colocado em `/player/index.html?...` e ficava no URL, no histórico e em logs.

**Estado:** resolvido.

O fallback por URL foi removido de `public/js/watch.js`. Sem `sessionStorage`, o player mostra um aviso em vez de colocar o token no URL.

### 9. Token de reprodução é bearer e não está ligado à sessão

**Ficheiros:**
- `api/_security.js:37-74`
- `api/play.js`

**Problema:**
O token pode ser usado por qualquer cliente durante 1 hora. Não está ligado ao IP, à sessão ou ao domínio. Quem obtiver o token reproduz o conteúdo.

**Estado:** confirmado.

**Ação:**
Ligar o token à sessão/dispositivo, reduzir TTL e permitir uso único ou poucas utilizações. Isto reduz partilha, mas não substitui proxy/DRM.

## Médios

### 10. Possível XSS por `poster` não escapado

**Ficheiros:**
- `public/index.html:124`
- `public/index.html:161`
- `public/index.html:181`

**Problema:**
`src="${x.poster}"` é inserido sem `esc()`. Se um campo de imagem vindo da API contiver aspas ou HTML, pode quebrar o atributo e injetar conteúdo. `public/catalogo.html:418` e `public/pesquisa.html:376` já usam `esc()`.

**Estado:** potencial, depende da confiança nos dados da API.

**Ação:**
Escapar sempre URLs e atributos, validar `http:`/`https:` e considerar `referrerpolicy`/`loading` já existentes.

### 11. CSP sem `script-src`

**Ficheiros:**
- `vercel.json:45-58`

**Problema:**
A CSP define `frame-ancestors`, `object-src`, `base-uri` e `form-action`, mas não define `default-src`/`script-src`. Isto limita clickjacking, mas não reduz XSS.

**Estado:** confirmado.

**Ação:**
Adicionar CSP compatível com os scripts atuais; pode exigir remover scripts inline ou usar nonces/hashes.

### 12. URLs/tokens admin guardados na base de dados

**Ficheiros:**
- `api/sources.js:194-249`
- `api/sources.js:307-318`

**Problema:**
Os registos admin guardam a URL do embed, que contém token/chave. Se a conta admin for comprometida, os tokens ficam expostos. A listagem também devolve a URL ao painel.

**Estado:** risco residual aceite para funcionamento do painel.

**Ação:**
Guardar apenas metadados e gerar a URL sob demanda. Se possível, guardar hash do token em vez do valor completo.

## Informativo / falso positivo

### 13. Firebase Web API key no frontend

**Ficheiro:**
- `public/js/firebase-config.js:5-7`

**Problema aparente:**
A `apiKey`, `authDomain` e `databaseURL` estão no frontend.

**Conclusão:**
A Firebase Web API key é um identificador público do projeto, não um segredo. A proteção real está nas Firebase Rules e na validação do servidor. Não é necessário removê-la para “esconder” a chave.

### 14. Email admin no frontend

**Estado:** resolvido.

O email hardcoded foi removido de `public/admin.html`. A validação passou para `api/sources.js` com `XF_ADMIN_EMAIL`.

### 15. `protect.js` e proteções apenas no browser

**Estado:** resolvido.

`public/js/protect.js` foi removido e já não é referenciado. A proteção de admin está no servidor.

### 16. `authorizeGenerator` com `query` indefinido

**Estado:** resolvido.

A função em `api/sources.js` foi corrigida e devolve `{ legacy }` ou `{ admin }`.

## Prioridade recomendada

1. Revogar a chave do SHAZAM IPTV.
2. Bloquear domínio `*`.
3. Falhar fechado se o segredo não estiver configurado.
4. Proteger `xf_rate` e não falhar aberto.
5. Validar `Origin`/`Referer` além de `ref`.
6. Remover token do URL no fallback do player.
7. Avaliar proxy/URL assinada para não devolver URL direta.
8. Escapar `poster` em `public/index.html`.
9. Adicionar CSP com `script-src`.

## Revogação de tokens aplicada

- `api/_security.js`: tokens de reprodução passaram a exigir `v: 2`. Todos os tokens de play emitidos antes desta alteração ficam inválidos.
- `api/_embed.js`: tokens de embed e sessões passaram a exigir `v: 2`. Sessões e embeds antigos ficam inválidos.
- As chaves de site compactas não foram alteradas; continuam a usar `SITE_VERSION = 1`.

## Nota sobre revogação de chave de site

O formato atual em `api/_embed.js:66-101` não inclui um ID de chave. Para revogar apenas a chave do SHAZAM é necessário:

- adicionar um ID/versão à chave e uma denylist no servidor; ou
- rodar `XF_EMBED_SECRET`, o que invalida todas as chaves, tokens de embed, sessões e links de reprodução.

A rotação global é imediata, mas quebra outros clientes até receberem novas chaves. A denylist é mais cirúrgica, mas exige alteração de código e o valor da chave exposta ou o domínio a revogar.

## Correção do painel admin

- O painel admin não criava nem listava registos porque `api/sources.js` enviava o ID token do Firebase para o Realtime Database com `access_token`, parâmetro usado para tokens OAuth2 do Google. IDs tokens do Firebase têm de ser enviados em `auth`.
- Corrigido `rtdbAdminUrl` para usar `auth=<ID_TOKEN>`.
- O formulário admin normaliza o domínio no browser e mostra o erro exato quando a criação falha.
- Adicionado botão `Atualizar` para recarregar a lista.
- Domínio principal passou a devolver a mensagem `Esse domínio é o principal; usa o domínio do cliente.`
- Teste local com `fetch` simulado confirmou `GET`, `POST` e `DELETE` no RTDB com `?auth=...`.
