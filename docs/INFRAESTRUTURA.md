# Infraestrutura: como tudo se encaixa e como ligar

```
Visitante ──> GitHub Pages ............ site estático (public/)
    │
    ├──────> GitHub Releases .......... o jogo (.zip) e o SHA256SUMS.txt
    │
    └──────> Cloudflare Worker ........ OPCIONAL (backend/): contagem anônima, notícias e painel
                 ├── D1 ................ banco de dados (SQLite)
                 └── R2 ................ backups cifrados (opcional)
```

O site funciona inteiro sem o servidor. O servidor só é necessário para as estatísticas, as notícias e a área
restrita. O executável do jogo nunca fica no repositório: ele é distribuído só pelas Releases.

## Pastas

| Pasta | Conteúdo |
|---|---|
| `public/` | o site publicado (HTML, CSS, JavaScript e mídia, sem etapa de compilação) |
| `backend/src/` | o Worker: rotas, segurança, painel e rotina diária |
| `backend/migrations/` | versões do banco (`0001` cria as tabelas, `0002` é a carga inicial) |
| `backend/test/` | testes (no navegador e com o Node) |
| `tools/serve.ps1` | servidor local para ver o site e rodar os testes no Windows |
| `.github/` | publicação no Pages, testes automáticos e Dependabot |

## Ver o site no seu computador

```powershell
powershell -ExecutionPolicy RemoteSigned -File .\tools\serve.ps1 -Port 8787
```

Abra `http://localhost:8787/`. Os testes do servidor ficam em `http://localhost:8787/backend/test/` e o painel
de demonstração (com banco de mentira, na memória) em `http://localhost:8787/backend/test/painel.html`.
O servidor local só responde a este computador.

## Publicar o site (GitHub Pages)

1. Repositório público no GitHub com este conteúdo, ramo `main`.
2. **Settings → Pages → Build and deployment → Source: GitHub Actions.**
3. A ação **Publicar o site** envia a pasta `public/` a cada mudança nela.
4. Em `public/assets/js/config.js`, preencha `repo` com `usuario/repositorio`. Sem isso o botão de download
   fica desativado.
5. Crie a Release `vX.Y.Z` com o `.zip` do jogo e o `SHA256SUMS.txt`. O nome do arquivo tem de ser o mesmo
   de `public/assets/data/build-info.js`.

O GitHub Pages não deixa configurar cabeçalhos HTTP. Lá a proteção é o HTTPS obrigatório e a política (CSP)
escrita dentro de cada página. Os demais cabeçalhos (`public/_headers`) valem só quando a Cloudflare serve o site.

## Ligar o servidor (Cloudflare) — opcional

Você precisa de uma conta na Cloudflare e do Node.js 22.13 ou mais novo no seu computador. **Estes passos ainda
não foram executados numa conta de verdade**; o código foi testado localmente, com o banco SQLite.

```powershell
cd backend
npm install
npx wrangler login
npx wrangler d1 create brasaferro
```

Copie o `database_id` mostrado para o `wrangler.toml` e preencha ali `GITHUB_REPO` e `SITE_ORIGIN`
(o endereço do site, sem barra no fim). Depois cadastre os dois segredos. Para gerar um valor forte:

```powershell
$b = New-Object byte[] 48; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b); [Convert]::ToBase64String($b)
```

```powershell
npx wrangler secret put SECRET
```

```powershell
npx wrangler secret put SETUP_TOKEN
```

```powershell
npm run deploy
```

| Segredo | Para que serve | Regras |
|---|---|---|
| `SECRET` | base das chaves: senhas, segundo fator, códigos de visitante e backups | 32 caracteres ou mais; **guarde num gerenciador de senhas** |
| `SETUP_TOKEN` | permite criar a primeira conta | 20 ou mais; apague depois de usar |

Nunca escreva esses valores em arquivo do repositório.

### Primeira conta

1. Abra `https://<endereço-do-worker>/admin/`.
2. Informe o `SETUP_TOKEN`, um nome de usuário e uma senha de 12 caracteres ou mais.
3. Cadastre a chave no aplicativo autenticador do celular e confirme o código de 6 dígitos.
4. Guarde os 10 códigos de recuperação fora do computador. Cada um vale uma vez.
5. Apague o código de instalação:

