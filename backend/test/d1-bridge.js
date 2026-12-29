// Imitação do D1 no navegador: cada comando vai para o SQLite do próprio Windows, pelo SITE/tools/serve.ps1.
async function send(payload) {
  const response = await fetch("/__sql", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Bridge": "brasaferro" },
    body: JSON.stringify(payload)
  });
  const data = await response.json();
  if (data.error) throw new Error("SQLite: " + data.error);
  return data;
}

export async function createBridgeD1(name, { seed = false, reset = true } = {}) {
  if (reset) await send({ db: name, op: "reset", seed });
  const wrap = (sql, args = []) => ({
    sql, args,
    bind: (...next) => wrap(sql, next),
    async first() { return (await send({ db: name, op: "query", sql, args })).rows[0] || null; },
    async all() { return { results: (await send({ db: name, op: "query", sql, args })).rows }; },
    async run() { return { meta: { changes: (await send({ db: name, op: "query", sql, args })).changes } }; }
  });
  return {
    prepare: sql => wrap(sql),
    async batch(list) { return send({ db: name, op: "batch", statements: list.map(s => ({ sql: s.sql, args: s.args })) }); }
  };
}
