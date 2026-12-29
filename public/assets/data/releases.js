// Histórico de versões (a mais nova primeiro). "public" = distribuída ao público.
// A lista é JSON puro: TOOLS/make-seed.ps1 a lê para montar a carga inicial do banco.
window.BRASAFERRO_RELEASES = [
  {
    "version": "3.1.0", "date": "2026-12-29", "title": "Lançamento", "public": true,
    "notes": [
      "Primeira versão pública, gratuita.",
      "Motor atualizado para Unity 6000.7.1f1, que não tem a falha de segurança CVE-2025-59489 da versão anterior.",
      "Vozes dos chefes refeitas: sons próprios, sintetizados pelo projeto, com legendas.",
      "Correção: chefes não somem mais em monitores grandes com o zoom alto.",
      "Novo ícone, novo logotipo e tela de créditos revisada."
    ]
  },
  {
    "version": "3.0.0", "date": "2026-12-29", "title": "A atualização grande", "public": false,
    "notes": [
      "Ato II: cinco mapas e cinco chefes novos (dez regiões no total).",
      "Modo Partida: ondas, elites, perigos no chão, quatro dificuldades, desafios e modo infinito.",
      "Árvores com 356 talentos, muitos deles escondidos, e o Legado da conta.",
      "112 conquistas, 9 raridades, 27 itens únicos, forja, materiais e relíquias.",
      "Esquiva, tela de pausa e interface redesenhada."
    ]
  },
  {
    "version": "2.0.0", "date": "2026-12-29", "title": "A equipe", "public": false,
    "notes": [
      "Janela compacta, redimensionável e com fundo transparente.",
      "Equipe de três heróis, cada um com equipamento e talentos próprios.",
      "Vila personalizável, itens únicos com história e tela de chances de queda."
    ]
  },
  {
    "version": "1.0.0", "date": "2026-12-28", "title": "A primeira brasa", "public": false,
    "notes": [
      "Primeira versão jogável: uma faixa sobre a barra de tarefas, quatro classes e cinco chefes.",
      "Acampamento com quatro moradores e Novo jogo +."
    ]
  }
];
