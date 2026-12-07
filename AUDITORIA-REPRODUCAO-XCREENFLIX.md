# Auditoria — sistema de reprodução XcreenFlix

**Data:** 2026-11-03  
**Alvo:** `https://xcreenflix.vercel.app`  
**Âmbito:** `/api/sources`, `/api/play`, sessões, cookies, tokens, redirecionamentos, logs e abuso automatizado.  
**Estado:** apenas análise. Nenhum ficheiro foi editado, criado, apagado ou migrado durante a auditoria. Este relatório foi criado depois, a pedido.  
**Segurança:** não contém chaves, cookies, tokens reais ou credenciais.

---

## 1. Ficheiros e funções responsáveis

| Área | Ficheiros/funções principais |
|---|---|
| Fontes | `api/sources.js` — `sendEmbedSources`, `sendSiteSources`, handler principal |
| Reprodução | `api/play.js` — `handler`; `api/_security.js` — `signToken`, `verifyToken`, `playPath` |
| Sessão | `api/sources.js` — `sessionHash`, `verifySession`, `setSessionCookie`, `sendSession` |
| Tokens de embed/site | `api/_embed.js` — `signEmbed`, `verifyEmbed`, `signSiteKey`, `verifySiteKey`, `siteKeyAllowsDomain` |
| Frontend | `public/js/watch.js`, `public/player/index.html`, `public/embed.html` |
| Cabeçalhos/rotas | `vercel.json` |
| Rate limit | `api/sources.js` — `rateLimit`; `database.rules.json` |
| Catálogo/fonte externa | `api/_smartplay.js` — `parsePlayers`, `resolveSmartSources` |

---

## 2. Fluxo atual

### Site principal

1. `public/js/watch.js` chama `GET /api/sources?action=session`.
2. O servidor cria um cookie `xf_sess`:
   - `HttpOnly`
   - `Secure`
   - `SameSite=Lax`
   - `Path=/`
   - `Max-Age=1800` (30 min)
3. O browser chama `GET /api/sources?kind=...&slug=...` com o cookie.
4. O servidor valida a sessão, resolve a fonte no SmartPlay e devolve `sources` com `play: "/api/play?token=..."`.
5. O player guarda esse `play` em `sessionStorage` e abre `/player/index.html`.
6. O elemento `<video>` pede `/api/play?token=...`.
7. `/api/play` valida o token e responde `302 Location: <URL real da fonte>`.
8. O browser segue o redirect e reproduz diretamente no CDN/S3 externo.

### Embed

1. `embed.html?key=CHAVE&id=...` ou `embed.html?token=TOKEN_EMBED`.
2. `embed.html` chama `/api/sources?site=...&id=...&ref=document.referrer` ou `/api/sources?embed=...&ref=...`.
3. O servidor valida a chave/token, verifica o domínio usando `query.ref`, resolve a fonte e devolve `play`.
4. O player do embed segue o mesmo fluxo `/api/play` → `302` → CDN.

---

## 3. Mecânica dos tokens

| Token | Geração | Assinatura | Validade | Validação | Ligação a dispositivo/sessão |
|---|---|---|---|---|---|
| Play | `signToken(url)` | HMAC-SHA256 com nonce aleatório de 12 bytes; construção própria HMAC-CTR + tag | 1 hora | Tag, versão 2, esquema `http(s)`, expiração | Não. É bearer puro |
| Sessão | `signEmbed({ty:'session', h:hash(IP|UA)})` | JSON + HMAC-SHA256 | 30 min | `ty`, `h`, versão 2, expiração | Parcial: IP + User-Agent |
| Embed | `signEmbed({k,s,se,ep,d,t})` | JSON + HMAC-SHA256 | 1 dia por omissão; até 1 ano | Versão 2, expiração | Domínio via `ref` |
| Site key | `signSiteKey(domain)` | Formato compacto: domínio 8 bytes + expiração 3 bytes + assinatura 9 bytes | 1 ano por omissão | Versão 1, assinatura, expiração | Domínio via `ref`; sem ID/denylist |

### Pontos positivos confirmados

