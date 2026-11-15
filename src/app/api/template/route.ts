import { buildTemplate } from "@/lib/xlsx";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function GET() {
  const buffer = await buildTemplate();
  return new Response(new Uint8Array(buffer), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": 'attachment; filename="kalBench-template.xlsx"',
      "Cache-Control": "no-store",
    },
  });
}
