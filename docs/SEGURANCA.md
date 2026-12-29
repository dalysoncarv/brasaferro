# Medidas de segurança

Nenhum sistema é à prova de tudo. Esta página diz o que foi feito, onde está e o que **não** foi testado.

## O que está implementado

| Risco | Proteção | Onde |
|---|---|---|
| Injeção de SQL | toda consulta usa parâmetros; nada é montado com texto de quem pede | `backend/src/` |
| XSS | textos entram na página como texto (`textContent`); política CSP sem scripts de fora | `public/`, `admin-ui.js` |
| CSRF | cookie `SameSite=Strict`, conferência da origem e código anti-CSRF por sessão | `lib/session.js` |
| Roubo de sessão | cookie `__Host-`, `Secure`, `HttpOnly`; no banco só o resumo; vence em 30 min parado ou 8 h | `lib/session.js` |
| Força bruta | 10 tentativas por endereço a cada 10 min; conta trava 15 min após 5 erros | `api/admin.js` |
| Descobrir quais usuários existem | mesma mensagem e mesmo trabalho para usuário inexistente | `api/admin.js` |
| Senha fraca ou vazada do banco | mínimo de 12 caracteres; PBKDF2-SHA256 com sal e uma chave do servidor que não fica no banco | `lib/crypto.js` |
| Só a senha não basta | segundo fator obrigatório (TOTP), sem reuso de código; códigos de recuperação de uso único | `api/admin.js` |
| Acesso além do permitido | papéis `viewer`, `editor`, `owner` conferidos no servidor em cada rota | `api/admin.js` |
| Abuso da API | limite por endereço, tamanho máximo de pedido e tipo de conteúdo conferido | `api/public.js`, `lib/http.js` |
| Robôs de varredura | caminhos típicos de ataque recebem 404 e ficam registrados | `index.js` |
| Vazamento em erros | resposta genérica; detalhes só no registro interno | `index.js` |
| Envio de arquivos | não existe: nenhum visitante ou administrador envia arquivo ao site | — |
| Download adulterado | o painel só aceita endereço da Release oficial; SHA-256 publicado em cada versão | `api/admin.js`, Releases |
| Segredos no código | nenhum; `SECRET` e `SETUP_TOKEN` são variáveis cifradas da Cloudflare | `wrangler.toml` |
| Senha padrão | não existe; a primeira conta é criada com o código de instalação | `api/admin.js` |
| Perda de dados | backup diário cifrado e conferido, restauração documentada e Time Travel do D1 | `jobs/maintenance.js` |
| Excesso de registro | IP reduzido, código diário para visitantes, prazos de apagamento | `lib/security.js` |
| Dependências | o servidor não usa bibliotecas; Dependabot acompanha as ações e a ferramenta de publicação | `.github/` |

## O que foi testado

- 21 testes automáticos do servidor, executados no navegador com um banco SQLite: contagem anônima, instalação,
  login, travamento, limites, sessão, CSRF, papéis, texto malicioso, endereço de download, painel, rotina diária,
  backup e restauração, erros e ausência de segredo.
- Para confirmar que os testes pegam falhas de verdade, a proteção CSRF e o travamento de conta foram desligados
  de propósito: os dois testes correspondentes falharam; religados, voltaram a passar.
- O painel foi percorrido à mão (instalação com segundo fator e todas as abas) com o banco de teste.

## O que NÃO foi testado

- **Nada foi publicado na Cloudflare.** Limites de CPU, o comportamento real do D1, do R2 e do agendamento só
  podem ser confirmados lá.
- Os testes com o Node rodam no GitHub Actions; não havia Node no computador onde o projeto foi montado.
- Não houve teste de invasão feito por terceiros nem teste de carga.
- A proteção contra ataques de negação de serviço é a do provedor (GitHub ou Cloudflare). Cada pedido à API
  grava um contador no banco: uma enxurrada de pedidos, vinda de muitos endereços, pode esgotar a cota diária de
  escritas do plano gratuito e deixar a contagem e o painel fora do ar até o dia seguinte. O site estático e os
  downloads não passam por ali.
- O executável do jogo **não tem assinatura digital** (ela é paga). O Windows pode mostrar um aviso; confira o
  SHA-256.

## Antes e depois de publicar

1. Ative em **Settings → Code security** o relato privado de vulnerabilidades, os alertas do Dependabot e a
   verificação de segredos.
2. Proteja a sua conta do GitHub (e da Cloudflare) com segundo fator: quem entra nelas troca o site e o jogo.
3. Depois de publicar o servidor, confira os cabeçalhos, o login com segundo fator, o travamento e um
   backup seguido de restauração.
4. Olhe o painel de vez em quando: tentativas de entrada, pedidos bloqueados e erros.