- Assinaturas usam HMAC-SHA256 e `timingSafeEqual`.
- Tokens adulterados são rejeitados.
- Tokens expirados são rejeitados.
- Versão 2 invalida tokens antigos de play, embed e sessão.
- O cookie de sessão tem `HttpOnly`, `Secure`, `SameSite=Lax`.
- `/api/sources` não devolve a URL crua da fonte; devolve apenas o token de play.
- `/api/sources` e `/api/play` usam `Cache-Control: no-store`.
- O redirect de `/api/play` envia `Referrer-Policy: no-referrer`.
- O service worker ignora `/api/`.

---

## 4. Vulnerabilidades confirmadas

### Alta

#### A. Validação de domínio confia em `ref` controlado pelo cliente

**Ficheiros:** `api/sources.js:377-383`, `api/sources.js:445-451`, `public/embed.html:105-108`

**Problema:** `sendEmbedSources` e `sendSiteSources` validam o domínio com `query.ref`, não com `Origin`/`Referer` reais. O cliente escolhe o valor.

**Evidência:** chave de teste para `example.com`; pedido a partir do ambiente de auditoria com `ref=https://example.com/` devolveu `200`; com `ref=https://evil.example/` devolveu `403`. O mesmo aconteceu com token de embed.

**Impacto:** qualquer pessoa que copie a chave/token pode usá-la fora do domínio autorizado, basta enviar `ref` falso. Permite extração de fontes e reutilização do embed.

**Risco:** Alto.

**Correção:** validar `Origin`/`Referer` no servidor; para integrações server-side, exigir token assinado de curta duração. Não confiar em `ref`.

**Impacto na reprodução anónima:** o iframe normal continua a funcionar; integrações server-side sem cabeçalhos podem quebrar e precisam de token próprio.

---

#### B. Token de play reutilizável noutro dispositivo/sessão

**Ficheiros:** `api/_security.js:38-77`, `api/play.js`

**Problema:** o token de play não está ligado a sessão, cookie, IP, User-Agent ou nonce de uso único.

**Evidência:** token válido devolveu `302` sem cookie e com User-Agent diferente. O cookie de sessão, pelo contrário, devolveu `403` com User-Agent diferente.

**Impacto:** um token copiado da rede, `sessionStorage` ou URL pode ser partilhado e usado durante 1 hora por terceiros.

**Risco:** Alto.

**Correção:** ligar o token à sessão e/ou IP+UA; TTL de 2–5 minutos; rate limit em `/api/play`; considerar nonce de uso único para o redirect.

**Impacto na reprodução anónima:** a sessão continua automática; o player pode pedir novo token se expirar. Ligação estrita a IP/UA pode afetar redes móveis e VLC.

---

#### C. `/api/play` expõe a URL real da fonte no `Location`

**Ficheiro:** `api/play.js:21-24`

**Problema:** o token é apenas um redirector. Depois do `302`, a URL real do CDN/S3 fica visível no browser/rede e pode ser copiada e usada diretamente.

**Evidência:** pedido com token válido devolveu `302` com `Location` para CDN/S3 externo.

**Impacto:** o token deixa de proteger depois do redirect; permite hotlinking/leeching direto se a fonte não tiver proteção própria.

**Risco:** Alto.

**Correção:** proxy de streaming com suporte a `Range` ou URLs assinadas de CDN; DRM se necessário.

**Impacto na reprodução anónima:** proxy aumenta custo/latência; HLS e `Range` têm de ser suportados. URLs assinadas de CDN são menos invasivas.

---

#### D. Rate limit falha aberto, não é atómico e o Firebase é público

**Ficheiros:** `api/sources.js:107-126`, `database.rules.json`

**Problemas:**
- `rateLimit` devolve `true` em qualquer erro de rede/Firebase.
- Leitura e escrita são separadas; pedidos concorrentes podem ultrapassar o limite.
- `xf_rate` tem `.read` e `.write` públicos nas regras.

**Impacto:** é possível resetar contadores, contornar limites ou bloquear o mecanismo.

**Risco:** Alto para abuso automatizado.

**Correção:** incremento atómico, falha fechada ou fallback seguro, e regras Firebase que impeçam escrita pública em `xf_rate`.

**Impacto na reprodução anónima:** falha fechada pode bloquear durante indisponibilidade do Firebase; convém fallback seguro ou rate limit na edge.

---

### Média

