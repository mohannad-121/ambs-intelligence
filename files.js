import Papa from "papaparse";
export async function read(file) {
  if (!file || file.size > 3000000)
    throw Error("Choose a CSV or XLSX under 3 MB.");
  if (file.name.toLowerCase().endsWith(".xlsx")) {
    const { readSheet } = await import("read-excel-file/browser");
    const [keys, ...rows] = await readSheet(file);
    return rows.map((row) =>
      Object.fromEntries(
        row.flatMap((v, i) =>
          v == null
            ? []
            : [
                [
                  String(keys[i]).trim(),
                  v instanceof Date
                    ? v.toISOString().slice(0, 10)
                    : String(v).trim(),
                ],
              ],
        ),
      ),
    );
  }
  const parsed = Papa.parse(await file.text(), {
    header: true,
    skipEmptyLines: "greedy",
    transformHeader: (s) => s.trim(),
    transform: (s) => s.trim(),
  });
  if (parsed.errors.length) throw Error("Check CSV columns and quoting.");
  return parsed.data.map((r) =>
    Object.fromEntries(Object.entries(r).filter(([, v]) => v)),
  );
}
export function mapDLD(r, source) {
  const stage = { FINISHED: "Completed", "ON HOLD": "On Hold" }[
    r.project_status?.toUpperCase()
  ];
  return {
    name: r.project_name_en,
    emirate: "Dubai",
    source,
    area: r.area_name_en,
    developer: r.developer_name_en,
    category: r.project_type_en,
    completion: r.project_end_date,
    description: r.project_status
      ? "Source status " + r.project_status
      : undefined,
    stage,
  };
}
export async function download(rows, format, filename = "projects") {
  let content;
  if (format === "csv")
    content = new Blob(
      ["\ufeff", Papa.unparse(rows, { escapeFormulae: true })],
      { type: "text/csv;charset=utf-8" },
    );
  else {
    const { default: write } = await import("write-excel-file/browser");
    const keys = [...new Set(rows.flatMap(Object.keys))];
    const matrix = [keys, ...rows.map((r) => keys.map((k) => r[k] ?? ""))];
    content = await write(
      matrix.map((row) => row.map((v) => ({ type: String, value: String(v) }))),
    ).toBlob();
  }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(content);
  a.download = filename + "." + format;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
