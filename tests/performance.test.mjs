import { test } from "bun:test";
import assert from "node:assert/strict";
import { summarize } from "../src/lib/stats.ts";
import { SAMPLE_ROWS } from "../src/lib/sample.ts";
import { buildExport } from "../src/lib/xlsx.ts";
import ExcelJS from "exceljs";

const model = { provider: "litellm", id: "test", label: "Test", inputPrice: null, outputPrice: null, contextWindow: null };
const cell = { status: "ok", marks: 4, criteria: [], checks: [], reason: "Graded", latencyMs: 1000, gatewayOverheadMs: 0, inputTokens: 100, outputTokens: 20, costUsd: 0, error: null };

test("throughput uses matched successful durations; zero overhead/cost remain measured", () => {
  const [summary] = summarize(SAMPLE_ROWS.slice(0, 3), [model], {
    "0|litellm:test": cell,
    "1|litellm:test": { ...cell, latencyMs: 3000, outputTokens: 60, gatewayOverheadMs: 10 },
    "2|litellm:test": { ...cell, status: "error", latencyMs: 9000, outputTokens: null, inputTokens: null, costUsd: null, gatewayOverheadMs: null },
  });
  assert.equal(summary.outputTokensPerSecond, 20);
  assert.equal(summary.avgGatewayOverheadMs, 5);
  assert.equal(summary.errorRate, 1 / 3);
  assert.equal(summary.costUsd, 0);
  assert.equal(summary.inputTokens, 200);
});

test("missing successful usage and prices stay unknown, including exported cells", async () => {
  const results = { "0|litellm:test": cell, "1|litellm:test": { ...cell, inputTokens: null, outputTokens: null, costUsd: null, gatewayOverheadMs: null } };
  const rows = SAMPLE_ROWS.slice(0, 2);
  const [summary] = summarize(rows, [model], results);
  assert.equal(summary.inputTokens, null);
  assert.equal(summary.outputTokens, null);
  assert.equal(summary.costUsd, null);
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(await buildExport({ rows, models: [model], results }));
  assert.equal(workbook.getWorksheet("summary").getRow(2).getCell(19).value, 20);
  assert.equal(workbook.getWorksheet("summary").getRow(2).getCell(17).value, null);
  assert.equal(workbook.getWorksheet("results").getRow(2).getCell(23).value, 0);
  assert.equal(workbook.getWorksheet("results").getRow(2).getCell(24).value, 20);
});