#### E. Chaves/tokens de site e embed são visíveis e duradouros

**Ficheiros:** `api/sources.js:269-355`, `api/_embed.js`, `public/embed.html:75-108`

**Problema:** a chave de site e o token de embed aparecem no URL do iframe, no histórico, no DOM e na rede. A chave de site dura até 1 ano; o token de embed pode durar até 1 ano.

**Impacto:** cópia e partilha; a chave não tem ID nem denylist, pelo que não é possível revogar apenas uma chave.

**Risco:** Médio/Alto.

**Correção:** encurtar TTL, adicionar ID de chave + denylist, trocar chave por token curto antes de reproduzir.

**Impacto na reprodução anónima:** clientes precisam de renovar tokens/chaves; o iframe continua sem login.

---

#### F. Fallback de segredo e separação de chaves

**Ficheiros:** `api/_security.js:3-10`, `api/_embed.js:3-9`, `api/sources.js:172-176`

**Problemas:**
- Se as variáveis não estiverem definidas, existe um segredo por omissão conhecido.
- `XF_EMBED_KEY` pode servir como segredo de assinatura.
- A chave legacy é aceite em `?key=`, podendo aparecer em URLs/logs.

**Impacto:** se houver má configuração, é possível forjar tokens; a chave legacy é demasiado poderosa.

**Risco:** Médio/Alto, dependente de configuração.

**Correção:** remover fallback, exigir segredo aleatório com pelo menos 32 bytes, separar `XF_PLAY_SECRET`, `XF_EMBED_SECRET` e `XF_ADMIN_KEY`, e aceitar a chave legacy apenas por header.

**Impacto na reprodução anónima:** nenhum, desde que as variáveis de ambiente sejam configuradas corretamente.

---

#### G. Possível open redirect para qualquer host `http(s)`

**Ficheiros:** `api/_security.js:70`, `api/_smartplay.js:252-267`, `api/play.js:22`

**Problema:** o token de play só valida o esquema `http(s)`, não uma allowlist de hosts. A URL vem do campo `player.file` do SmartPlay.

**Impacto:** se a fonte externa for comprometida ou devolver um URL malicioso, `/api/play` redireciona para qualquer host, incluindo phishing ou endereços internos. Um atacante sem o segredo não consegue escolher o destino.

**Risco:** Médio.

**Correção:** allowlist de hosts de origem, apenas `https`, rejeitar credenciais, IPs privados e portas não padrão.

**Impacto na reprodução anónima:** pode ser necessário manter a lista de CDNs; fontes novas exigem atualização.

---

#### H. URLs com chaves/tokens ficam guardadas e são devolvidas ao admin

**Ficheiros:** `api/sources.js:217-248`, `public/admin.html`

**Problema:** os registos admin guardam e devolvem a URL completa com chave/token.

**Impacto:** compromisso da conta admin ou XSS no painel expõe chaves de longa duração.

**Risco:** Médio.

**Correção:** não guardar/devolver a URL completa; guardar metadados e gerar/rotacionar tokens à parte.

**Impacto na reprodução anónima:** nenhum; afeta apenas o painel admin.

---

#### I. CSP fraca e XSS potencial no catálogo

**Ficheiros:** `vercel.json:40-60`, `public/index.html:92,124`

**Problemas:**
- A CSP não define `default-src` nem `script-src`.
- `poster`/`backdrop` são inseridos em HTML sem escape em alguns pontos.

**Impacto:** um XSS permitiria ler tokens de play em `sessionStorage` e chaves no URL do embed.

**Risco:** Médio; a explorabilidade depende de controlo dos dados do catálogo.

**Correção:** CSP com `default-src`/`script-src` restritos e nonces/hashes; escapar `poster`/`backdrop`; sanitizar dados do upstream.

**Impacto na reprodução anónima:** CSP mais restrita pode quebrar scripts inline e CDNs (hls.js); tem de ser testada.

---

#### J. Sessão ligada a IP+UA, mas sem segredo de dispositivo

**Ficheiro:** `api/sources.js:92-100`

**Problema:** `h = hash(IP|UA)` é determinístico. Quem obtiver o cookie e estiver no mesmo IP/UA pode reutilizá-lo. NAT e mudanças de IP/UA causam falsos negativos.

