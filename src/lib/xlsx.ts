import ExcelJS from "exceljs";
import { resultKey } from "./providers";
import { TEMPLATE_HEADERS, sampleAsRecords } from "./sample";
import { summarize } from "./stats";
import type { CaseRow, GradeCell, ModelInfo } from "./types";

const HEADER_FILL: ExcelJS.Fill = {
  type: "pattern",
  pattern: "solid",
  fgColor: { argb: "FFF4F4F5" },
};

const HEADER_FONT: Partial<ExcelJS.Font> = {
  bold: true,
  size: 10,
  color: { argb: "FF404040" },
};

const BORDER: Partial<ExcelJS.Borders> = {
  bottom: { style: "thin", color: { argb: "FFE5E5E5" } },
};

function styleHeader(row: ExcelJS.Row): void {
  row.height = 22;
  row.eachCell((cell) => {
    cell.fill = HEADER_FILL;
    cell.font = HEADER_FONT;
    cell.border = BORDER;
    cell.alignment = { vertical: "middle" };
  });
}

function widths(sheet: ExcelJS.Worksheet, values: number[]): void {
  values.forEach((width, index) => {
    sheet.getColumn(index + 1).width = width;
  });
}

export async function buildTemplate(): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "kalBench";

  const cases = workbook.addWorksheet("cases", {
    views: [{ state: "frozen", ySplit: 1 }],
  });
  cases.addRow([...TEMPLATE_HEADERS]);
  for (const record of sampleAsRecords()) {
    cases.addRow(TEMPLATE_HEADERS.map((header) => record[header] ?? ""));
  }
  widths(cases, [14, 12, 14, 48, 10, 44, 30, 34, 44, 12, 52, 12, 40]);
  styleHeader(cases.getRow(1));
  cases.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: 1, column: TEMPLATE_HEADERS.length },
  };
  cases.eachRow((row, rowNumber) => {
    if (rowNumber === 1) return;
    row.height = 150;
    row.eachCell({ includeEmpty: true }, (cell) => {
      cell.alignment = { vertical: "top", wrapText: true };
      cell.font = { size: 10 };
    });
  });
  cases.getColumn(5).numFmt = "0.##";
  cases.getColumn(12).numFmt = "0.##";

  const how = workbook.addWorksheet("how to use");
  widths(how, [118]);
  const lines = [
    ["kalBench dataset"],
    [""],
    ["Fill one row per candidate answer. One question can appear in several rows with different candidate answers."],
    ["Keep the header row exactly as it is; extra columns are ignored."],
    [""],
    ["case_id            unique id for this row (optional — falls back to case-N)"],
    ["question_id        groups rows that belong to the same question (optional)"],
    ["question_type      subjective, video, audio, signal, logo, file_upload, project_artifact,"],
    ["                   programming_sf, programming_mf, db, reading_comprehension, mcq, fill_in_the_blanks"],
    ["question           the task shown to the grader (required)"],
    ["max_marks          marks available for this question (defaults to 10)"],
    ["rubric             the mark scheme. Markdown headings and lists are preserved."],
    ["criteria           OPTIONAL weighted criteria, one per line: 'Label | marks'"],
    ["                   when present, the model scores each criterion separately"],
    ["checks             one verifiable check per line; the model reports pass/fail for each"],
    ["reference_answer   gold answer, used privately by the grader (optional but strongly recommended)"],
    ["candidate_id       who wrote this answer, e.g. student or model name (optional)"],
    ["candidate_answer   the answer being graded (required). Transcripts, code and links all work."],
    ["author_marks       your own human mark for that answer — the baseline for agreement"],
    ["author_reason      your own short justification (optional)"],
    [""],
    ["Rows without author_marks are still graded, but they are left out of the agreement, bias and exact-match columns."],
    ["Agreement is reported both in raw marks and as a share of max_marks, so 5-mark and 100-mark questions compare fairly."],
    ["You can delete the sample rows, or just upload this sheet as-is to try the tool."],
  ];
  for (const [text] of lines) {
    const row = how.addRow([text]);
    row.getCell(1).alignment = { wrapText: true, vertical: "top" };
    row.getCell(1).font = { size: 10, bold: text === "kalBench dataset" };
  }
  for (const index of [3, 4, 22, 23]) how.getRow(index).height = 28;

  const out = await workbook.xlsx.writeBuffer();
  return Buffer.from(out);
}

export type ExportPayload = {
  rows: CaseRow[];
  models: ModelInfo[];
  results: Record<string, GradeCell>;
};

