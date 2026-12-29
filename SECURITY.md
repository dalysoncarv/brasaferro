# Segurança

## Encontrou um problema?

Use a opção **Security → Report a vulnerability** deste repositório no GitHub (relato privado). Não abra um
problema público com detalhes que permitam explorar a falha. Descreva o que viu, onde e como reproduzir.
Não há recompensa em dinheiro: é um projeto gratuito. Respondemos assim que possível.

## O que está no escopo

- O site (`public/`) e o servidor opcional (`backend/`).
- O pacote do jogo publicado nas Releases deste repositório.

Fora do escopo: serviços do GitHub e da Cloudflare, ataques de negação de serviço e engenharia social.

## Como conferir se o seu download é o original

Cada Release traz o arquivo `SHA256SUMS.txt`, e o site mostra o mesmo valor na página de download. No
PowerShell:

```powershell
Get-FileHash .\Brasaferro-3.1.0-win64.zip -Algorithm SHA256
```

Se o valor for diferente, apague o arquivo: ele não é o publicado pelo projeto.

As medidas de proteção do site e do servidor estão descritas em [docs/SEGURANCA.md](docs/SEGURANCA.md).
