# XcreenFlix — Correções adicionais da Fase 2

## Ficheiros modificados

- `api/_security.js`: validação assíncrona de DNS A/AAAA antes da emissão e novamente antes do redirect; classificação de IPv4, IPv6, IPv4-mapped IPv6, Teredo, 6to4, loopback, privadas, link-local, multicast, CGNAT e redes reservadas.
- `api/_ratelimit.js`: credenciais Firebase removidas dos URLs e enviadas apenas por `Authorization: Bearer`; backoff exponencial limitado para conflitos 412; limite máximo de 5.000 entradas no fallback local; limpeza de entradas expiradas e remoção do primeiro item se o limite for atingido.
- `api/sources.js`: emissão de tokens através de `playPathAsync`, filtrando fontes que falhem na validação DNS; operações administrativas do RTDB também usam `Authorization` em vez de `?auth=`.
- `api/play.js`: validação DNS adicional através de `verifyTokenAsync` antes de devolver o `Location`; o endpoint não faz requests HTTP nem segue redirects automaticamente.
- `tests/security.test.js`: URLs legítimas e reprodução com hostname resolvível.
- `tests/phase2.test.js`: IPs públicos/não públicos, Teredo, 6to4 e DNS público/privado simulado.
- `tests/ratelimit.test.js`: concorrência, conflito 412, fallback e ausência de credenciais nos URLs.

Não foram alterados HTML, design, login ou permissões de utilizadores.

## Credenciais Firebase

`FIREBASE_ADMIN_TOKEN` (OAuth2 access token válido) é usado apenas no header. Database Secrets legados não são aceites como Bearer:

```text
Authorization: Bearer <credencial>
```

Não são adicionados aos URLs, respostas ou logs. Sem credencial válida, o rate limiter usa apenas o fallback local limitado e explicitamente não distribuído; não há bypass ilimitado.

## DNS e DNS rebinding

A emissão e o endpoint de reprodução resolvem A/AAAA e rejeitam qualquer resultado privado, reservado ou não público. A validação inclui hosts literais e nomes DNS, credenciais, esquema HTTPS, porta e allowlist opcional `XF_ALLOWED_SOURCE_HOSTS`.

O redirect continua a expor o hostname ao browser e não fixa a ligação a um IP validado. Portanto, a proteção contra uma alteração DNS entre a validação e a ligação final não pode ser garantida por um endpoint 302. Resolver essa janela exigiria proxy de streaming ou cliente HTTP controlado, que permanece fora do escopo.

O endpoint não segue redirects HTTP; apenas devolve um `Location` já validado.

## Rate limiter

O rate limiter mantém ETag/`If-Match`, quatro tentativas máximas e backoff de 25, 50, 100 e 200 ms em conflitos 412. O fallback local tem janela de dez minutos, máximo efetivo de 20 pedidos por bucket e 5.000 entradas de memória.

O IP é obtido apenas de headers de infraestrutura reconhecidos (`x-real-ip` ou endereços válidos na cadeia `x-forwarded-for`), nunca de um identificador de sessão fornecido livremente pelo cliente. A sessão usada na quota é assinada pelo servidor.

## Testes executados

- Sintaxe de todos os módulos backend: passou.
- Sessão/token e reprodução anónima: passou.
- URLs sem credenciais em query string, incluindo rate limit e operações administrativas: passou.
- IPv4 público e privado: passou.
- IPv6 público, loopback, ULA, link-local e documentação: passou.
- IPv4-mapped IPv6: passou.
- Teredo: passou.
- 6to4 com IPv4 privado bloqueado e IPv4 público permitido: passou.
- DNS privado simulado: rejeitado.
- DNS público simulado: permitido.
- Concorrência com conflitos 412: passou; contador final preservou todos os incrementos.
- Firebase anónimo real: leitura e escrita de `xf_rate` devolveram HTTP 401 `Permission denied`.
- JSON de `database.rules.json` e `vercel.json`: passou.

## Validação ainda pendente na Vercel

- Execução E2E com `FIREBASE_ADMIN_TOKEN` OAuth2 válido e renovação automática configurada.
- Teste real entre várias instâncias serverless e após reinício de funções.
- Teste com DNS controlado que altere o resultado entre duas resoluções; a limitação estrutural do redirect 302 permanece.
- Teste em browsers concretos com cookies de terceiros bloqueados.
- Reprodução HLS/Range com fonte SmartPlay controlada. Não foi implementado proxy.

A reprodução anónima continua sem login obrigatório e a renovação automática dos tokens permanece ativa.


Correção adicional: o rate limiter agora ignora `FIREBASE_DATABASE_SECRET` legado; se só essa variável existir, utiliza o fallback local limitado.
