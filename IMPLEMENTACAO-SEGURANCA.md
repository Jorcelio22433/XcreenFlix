# Implementação de proteção da reprodução — XcreenFlix

## Estado

Implementação concluída para a proteção de `/api/sources` e `/api/play`, mantendo a reprodução anónima sem obrigar login. Não foi implementado proxy de streaming, conforme a restrição recebida.

## Ficheiros alterados

- `api/_security.js`: tokens de reprodução HMAC-SHA256 com validade máxima de 5 minutos, sessão associada, validação de URL HTTPS pública, tamanho máximo e comparação em tempo constante; sessão assinada com segredo independente.
- `api/_embed.js`: remoção dos fallbacks conhecidos e exigência de `XF_EMBED_SECRET` forte.
- `api/sources.js`: sessão anónima automática, cookie `HttpOnly`, `Secure` e `SameSite=Lax` no site principal ou `SameSite=None` para embeds cross-site; todas as fontes recebem tokens associados à sessão; o gerador exige ID token Firebase de administrador com email verificado.
- `api/play.js`: validação de cookie/sessão, User-Agent, finalidade, expiração, sessão associada, URL e limite local de pedidos; não imprime tokens nem a URL em respostas de erro.
- `public/player/index.html` e `public/embed.html`: renovação automática do token aproximadamente aos 4 minutos, preservando a posição quando a fonte é renovada.
- `vercel.json`: `Referrer-Policy: no-referrer` para embed e player.
- `.env.example`: lista de variáveis necessárias sem valores secretos.
- `.gitignore`: exclusão de todos os ficheiros `.env*` exceto `.env.example`, cache Python e configuração local da Vercel.
- `tests/security.test.js`: testes automatizados de segurança.
- `.env.local` anterior foi removido do pacote; qualquer segredo nele contido deve ser considerado exposto e rodado.

## Variáveis de ambiente

Configurar na Vercel, com valores aleatórios de pelo menos 32 bytes:

- `XF_PLAY_SECRET`
- `XF_SESSION_SECRET`
- `XF_EMBED_SECRET`
- `FIREBASE_SERVICE_ACCOUNT_JSON`
- `FIREBASE_DB_URL`
- `FIREBASE_WEB_API_KEY`
- `XF_ADMIN_EMAIL`
- `XF_ALLOWED_EMBED_DOMAINS`
- `XF_SITE_URL`

O gerador administrativo aceita apenas um ID token Firebase válido de uma conta com email verificado e email autorizado. A autenticação legada por `XF_ADMIN_KEY`/`x-embed-key` foi removida.

## Testes executados

- Sintaxe Node.js de `_security.js`, `_embed.js`, `sources.js` e `play.js`: passou.
- Sessão válida: passou.
- Token válido na sessão correta: passou.
- Token copiado para outra sessão: rejeitado.
- Token adulterado: rejeitado.
- Token expirado: rejeitado.
- Pedido sem sessão no `/api/play`: rejeitado.
- Sessão com User-Agent diferente: rejeitada.
- URL HTTP e destinos privados: rejeitados pela validação de origem.
- Origem não autorizada com `ref` falsificado: rejeitada.
- Ausência de segredos fortes: falha fechada.
- Ausência de fallbacks conhecidos e de `query.ref` no backend: confirmada por verificação estática.
- `vercel.json`: JSON válido.

## Limitações e configuração pendente

Os testes são unitários e de integração local. Não foi possível declarar aprovado um teste E2E de reprodução HLS/Range sem browser headless e sem uma fonte SmartPlay de teste controlada. A reprodução continua a seguir o redirect para o CDN externo; por isso a URL final ainda pode ser observada pelo browser, uma limitação que só um proxy de streaming ou URLs assinadas de CDN resolveria.

O rate limit existente e as regras Firebase não foram alterados, conforme a restrição recebida. A renovação do player foi testada por inspeção/sintaxe e fica dependente de uma sessão válida na Vercel.
