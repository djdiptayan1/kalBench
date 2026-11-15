import ExcelJS from "exceljs";
import Papa from "papaparse";
import { normalizeRecords, normHeader } from "@/lib/dataset";

export const runtime = "nodejs";
export const maxDuration = 60;

const MAX_BYTES = 25 * 1024 * 1024;

function valueText(value: ExcelJS.CellValue): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "object") {
    if (value instanceof Date) return value.toISOString().slice(0, 10);
    if ("text" in value && typeof value.text === "string") return value.text.trim();
    if ("richText" in value && Array.isArray(value.richText)) {
      return value.richText.map((r) => r.text).join("").trim();
    }
    if ("result" in value) return valueText(value.result as ExcelJS.CellValue);
    if ("hyperlink" in value && "text" in value) return String(value.text ?? "").trim();
  }
  return String(value).trim();
}

function cellText(cell: ExcelJS.Cell): string {
  return valueText(cell.value);
}

async function parseXlsx(buffer: Buffer): Promise<Record<string, unknown>[]> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer as unknown as ExcelJS.Buffer);
  const sheet = workbook.worksheets[0];
  if (!sheet) throw new Error("The workbook has no sheets.");

  const headers: string[] = [];
  sheet.getRow(1).eachCell({ includeEmpty: false }, (cell, col) => {
    headers[col] = normHeader(cellText(cell));
  });
  if (!headers.some(Boolean)) throw new Error("The first row does not look like a header row.");

  const records: Record<string, unknown>[] = [];
  sheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
    if (rowNumber === 1) return;
    const record: Record<string, unknown> = {};
    let hasValue = false;
    headers.forEach((header, col) => {
      if (!header) return;
      const text = cellText(row.getCell(col));
      if (text) hasValue = true;
      record[header] = text;
    });
    if (hasValue) records.push(record);
  });
  return records;
}

function parseCsv(text: string): Record<string, unknown>[] {
  const parsed = Papa.parse<Record<string, unknown>>(text, {
    header: true,
    skipEmptyLines: "greedy",
    transformHeader: normHeader,
  });
  if (parsed.errors.length) {
    const first = parsed.errors[0];
    throw new Error(`CSV problem on row ${first.row ?? "?"}: ${first.message}`);
  }
  return parsed.data;
}

function parseJson(text: string): Record<string, unknown>[] {
  const parsed = JSON.parse(text) as unknown;
  const list = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === "object" && Array.isArray((parsed as { rows?: unknown }).rows)
      ? (parsed as { rows: unknown[] }).rows
      : null;
  if (!list) throw new Error("JSON must be an array of rows, or { rows: [...] }.");
  return list.filter((r): r is Record<string, unknown> => Boolean(r) && typeof r === "object");
}

export async function POST(req: Request) {
  try {
    const form = await req.formData();
    const file = form.get("file");
    if (!(file instanceof File)) {
      return Response.json({ error: "Attach a file in the `file` field." }, { status: 400 });
    }
    if (file.size > MAX_BYTES) {
      return Response.json({ error: "File is larger than 25 MB." }, { status: 413 });
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const name = file.name || "dataset";
    const lower = name.toLowerCase();
    const head = buffer.subarray(0, 4).toString("latin1");

    let records: Record<string, unknown>[];
    if (lower.endsWith(".xlsx") || lower.endsWith(".xlsm") || head.startsWith("PK")) {
      records = await parseXlsx(buffer);
    } else if (lower.endsWith(".json")) {
      records = parseJson(buffer.toString("utf8").replace(/^\uFEFF/, ""));
    } else {
      records = parseCsv(buffer.toString("utf8").replace(/^\uFEFF/, ""));
    }

    if (!records.length) {
      return Response.json({ error: "No data rows found below the header row." }, { status: 400 });
    }

    const { rows, warnings } = normalizeRecords(records);
    if (!rows.length) {
      return Response.json(
        {
          error:
            "No usable rows. Each row needs at least a `question` and a `candidate_answer` column.",
        },
        { status: 400 },
      );
    }

    return Response.json({ name, rows, warnings });
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : "Could not read that file." },
      { status: 400 },
    );
  }
}