```powershell
npx wrangler secret delete SETUP_TOKEN
```

Outras pessoas entram por **convite** (painel → Contas), com o papel `viewer` (só vê), `editor` (notícias e
mídia) ou `owner` (tudo). O convite vale 24 horas e uma vez.

### Ligar o site ao servidor

Em `public/assets/js/config.js`, preencha `apiBase` com o endereço do Worker. A política do site só permite
conexões com `*.workers.dev`; se usar domínio próprio, acrescente-o em `connect-src` nas páginas de `public/`
e em `public/_headers`.

Com isso o site passa a contar visitas e a mostrar, na página inicial, as notícias marcadas como **Publicada** no
painel (as 20 mais recentes; sem nenhuma, a área não aparece). Mídia, versões e catálogo do painel não mudam o site.

### Custos e limites

O plano gratuito da Cloudflare atende um projeto pequeno, com duas ressalvas: cada pedido tem 10 ms de
processamento (se o login der erro 1102, veja o comentário de `PBKDF2_ITERATIONS` no `wrangler.toml`) e o banco
tem limite de tamanho e de escritas por dia. Confira os valores atuais na documentação da Cloudflare antes de
depender deles.

## Rotina diária

Roda às 03:17 UTC (00:17 em Brasília): transforma eventos com mais de 30 dias em totais, apaga o que venceu
(segurança 90 dias, ações do administrador 1 ano, erros 30 dias) e, com o R2 ligado, grava um backup cifrado,
reabre o arquivo para conferir e mantém os 30 mais recentes. O painel mostra quando cada tarefa rodou.

## Backups e recuperação

### Ligar o backup (R2)

```powershell
npx wrangler r2 bucket create brasaferro-backups
```

Tire o `#` das três linhas de `[[r2_buckets]]` no `wrangler.toml` e publique de novo. Confira antes as condições
de cobrança do R2 na sua conta.

O backup leva contas, códigos de recuperação, versões, notícias, catálogo, mídia, totais diários e o registro de
ações. Não leva sessões, eventos detalhados, registros de segurança nem erros. É cifrado com AES-GCM: sem o
`SECRET` em uso quando foi feito, não abre.

### Restaurar

- **Pelo painel** (dono): aba Backups → escolha o arquivo → digite um código novo do autenticador. Tudo volta de
  uma vez (ou nada muda) e todas as sessões são encerradas.
- **Perdi o banco:** crie outro D1, atualize o `database_id`, mantenha o mesmo `SECRET`, cadastre um
  `SETUP_TOKEN` novo, `npm run deploy`, crie uma conta provisória em `/admin/` e restaure o backup. As contas do
  backup substituem a provisória.
- **Voltar no tempo (D1 Time Travel):** a Cloudflare guarda o histórico do banco por 7 dias no plano gratuito
  (30 no pago). Sobrescreve o banco atual:

```powershell
npx wrangler d1 time-travel restore DB --timestamp=2026-12-29T12:00:00Z
```

### Teste de recuperação

A cada backup o arquivo é reaberto automaticamente, e os testes automáticos restauram um backup num banco de
teste. Além disso, a cada três meses vale fazer um ensaio completo: criar um segundo banco, publicar uma cópia do
Worker com outro nome apontando para ele (mesmo bucket e mesmo `SECRET`) e restaurar o backup mais recente lá.

## Perdi o acesso

| Situação | O que fazer |
|---|---|
| Perdi o celular | entre com um código de recuperação |
| Outra conta perdeu tudo | um `owner` desativa a conta e convida um nome novo |
| O único dono perdeu senha e códigos | cadastre um `SETUP_TOKEN` novo, apague as contas com `npx wrangler d1 execute DB --remote --command "DELETE FROM admins"` e refaça a primeira conta |
| O `SECRET` vazou | troque-o, apague as contas como acima e refaça; backups antigos só abrem com o segredo antigo |

## Versões do banco

Mudanças no esquema entram como um novo arquivo em `backend/migrations/` (`0003_...sql`); o `npm run deploy`
aplica só o que falta. A carga inicial (`0002`) roda uma vez; versões e notícias novas entram pelo painel.
