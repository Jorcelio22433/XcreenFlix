# XcreenFlix — Fase 2: rate limit, Firebase e segurança de rede

## Ficheiros alterados

- `api/_ratelimit.js`: novo rate limiter distribuído com Firebase RTDB, ETag/`If-Match`, tentativas de conflito, janelas temporais, `Retry-After` nos endpoints e fallback local estrito apenas em degradação.
- `api/sources.js`: utiliza o rate limiter distribuído para sessões, fontes, embeds, chaves de site e operações administrativas; a chave de fonte usa sessão assinada e IP validado.
- `api/play.js`: rate limit independente para reprodução e resposta 429 com `Retry-After`.
- `api/_security.js`: classificação de IPv4/IPv6, IPv4-mapped IPv6, loopback, privadas, link-local, multicast, CGNAT, documentação e reservas; HTTPS, credenciais e portas não autorizadas continuam bloqueados.
- `database.rules.json`: leitura e escrita de `xf_rate` fechadas para clientes; regras de `users` preservadas.
- `.env.example`: novas variáveis de backend documentadas sem valores.
- `FIREBASE-SETUP.txt`: instruções da credencial exclusiva do backend.
- `tests/phase2.test.js` e `tests/ratelimit.test.js`: testes de rede, regras e concorrência.

## Arquitetura final do rate limit

Cada contador fica em `xf_rate/{bucket}/{hash}/{window}`. O backend lê o valor com `X-Firebase-ETag: true` e incrementa com `If-Match`. Se outro pedido atualizou o mesmo contador, o Firebase responde 412 e o backend repete a operação, evitando o problema de leitura/escrita separadas. Os buckets de `/api/sources`, `/api/play` e criação de sessões são independentes.

As janelas expiram logicamente porque apenas a janela atual é consultada; depois de um incremento bem-sucedido, a janela anterior é removida de forma oportunista. A limpeza física depende de tráfego posterior no mesmo bucket, porque o Realtime Database não fornece TTL nativo sem um serviço adicional.

Se a credencial ou o Firebase estiverem temporariamente indisponíveis, é usado um fallback local estrito, limitado a 20 pedidos por bucket/janela e não como mecanismo principal. Isso evita bypass ilimitado sem bloquear indiscriminadamente todos os visitantes. A proteção distribuída só fica plenamente ativa depois de configurar a credencial de backend na Vercel.

## Regras Firebase

`xf_rate` passou a ter `.read: false` e `.write: false`. O acesso do backend é feito com `FIREBASE_ADMIN_TOKEN` (OAuth2 access token válido), que não deve ser exposto ao cliente. As permissões de `users/$uid` foram mantidas sem alterações.

## Variáveis necessárias na Vercel

- `FIREBASE_DB_URL`
- `FIREBASE_ADMIN_TOKEN` (OAuth2 access token válido)
- `XF_ALLOWED_SOURCE_HOSTS` é opcional; preencher apenas com hosts legítimos confirmados do SmartPlay.

As variáveis da Fase 1 continuam necessárias: `XF_PLAY_SECRET`, `XF_SESSION_SECRET`, `XF_EMBED_SECRET`, `XF_ADMIN_KEY`, `XF_ADMIN_EMAIL`, `XF_ALLOWED_EMBED_DOMAINS` e `XF_SITE_URL`.

## Testes executados

- `node --check` dos módulos alterados: passou.
- Acesso anónimo e tokens: passou.
- IPv4/IPv6 públicos e reservados: passou.
- IPv4-mapped IPv6, loopback, privadas, link-local, multicast, CGNAT e documentação: passou.
- HTTPS legítimo, HTTP, credenciais e portas não autorizadas: passou.
- Concorrência com dez pedidos sobre o mesmo contador ETag: passou; contador final igual a 10.
- Pedido acima do limite: rejeitado.
- Leitura anónima real de `xf_rate`: HTTP 401 Permission denied.
- Escrita anónima real de `xf_rate`: HTTP 401 Permission denied.
- Regras JSON e configuração Vercel: passaram.

## Testes pendentes

- Teste E2E em Vercel com a credencial privada do backend configurada.
- Teste entre instâncias reais serverless e reinício de funções. O teste concorrente local validou o protocolo ETag, mas não substitui a execução multi-instância.
- Teste de cookies de terceiros em navegadores concretos. Embeds continuam a usar token assinado, origem real e `SameSite=None; Secure`; se o navegador bloquear o cookie, a validação dependerá do token e pode exigir uma sessão first-party.
- Reprodução HLS/Range com uma fonte SmartPlay controlada e browser disponível. Não foi implementado proxy de streaming.

## Impacto na reprodução anónima

Não é necessário login. A sessão continua a ser criada automaticamente, os tokens continuam a renovar-se e HLS/Range não são filtrados pelo rate limiter. Mudanças de IP não invalidam a sessão por si só; a identificação usa a sessão assinada e o IP apenas para quotas, com fallback para redes móveis.


Nota de correção: Database Secrets legados não são enviados como Bearer. Para produção, usar Firebase Admin SDK com service account privada e renovação automática de OAuth2 access token.
