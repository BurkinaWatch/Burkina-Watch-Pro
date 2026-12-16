const FORMULA_PREFIX = /^[=+\-@\t\r]/;
const PURE_NUMBER = /^-?\d+(?:[.,]\d+)?$/;

export function escapeCsvCell(value: string | number | boolean | Date | null | undefined): string {
  if (value == null) return "";
  let str = value instanceof Date ? value.toISOString() : String(value);

  if (FORMULA_PREFIX.test(str) && !PURE_NUMBER.test(str)) {
    str = `'${str}`;
  }

  if (/[",\r\n;]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }

  return str;
}

export function serializeCsv(
  rows: Array<Array<string | number | boolean | Date | null | undefined>>,
): string {
  return `\uFEFF${rows.map((row) => row.map(escapeCsvCell).join(";")).join("\n")}`;
}

export function formatCsvTimestamp(value: Date | string | null | undefined): string {
  if (!value) return "";
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? String(value) : date.toISOString();
}
