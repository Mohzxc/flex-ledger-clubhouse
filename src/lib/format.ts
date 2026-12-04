import { GYM_TIME_ZONE } from "./membership";

const money = new Intl.NumberFormat("en-EG", { style: "currency", currency: "EGP" });
const dateOnly = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});
const dateTime = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: GYM_TIME_ZONE,
});

export function formatMoney(amount: number): string {
  return money.format(amount);
}

/** Formats a YYYY-MM-DD date. */
export function formatDate(date: string | null): string {
  if (!date) return "—";
  return dateOnly.format(new Date(`${date.slice(0, 10)}T00:00:00Z`));
}

/** Formats a timestamp in the gym's time zone. */
export function formatDateTime(iso: string | null): string {
  if (!iso) return "—";
  return dateTime.format(new Date(iso));
}

export function daysLabel(days: number): string {
  return `${days} ${days === 1 ? "day" : "days"}`;
}

function csvCell(value: string | number): string {
  let text = String(value);
  // Stop spreadsheet apps from running a cell as a formula.
  if (/^[=+\-@]/.test(text) && typeof value === "string") text = `'${text}`;
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function downloadFile(filename: string, content: string, type: string): void {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export function downloadCsv(filename: string, rows: (string | number)[][]): void {
  downloadFile(filename, rows.map((r) => r.map(csvCell).join(",")).join("\n"), "text/csv");
}
