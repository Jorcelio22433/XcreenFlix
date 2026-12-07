# XcreenFlix — Fase 3: rate limit distribuído fail-closed

## O que mudou

- O contador usa exclusivamente Firebase Realtime Database com ETag + `If-Match` (compare-and-set) para coordenar pedidos concorrentes entre instâncias.
- Foi removido o fallback em `Map` local. Memória de uma Function da Vercel não é partilhada com outras instâncias e não pode ser tratada como quota global.
- Se Firebase, OAuth, leitura do ETag ou escrita falhar, a proteção falha fechada: os endpoints protegidos respondem `503` em vez de conceder uma quota local independente.
- Quando a quota real é excedida, o endpoint responde `429` com `Retry-After`.
- IDs são transformados em SHA-256 antes de serem usados no caminho `xf_rate`, para não guardar IPs, sessões ou tokens em texto simples.
- A limpeza da janela anterior é assíncrona e não participa na decisão de autorização.
- As rotas públicas, de reprodução, sessão, administração e fontes usam o resultado distribuído e distinguem indisponibilidade de limite excedido.

## Variáveis necessárias na Vercel

- `FIREBASE_DB_URL`
- `FIREBASE_SERVICE_ACCOUNT_JSON`

O JSON da conta de serviço deve ficar apenas nas variáveis de ambiente da Vercel. Nunca o colocar no HTML, no repositório ou neste ZIP.

## Comportamento operacional

- `200` / resposta normal: o contador distribuído foi atualizado.
- `429`: a quota configurada foi atingida; aguardar o `Retry-After`.
- `503 rate_limit_service_unavailable`: o contador distribuído não pôde ser confirmado. Verificar as variáveis, a conta de serviço, permissões, disponibilidade do Firebase e logs da Function.

**Importante:** com fail-closed, uma indisponibilidade do Firebase pode tornar temporariamente indisponíveis as rotas que dependem do rate limit. Isto é intencional: é preferível interromper temporariamente o serviço a permitir quotas independentes por instância.

## Limites do que foi validado

Os testes locais simulam o protocolo ETag/If-Match e a falha do Firebase. Não substituem um teste de integração com o projeto Firebase real nem confirmam a configuração de produção da Vercel. Fazer primeiro um deploy de validação e verificar uma chamada normal a `/api/home` e os logs da Function.
