// node --test test/node.test.mjs   (Node 22.13 ou mais novo)
import { test } from "node:test";
import { createD1 } from "./d1-node.mjs";
import { installFakeResponse } from "./helpers.js";
import { runTest, tests } from "./suite.js";

installFakeResponse();
for (const item of tests) test(item[0], () => runTest(item, async () => createD1()));
