# XcreenFlix — Correção da Fase 3

## Ficheiros alterados

- `api/_ratelimit.js`
  - Passa a utilizar `getFirebaseAdminAccessToken()` de `api/_firebase-admin-auth.js`, evitando manter um segundo fluxo manual de autenticação OAuth no rate limiter.
  - Falhas de configuração/autenticação do provedor de token não entram num ciclo de repetição.
  - Respostas HTTP não recuperáveis do RTDB (por exemplo, 400/401/403) não são repetidas inutilmente.
  - Conflitos ETag/If-Match (`412`) continuam a ser repetidos com espera progressiva, preservando a concorrência do contador distribuído.
  - Falhas transitórias de rede e respostas 408/429/5xx podem ser repetidas; esgotadas as tentativas, o sistema continua a falhar fechado.
- `tests/ratelimit.test.js`
  - Testa concorrência, limite, indisponibilidade, ausência de fallback local e ausência de repetição de erro 403.
- `tests/security.test.js`
  - Injeta o provedor central de autenticação para manter o teste de integração determinístico.

## Testes executados

Executados localmente com Node.js:

- `node tests/ratelimit.test.js` — PASS
- `node tests/fallback-cap.test.js` — PASS
- `node tests/phase2.test.js` — PASS
- `node tests/security.test.js` — PASS
- `node --check` nos ficheiros JavaScript alterados — PASS

Os testes usam um provedor de autenticação simulado. Não validam credenciais reais, permissões reais do Firebase nem o deploy em produção.

## Aplicação

Substitua os ficheiros do ZIP na raiz do repositório. Não altere as regras do Firebase nem remova variáveis nesta etapa. A dependência `google-auth-library` já consta em `package.json`.

## Correção em produção (401 do Realtime Database)

- Causa: o token OAuth2 era pedido apenas com o scope `firebase.database`; o REST do Realtime Database rejeitava as leituras/escritas com `401`.
- Correção: `api/_firebase-admin-auth.js` passa a pedir também `https://www.googleapis.com/auth/userinfo.email`, conforme a documentação oficial de autenticação REST.
- Melhoria: normalização do JSON da service account (aspas envolventes, BOM e `\n` literais na private key).
- Diagnóstico seguro: falhas de rate limit registam apenas bucket, código, causa, estado HTTP e indicadores booleanos de configuração; nunca a chave privada, o host ou o projeto.
- Deploy: `dpl_FzRzJqRR4RNQSAfQzg4PX2yhrArd`
- Validação: `/api/home`, `/api/list`, `/api/sources?tmdb=550`, `/api/share?page=player&tmdb=550`, `/movie/550`, `/tv/1396/1/2` e `/embed.html?tmdb=550` responderam `200`.

## Endurecimento adicional

Deploy: `dpl_3hEZWWFHf4kLh7T1thCajo7a6dZe`

- CSP completa com allowlist para Firebase/GIS, Google Fonts, hls.js (cdnjs/jsdelivr), imagens TMDB, media e frames de autenticação.
- `frame-ancestors 'none'` nas páginas normais; `frame-ancestors *` apenas em `/embed` e `/movie|tv`.
- Adicionados HSTS, COOP `same-origin-allow-popups`, CORP, `X-Permitted-Cross-Domain-Policies` e `X-DNS-Prefetch-Control`.
- `/api/sources` valida o host de `XF_SITE_URL`/`X-Forwarded-Host` antes de gerar URLs.
- `/api/share` faz a mesma validação de origem, evitando injeção de host.
- Admin exige conta ativa (`disabled !== true`), além de email verificado e allowlist de email.
- Geração de embeds/chaves/tokens administrativos passou a ter rate limit por administrador.
- Fluxo server-to-server passou a ter rate limit por token e por IP.
- Slugs passam a aceitar apenas `[a-z0-9]+(-[a-z0-9]+)*`.
- Removido o fluxo OAuth duplicado em `api/_firebase-auth.js`; passa a delegar em `api/_firebase-admin-auth.js`.
- `.vercelignore` passou a excluir todos os `.env.*`; `.env.example` já não contém a chave web real.
- Adicionado `package-lock.json`; `npm audit --omit=dev` sem vulnerabilidades conhecidas.
- `node tests/security.test.js`, `node tests/ratelimit.test.js` e `node tests/fallback-cap.test.js` passam.
- Validação em produção: `/`, `/embed.html`, `/movie/550`, `/api/home`, `/api/sources?tmdb=550` e `/api/share?page=player&tmdb=550` responderam `200`; headers CSP/COOP/CORP/HSTS presentes.

## Pendente no Firebase

- A chave da service account exposta deve ser revogada e substituída.
- As regras `database.rules.json` ainda não estão publicadas; o RTDB continua a expor o snapshot público enquanto as regras antigas estiverem ativas.