export async function buildExport(payload: ExportPayload): Promise<Buffer> {
  const { rows, models, results } = payload;
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "kalBench";

  const summarySheet = workbook.addWorksheet("summary", {
    views: [{ state: "frozen", ySplit: 1 }],
  });
  summarySheet.addRow([
    "model",
    "provider",
    "gradings",
    "errors",
    "compared_to_author",
    "mean_abs_error",
    "mean_abs_error_pct",
    "exact_match",
    "within_1_mark",
    "within_10_pct",
    "bias",
    "bias_pct",
    "avg_latency_ms",
    "p95_latency_ms",
    "input_tokens",
    "output_tokens",
    "cost_usd",
    "cost_per_1k_gradings",
    "output_tokens_per_second",
    "avg_gateway_overhead_ms",
    "error_rate",
  ]);
  for (const item of summarize(rows, models, results)) {
    summarySheet.addRow([
      item.model.label,
      item.model.provider,
      item.graded,
      item.errors,
      item.compared,
      item.mae,
      item.maePct,
      item.exact,
      item.within1,
      item.within10,
      item.bias,
      item.biasPct,
      item.avgLatencyMs,
      item.p95LatencyMs,
      item.inputTokens,
      item.outputTokens,
      item.costUsd,
      item.costPer1k,
      item.outputTokensPerSecond,
      item.avgGatewayOverheadMs,
      item.errorRate,
    ]);
  }
  widths(summarySheet, [38, 12, 10, 8, 18, 15, 18, 13, 14, 14, 10, 10, 15, 14, 12, 13, 12, 18]);
  styleHeader(summarySheet.getRow(1));
  for (const col of [6, 11]) summarySheet.getColumn(col).numFmt = "0.00";
  for (const col of [7, 8, 9, 10, 12]) summarySheet.getColumn(col).numFmt = "0.0%";
  for (const col of [17, 18]) summarySheet.getColumn(col).numFmt = '"$"#,##0.0000';
  summarySheet.getColumn(19).width = 24;
  summarySheet.getColumn(20).width = 24;
  summarySheet.getColumn(21).width = 14;
  summarySheet.getColumn(21).numFmt = "0.0%";
  summarySheet.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: Math.max(1, summarySheet.rowCount), column: 21 },
  };

  const detail = workbook.addWorksheet("results", {
    views: [{ state: "frozen", ySplit: 1 }],
  });
  detail.addRow([
    "case_id",
    "question_id",
    "question_type",
    "candidate_id",
    "max_marks",
    "author_marks",
    "model",
    "provider",
    "model_id",
    "ai_marks",
    "delta_vs_author",
    "delta_pct_of_max",
    "criteria",
    "checks_passed",
    "checks_total",
    "latency_ms",
    "input_tokens",
    "output_tokens",
    "cost_usd",
    "reason",
    "checks",
    "error",
    "gateway_overhead_ms",
    "output_tokens_per_second",
  ]);

  for (const row of rows) {
    for (const model of models) {
      const cell = results[resultKey(row.row, model)];
      if (!cell) continue;
      const delta =
        cell.marks !== null && row.authorMarks !== null ? cell.marks - row.authorMarks : null;
      detail.addRow([
        row.caseId,
        row.questionId,
        row.kind,
        row.candidateId,
        row.maxMarks,
        row.authorMarks,
        model.label,
        model.provider,
        model.id,
        cell.marks,
        delta,
        delta !== null && row.maxMarks > 0 ? delta / row.maxMarks : null,
        cell.criteria
          .map((c) => {
            const cap = row.criteria.find((rc) => rc.label === c.label)?.marks;
            return `${c.label}: ${c.marks}${cap === null || cap === undefined ? "" : `/${cap}`}${c.note ? ` — ${c.note}` : ""}`;
          })
          .join("\n"),
        cell.checks.filter((c) => c.pass).length,
        cell.checks.length || null,
        cell.latencyMs,
        cell.inputTokens,
        cell.outputTokens,
        cell.costUsd,
        cell.reason ?? "",
        cell.checks.map((c) => `${c.pass ? "PASS" : "FAIL"} · ${c.check}${c.note ? ` — ${c.note}` : ""}`).join("\n"),
        cell.error ?? "",
        cell.gatewayOverheadMs ?? null,
        cell.status === "ok" && cell.outputTokens !== null && cell.latencyMs > 0 ? cell.outputTokens / (cell.latencyMs / 1000) : null,
      ]);
    }
  }
  widths(detail, [14, 12, 14, 12, 10, 13, 32, 12, 30, 10, 16, 16, 56, 13, 12, 12, 12, 13, 12, 62, 54, 40]);
  detail.getColumn(23).width = 24;
  detail.getColumn(24).width = 24;
  styleHeader(detail.getRow(1));
  detail.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: Math.max(1, detail.rowCount), column: 24 },
  };
  for (let r = 2; r <= detail.rowCount; r += 1) {
    const row = detail.getRow(r);
    row.height = 64;
    row.eachCell({ includeEmpty: true }, (cell) => {
      cell.alignment = { vertical: "top", wrapText: true };
      cell.font = { size: 10 };
    });
    row.getCell(11).numFmt = "+0.##;-0.##;0";
    row.getCell(12).numFmt = "+0.0%;-0.0%;0%";
  }
  detail.getColumn(19).numFmt = '"$"#,##0.000000';

  const out = await workbook.xlsx.writeBuffer();
  return Buffer.from(out);
}