**Risco:** Médio/Baixo; o cookie é `HttpOnly`.

**Correção:** adicionar um segredo aleatório de dispositivo/sessão ao token; encurtar TTL; opcionalmente usar apenas UA + TTL curto para reduzir quebras em mobile.

**Impacto na reprodução anónima:** ligação estrita a IP pode quebrar redes móveis; a sessão continua automática.

---

#### K. Catálogo público sem rate limit

**Ficheiros:** `api/home.js`, `api/list.js`, `api/search.js`, `api/details.js`, `api/episodes.js`, `api/person.js`, `api/genres.js`

**Problema:** estas rotas não têm rate limit nem sessão. O endpoint `action=session` também é público.

**Impacto:** extração em massa de metadados e criação automática de sessões; os limites de `/api/sources` podem ser contornados com rotação de IP/UA e reset do `xf_rate`.

**Risco:** Médio.

**Correção:** rate limit/WAF nas rotas públicas, cache de catálogo e limites por IP/ASN.

**Impacto na reprodução anónima:** limites devem ser generosos para não bloquear visitantes legítimos.

---

#### L. Tokens/URLs em logs e referrers

**Ficheiros:** `public/embed.html`, `api/play.js`, `vercel.json`

**Problema:** tokens de play vão em `?token=`; chaves de site/embed vão em `?key=`/`?token=`. O embed usa `Referrer-Policy: strict-origin-when-cross-origin`, pelo que o URL com chave pode ser enviado como `Referer` em pedidos same-origin para `/api/play`.

**Evidência:** nos request logs da Vercel, o `requestPath` apareceu sem query em 6 registos de `/api/play`; não foi possível verificar logs de CDN/proxies externos.

**Risco:** Médio/Baixo.

**Correção:** `Referrer-Policy: no-referrer` no `/embed.html`; evitar tokens em query quando possível; garantir que logs não guardam query strings.

**Impacto na reprodução anónima:** nenhum/minor.

---

### Baixa

- `verifyToken`/`verifyEmbed` usam `Number(payload.e)`; um `e` não numérico resultaria em `NaN` e não expirava. Só é relevante se o segredo for comprometido; adicionar `Number.isFinite`.
- O player aceita caminhos que começam por `/api/play`, incluindo `/api/playevil`; não é externo, mas convém exigir correspondência exata.
- Fontes `http://` são aceites; podem causar mixed content.
- Não há limite de tamanho do token em `/api/play`; tokens enormes podem consumir CPU/memória.
- `verifyAdmin` faz pedido externo antes do rate limit em algumas rotas admin.

---

## 5. Problemas não confirmados

- **Entropia real dos segredos:** as variáveis existem em produção, mas os valores estão protegidos; não foi possível verificar se têm pelo menos 32 bytes aleatórios.
- **Registo de query strings em CDN/proxies externos:** a Vercel mostrou apenas o path; não foi possível confirmar outros logs.
- **URLs finais das fontes:** foi confirmado que o `302` aponta para CDN/S3 externo, mas não foi testado se a URL direta funciona sem token.
- **Open redirect por dados do SmartPlay:** não foi testado se o upstream pode devolver `player.file` arbitrário.
- **XSS via `poster`/`backdrop`:** o código não escapa em alguns pontos, mas não foi confirmado que o catálogo atual permita injetar HTML.
- **Reutilização da sessão noutro IP:** não foi testada com IP real diferente; o código inclui IP no hash. Um `X-Forwarded-For` falso não alterou a sessão no teste.
- **Reprodução visual/E2E:** não há browser headless; os testes foram por `fetch`/`curl` e inspeção de código.
- **Carga concorrente:** a corrida do rate limit foi confirmada por leitura de código, não por teste de carga.

---

## 6. Correções recomendadas

### Prioridade 1 — sem obrigar login

