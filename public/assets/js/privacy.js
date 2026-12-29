"use strict";
(() => {
  const { h, config, repoUrl } = window.BF;
  const contact = document.getElementById("contact");
  if (config.contact) contact.textContent = "escreva para " + config.contact;
  else if (repoUrl()) contact.replaceChildren(h("a", { href: repoUrl() + "/issues", rel: "noopener", text: "abra um pedido nas Issues do projeto no GitHub" }));
  document.getElementById("counting-state").textContent = config.apiBase
    ? "Este site usa o servidor de estatísticas do projeto, que registra:"
    : "Hoje este site não faz nenhuma contagem de visitas. Se o servidor de estatísticas do projeto for ligado, ele registrará apenas:";
})();
