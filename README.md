<p align="center">
  <img src="public/assets/img/brand/github-cover.png" alt="Brasaferro — RPG idle medieval gratuito para Windows" width="100%">
</p>

# Brasaferro

RPG idle medieval em pixel art que vive num canto da sua área de trabalho. O Rei apagou a Forja Eterna; reúna
até três heróis e devolva a brasa ao reino. A equipe luta sozinha enquanto você trabalha, e você assume o
controle quando quiser.

**Gratuito, independente, sem anúncios, sem compras, sem conta. Funciona sem internet.**

**Site oficial:** <https://dalysoncarv.github.io/brasaferro/>

## ⬇ Baixar

**[Baixe a versão mais recente nas Releases](../../releases/latest)** (Windows 10 21H1 ou mais novo, 64 bits).

1. Baixe o `Brasaferro-X.Y.Z-win64.zip`.
2. Botão direito → **Extrair tudo**. Não rode o jogo de dentro do `.zip`.
3. Abra `Brasaferro.exe`.

O executável não tem assinatura digital paga, então o Windows pode avisar que "protegeu o computador". Confira
antes a impressão digital do arquivo com a publicada na Release (`SHA256SUMS.txt`):

```powershell
Get-FileHash .\Brasaferro-3.1.0-win64.zip -Algorithm SHA256
```

Se for igual, clique em **Mais informações → Executar assim mesmo**.

**Requisitos:** Windows 10 (21H1) ou 11 de 64 bits, placa de vídeo com DirectX 10 ou mais novo, 4 GB de RAM e
200 MB livres. Testado só no Windows 11 a 1920 × 1080.

## Como é

| | |
|---|---|
| ![Equipe na Vila de Brasa](public/assets/img/gallery/t_gameplay_00.jpg) | ![Chefe: Ignara, a Serpe de Brasa](public/assets/img/gallery/t_chefe_01_serpent_luta.jpg) |
| ![A Cripta Sem Lua](public/assets/img/gallery/t_mapa_03_crypt.jpg) | ![Chefe: NightBorne](public/assets/img/gallery/t_chefe_03_nightborne_luta.jpg) |
| ![Árvore de talentos](public/assets/img/gallery/t_talentos_detalhe.jpg) | ![Modo Partida](public/assets/img/gallery/t_gameplay_partida.jpg) |

- **Três classes, quatro heróis:** Guerreiro (Bram e Ylva), Arqueira (Nara) e Maga (Odila). Jogue com um ou com os
  três juntos; cada um tem armas, armaduras, habilidades e árvore próprias.
- **Dois atos, dez regiões**, cada uma com inimigos, um chefe de três fases, um objeto interativo e um evento.
- **356 talentos** em quatro árvores, muitos escondidos até você cumprir o que pedem.
- **112 conquistas**, 9 raridades, 27 itens únicos, conjuntos de classe, forja e relíquias.
- **Modo Partida:** ondas, elites e perigos no chão, em quatro dificuldades, com desafios e modo infinito.
- Janela pequena e redimensionável, com fundo transparente, que dá para deixar sobre a barra de tarefas.

Histórico completo em [CHANGELOG.md](CHANGELOG.md). As capturas e os vídeos foram gravados dentro do próprio
jogo; nos vídeos, uma faixa com o nome cobre o painel vazio, e alguns avisos que entregariam segredos foram
apagados. A capa e o logotipo foram montados sobre uma dessas capturas.

## Este repositório

Aqui está o **site oficial** do jogo, um servidor opcional e a documentação. O código-fonte do jogo (Unity) não
faz parte dele, e o executável é distribuído só pelas Releases.

| Pasta | Conteúdo |
|---|---|
| [`public/`](public/) | o site (HTML, CSS e JavaScript, sem etapa de compilação) |
| [`backend/`](backend/) | opcional: contagem anônima, notícias e painel restrito (Cloudflare Workers + D1) |
| [`docs/`](docs/) | [infraestrutura](docs/INFRAESTRUTURA.md) (publicar, ligar o servidor, backups) e [segurança](docs/SEGURANCA.md) |
| [`tools/`](tools/) | servidor local para Windows |

Ver o site no seu computador:

```powershell
powershell -ExecutionPolicy RemoteSigned -File .\tools\serve.ps1
```

Depois abra `http://localhost:8787/`.

## Licença e créditos

O código do site, do servidor e a documentação são [MIT](LICENSE). A arte do jogo, as capturas e os ícones **não**
são: veja [NOTICE.md](NOTICE.md) e a [lista de autores](public/creditos.html). O jogo é gratuito e **não pode ser
vendido**.

Problemas de segurança: [SECURITY.md](SECURITY.md). Privacidade: a página
[Privacidade](public/privacidade.html) do site.

<sub>Brasaferro was made with Unity®. Unity is a trademark or registered trademark of Unity Technologies.
Copyright © 2005-2026 Unity Technologies. All rights reserved.</sub>
