// Imitação do D1 sobre o SQLite que vem com o Node (node:sqlite), só para os testes.
import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

export function createD1({ seed = false } = {}) {
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  const folder = new URL("../migrations/", import.meta.url);
  for (const file of readdirSync(folder).sort())
    if (file.endsWith(".sql") && (seed || file.startsWith("0001"))) db.exec(readFileSync(new URL(file, folder), "utf8"));

  // O D1 usa ?1, ?2...; o node:sqlite liga por posição, então cada ?N vira um ? com o valor certo.
  const prepare = (sql, args) => {
    const values = [];
    const statement = db.prepare(sql.replace(/\?(\d+)/g, (_, n) => { values.push(args[n - 1]); return "?"; }));
    return { statement, values };
  };
  const wrap = (sql, args = []) => ({
    bind: (...next) => wrap(sql, next),
    async first() { const { statement, values } = prepare(sql, args); return statement.get(...values) ?? null; },
    async all() { const { statement, values } = prepare(sql, args); return { results: statement.all(...values) }; },
    async run() { const { statement, values } = prepare(sql, args); return { meta: { changes: Number(statement.run(...values).changes) } }; }
  });

  return {
    prepare: sql => wrap(sql),
    async batch(list) {
      db.exec("BEGIN");
      try {
        const out = [];
        for (const item of list) out.push(await item.run());
        db.exec("COMMIT");
        return out;
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    }
  };
}
