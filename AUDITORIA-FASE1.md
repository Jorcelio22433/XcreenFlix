# XcreenFlix — Auditoria de segurança, Fase 1

## Âmbito

Revisão estática do ZIP fornecido, centrada em credenciais Firebase, autenticação administrativa e encerramento de sessão. Não é um pentest remoto nem validação da configuração da Vercel/Firebase em produção.

## Correções aplicadas nesta fase

1. **Credencial Firebase do rate limiter:** removido o requisito de um access token OAuth2 estático em `FIREBASE_ADMIN_TOKEN`. O backend agora lê `FIREBASE_SERVICE_ACCOUNT_JSON`, cria uma assertion JWT RS256 e troca-a por access token OAuth2. O token é mantido em cache e renovado antes de expirar.
2. **Administração:** removido o caminho legado `XF_ADMIN_KEY`/`x-embed-key` para gerar links. O gerador exige ID token Firebase válido, email administrativo autorizado e `emailVerified === true`.
3. **Logout:** o logout agora chama a API para expirar o cookie HttpOnly `xf_sess`, além de terminar a sessão Firebase no cliente.
4. **Higiene do pacote:** `.gitignore` agora ignora `.env*` (exceto `.env.example`), `__pycache__` e bytecode. O ZIP de entrega não inclui `.env.local`, `.vercel` nem `__pycache__`.
5. **Configuração:** `.env.example` e `FIREBASE-SETUP.txt` atualizados para `FIREBASE_SERVICE_ACCOUNT_JSON`.

## Configuração necessária na Vercel

- `FIREBASE_SERVICE_ACCOUNT_JSON`: JSON completo da conta de serviço, armazenado apenas como variável de ambiente Production.
- `FIREBASE_DB_URL`: URL do Realtime Database correto.
- `FIREBASE_WEB_API_KEY`: chave Web pública do Firebase usada pelo Identity Toolkit.
- `XF_ADMIN_EMAIL`: email administrativo autorizado.
- `XF_SESSION_SECRET`, `XF_PLAY_SECRET`, `XF_EMBED_SECRET`: segredos aleatórios fortes.
- `XF_ADMIN_KEY`: já não é utilizado pelo gerador nesta versão; pode ser removido após publicar esta versão.
- `FIREBASE_ADMIN_TOKEN`: já não é utilizado nesta versão; pode ser removido após publicar esta versão.

## Testes executados

- `node --check` nos módulos alterados.
- `node tests/phase2.test.js`.
- `node tests/ratelimit.test.js` — inclui teste de emissão/caching de token OAuth2 com chave RSA de teste.
- `node tests/security.test.js` — inclui rejeição da chave administrativa legada e expiração do cookie no logout.

Os testes usam mocks e chaves artificiais; não comprovam acesso real ao Firebase nem configuração correta na Vercel.

## Riscos ainda pendentes para a Fase 2

1. O fallback local do rate limiter não é global entre instâncias/serverless; avaliar comportamento fail-closed para operações sensíveis e estratégia de contingência.
2. Confirmar se `FIREBASE_SERVICE_ACCOUNT_JSON` tem apenas permissões necessárias no projeto Firebase e se a conta de serviço é a correta.
3. Revisar os limites e métodos de todas as rotas, especialmente endpoints públicos de fontes, embeds e tokens server-to-server.
4. Rever a política de origem/referrer dos embeds: `Origin` e `Referer` não são autenticação forte; tokens assinados e expiração devem ser a proteção principal.
5. Revisar revogação de sessões e tokens de reprodução, que atualmente expiram por tempo, mas não têm lista central de revogação.
6. Fazer testes de regras RTDB no projeto real; não assumir que o arquivo local foi publicado.
7. Confirmar limites de tamanho e validação de entrada para todos os endpoints.

## Segredos

O ZIP de origem continha `.env.local`. Este ficheiro foi excluído do pacote corrigido. Tratar qualquer segredo que tenha sido colocado nesse ficheiro como potencialmente exposto; rotacionar os valores correspondentes na Vercel antes de produção.
