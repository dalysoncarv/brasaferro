"use strict";
(() => {
  const { h, releases, build, version, megabytes, date, repoUrl, downloadUrl } = window.BF;
  const $ = id => document.getElementById(id);
  const current = releases.find(r => r.version === version()) || releases[0];

  $("version-title").textContent = "Brasaferro " + version();
  const fact = (label, value) => h("li", {}, h("small", { text: label }), h("b", { text: value }));
  $("facts").append(
    fact("Versão", version()),
    fact("Publicada em", date((build && build.date) || (downloadUrl() && current && current.date))),
    fact("Tamanho", megabytes(build && build.bytes)),
    fact("Sistema", "Windows 64 bits"),
    fact("Preço", "Grátis"));

  const note = $("download-note");
  if (downloadUrl()) {
    note.append("O arquivo vem das ", h("a", { href: repoUrl() + "/releases", rel: "noopener", text: "Releases oficiais no GitHub" }), ".");
  } else {
    note.textContent = "A primeira Release ainda não foi publicada. Assim que for, este botão baixa o pacote direto do GitHub.";
  }

  if (build) {
    $("file-name").textContent = build.file;
    $("hash-command").textContent = "Get-FileHash .\\" + build.file + " -Algorithm SHA256";
    $("hash").textContent = build.sha256;
  }

  $("history").append(...releases.map(r => h("article", {},
    h("h3", { text: "Versão " + r.version + " — " + r.title }),
    h("p", { class: "small muted", text: date(r.date) + (r.public ? " · disponível para download" : " · versão de desenvolvimento, não distribuída") }),
    h("ul", {}, r.notes.map(n => h("li", { text: n }))))));
})();
