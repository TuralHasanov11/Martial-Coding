/**
 * Timestamps written to the Sheet: local time of Tural's spreadsheet (Europe/Berlin)
 * with an explicit UTC offset, e.g. "2026-12-09T22:34:05+01:00". Readable in the
 * Sheet and still unambiguous for code.
 */
export function formatLocalIso(date: Date, timeZone = process.env.SHEET_TIMEZONE || "Europe/Berlin"): string {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(date)
      .map((p) => [p.type, p.value]),
  ) as Record<string, string>;
  const local = Date.UTC(+parts.year!, +parts.month! - 1, +parts.day!, +parts.hour!, +parts.minute!, +parts.second!);
  const offsetMin = Math.round((local - Math.floor(date.getTime() / 1000) * 1000) / 60000);
  const sign = offsetMin >= 0 ? "+" : "-";
  const abs = Math.abs(offsetMin);
  const offset = `${sign}${String(Math.floor(abs / 60)).padStart(2, "0")}:${String(abs % 60).padStart(2, "0")}`;
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}${offset}`;
}

export function localDate(date: Date, timeZone = process.env.SHEET_TIMEZONE || "Europe/Berlin"): string {
  return formatLocalIso(date, timeZone).slice(0, 10);
}
