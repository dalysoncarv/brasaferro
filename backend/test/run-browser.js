import { createBridgeD1 } from "./d1-bridge.js";
import { installFakeResponse } from "./helpers.js";
import { runTest, tests } from "./suite.js";

installFakeResponse();
const list = document.getElementById("list");
let failed = 0;
const only = new URLSearchParams(location.search).get("so");

for (const item of tests) {
  if (only && !item[0].includes(only)) continue;
  const line = document.createElement("li");
  list.append(line);
  const start = performance.now();
  try {
    await runTest(item, () => createBridgeD1("testes"));
    line.className = "ok";
    line.textContent = "PASSOU " + item[0] + " (" + Math.round(performance.now() - start) + " ms)";
  } catch (error) {
    failed++;
    line.className = "fail";
    line.textContent = "FALHOU " + item[0] + " — " + error.message;
    console.error(item[0], error);
  }
}
const total = list.children.length;
document.getElementById("summary").textContent = "RESULTADO: " + (total - failed) + " de " + total + " testes passaram";