1. **Não confiar em `query.ref`.** Validar `Origin`/`Referer` no servidor para pedidos de browser. Para integrações server-side, exigir token assinado de curta duração.
2. **Ligar o token de play à sessão** (cookie) e/ou a IP+UA, com TTL de 2–5 minutos e rate limit em `/api/play`.
3. **Reduzir a exposição da URL final:** proxy de streaming com suporte a `Range`, ou URLs assinadas de CDN. Sem isto, o `302` continuará a revelar a fonte.
4. **Corrigir o rate limit:** incremento atómico, falha fechada ou fallback seguro, e regras Firebase que impeçam escrita pública em `xf_rate`.
5. **Remover o fallback de segredo** e separar chaves: `XF_PLAY_SECRET`, `XF_EMBED_SECRET`, `XF_ADMIN_KEY`. Falhar o arranque se faltarem.

### Prioridade 2 — reduzir impacto de cópia

6. Encurtar chaves de site/embed e adicionar **ID de chave + denylist** para revogação individual.
7. Trocar chave de site por um **token de embed curto** antes de reproduzir; a chave continua visível, mas o token expira rapidamente.
8. Remover `?key=` como forma de autenticação do gerador; aceitar apenas header `x-embed-key` ou Bearer.
9. Não guardar/devolver a URL completa com token no admin; guardar metadados e gerar/rotacionar tokens à parte.
10. Adicionar rate limit/WAF nas rotas públicas do catálogo e no `action=session`.

### Prioridade 3 — endurecimento

11. CSP com `default-src`/`script-src` restritos e nonces/hashes; escapar `poster`/`backdrop`.
12. Allowlist de hosts de origem para `/api/play`; rejeitar credenciais, IPs privados, portas não padrão e `http://`.
13. `Referrer-Policy: no-referrer` no `/embed.html` para reduzir fuga da chave via `Referer`.
14. Validar `Number.isFinite(Number(payload.e))`; limitar tamanho do token; exigir pathname exato `/api/play`.
15. Aplicar rate limit antes de `verifyAdmin` e limitar chamadas ao Identity Toolkit.

---

## 7. Impacto na reprodução anónima

- **Login não é necessário.** A sessão continua a ser criada automaticamente; nenhuma correção acima exige conta.
- **Validação de `Origin`/`Referer`** pode quebrar chamadas server-side que não enviam esses cabeçalhos; é preciso oferecer um token server-to-server.
- **Token de play curto + renovação** pode exigir que o player peça um novo token se expirar; o `watch.js` já tem lógica de retry para `missing_session`.
- **Ligação a IP/UA** pode quebrar redes móveis, NAT e VLC; uma alternativa é TTL curto + sessão, sem IP estrito.
- **Proxy/streaming** aumenta custo e latência e precisa de suporte a HLS/`Range`; sem isso, a reprodução pode degradar.
- **CSP mais restrita** pode quebrar scripts inline e CDNs (hls.js); tem de ser testada.
- **Rate limit fail-closed** pode bloquear reprodução durante indisponibilidade do Firebase; convém fallback seguro ou rate limit na edge.

---

## 8. Evidências dos testes

- `GET /api/sources?action=session` → `200`; cookie com `HttpOnly; Secure; SameSite=Lax; Max-Age=1800`.
- `GET /api/sources?kind=filmes&slug=...` com sessão → `200`; sem `url` cru; com `play` token.
- `GET /api/play?token=invalid` → `403 invalid_token`.
- `GET /api/sources` sem sessão → `403 missing_session`.
- Token de play válido sem cookie e com User-Agent diferente → `302`.
- Cookie de sessão com User-Agent diferente → `403`.
- Chave de site para `example.com` com `ref` falso → `200`; com `ref` errado → `403`.
- Token de embed com `ref` falso → `200`; com `ref` errado → `403`.
- Tokens adulterados → rejeitados; tokens de play/embed expirados → rejeitados (teste local com segredo de teste).
- Token de play válido → `302` para CDN/S3 externo; URL não impressa.
- Logs de request da Vercel: 6 registos de `/api/play`, nenhum `requestPath` com query.

---

## 9. Conclusão

O sistema já tem boas bases criptográficas e não exige login, mas a proteção atual é principalmente “bearer token + domínio via `ref`”. Isso não impede cópia, partilha ou uso fora do domínio.

As correções de maior impacto são:

1. validação real de origem;
2. tokens de play curtos e ligados à sessão;
3. rate limit robusto;
4. proxy/URL assinada para proteger a fonte final.

Nenhuma destas correções exige login obrigatório. A reprodução anónima pode ser mantida com sessão automática, renovação de tokens e limites generosos.
