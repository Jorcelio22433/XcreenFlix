# XcreenFlix — Auditoria de segurança, Fase 2

## Âmbito

Proteção de endpoints públicos de catálogo e pesquisa, mantendo o acesso anónimo. Revisão estática e testes locais; não é um pentest remoto nem validação de produção.

## Alterações

1. Criado `api/_public-rate-limit.js`, que aplica limites por IP usando o rate limiter distribuído existente no Firebase RTDB.
2. Aplicados limites aos endpoints públicos:
   - `home`: 180 pedidos / 10 minutos / IP.
   - `list`: 180 / 10 minutos / IP.
   - `search`: 90 / 10 minutos / IP.
   - `details`: 120 / 10 minutos / IP.
   - `genres`: 180 / 10 minutos / IP.
   - `cast`: 90 / 10 minutos / IP.
   - `person`: 90 / 10 minutos / IP.
   - `map`: 90 / 10 minutos / IP.
3. Respostas limitadas usam HTTP 429 e `Retry-After: 600`.
4. Se não houver IP confiável fornecido pela plataforma, a rota responde HTTP 503 em vez de aplicar um limite a uma identidade desconhecida.
5. Limite de pesquisa para 100 caracteres, remoção de caracteres de controlo e paginação máxima de 100 nas rotas de catálogo.
6. IDs numéricos de detalhes limitados a 12 caracteres.

## Compatibilidade

- Não foi adicionado requisito de login às rotas públicas.
- Não foram alteradas as regras de acesso do utilizador nem os fluxos de login Google.
- O rate limiter usa `FIREBASE_SERVICE_ACCOUNT_JSON` através do módulo de autenticação automática da Fase 1.

## Testes executados

- `node --check` nos módulos alterados.
- `node tests/phase2.test.js` — PASS.
- `node tests/ratelimit.test.js` — PASS.
- `node tests/security.test.js` — PASS.

Os testes existentes usam mocks e não confirmam disponibilidade real do Firebase, comportamento sob carga na Vercel ou limites efetivos entre instâncias em produção.

## Riscos ainda pendentes

1. O fallback local do rate limiter continua limitado por instância serverless; não é um substituto global se o Firebase estiver indisponível.
2. Confirmar no ambiente real que a Vercel fornece `x-real-ip` e que o RTDB aceita os pedidos autenticados da conta de serviço.
3. Rever regras de autorização e propriedade de dados em todas as operações administrativas.
4. Rever a emissão, revogação e reutilização de tokens de embed e server-to-server.
5. Validar tamanho máximo do corpo e esquema de entrada em todos os endpoints POST.
6. Fazer testes funcionais de catálogo, pesquisa, detalhes, elenco e reprodução após deploy.
