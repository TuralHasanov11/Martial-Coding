import { google, type sheets_v4 } from "googleapis";
import type { GoogleAuth } from "./auth";
import { columnLetter } from "./sheet-schema";

export interface StoredRow<T> {
  /** 1-based Sheet row number (row 1 is the header). */
  rowNumber: number;
  data: T;
}

/**
 * A tab of the spreadsheet used as a table. Reads and writes go by header name,
 * so user-added or reordered columns are preserved. All writes use RAW input
 * so article titles like "=IMPORTXML(...)" are stored as text, never as formulas.
 */
export class SheetTable<Col extends string> {
  private header: string[] | null = null;

  constructor(
    private readonly api: sheets_v4.Sheets,
    private readonly spreadsheetId: string,
    readonly tab: string,
    private readonly columns: readonly Col[],
  ) {}

  /** Creates the tab when missing and appends any schema column missing from row 1. */
  async ensure(): Promise<void> {
    const meta = await this.api.spreadsheets.get({
      spreadsheetId: this.spreadsheetId,
      fields: "sheets.properties.title",
    });
    const exists = meta.data.sheets?.some((s) => s.properties?.title === this.tab) ?? false;
    if (!exists) {
      await this.api.spreadsheets.batchUpdate({
        spreadsheetId: this.spreadsheetId,
        requestBody: { requests: [{ addSheet: { properties: { title: this.tab, gridProperties: { frozenRowCount: 1 } } } }] },
      });
    }
    const current = await this.readHeader(true);
    const missing = this.columns.filter((c) => !current.includes(c));
    if (missing.length === 0) return;
    const next = [...current, ...missing];
    await this.api.spreadsheets.values.update({
      spreadsheetId: this.spreadsheetId,
      range: `${quote(this.tab)}!A1:${columnLetter(next.length - 1)}1`,
      valueInputOption: "RAW",
      requestBody: { values: [next] },
    });
    this.header = next;
  }

  async readAll(): Promise<Array<StoredRow<Record<Col, string>>>> {
    const res = await this.api.spreadsheets.values.get({
      spreadsheetId: this.spreadsheetId,
      range: quote(this.tab),
      valueRenderOption: "FORMATTED_VALUE",
    });
    const values = (res.data.values ?? []) as unknown[][];
    const [headerRow, ...body] = values;
    this.header = (headerRow ?? []).map((h) => String(h ?? "").trim());
    return body
      .map((cells, i) => ({ rowNumber: i + 2, data: this.toRecord(cells) }))
      .filter((r) => Object.values<string>(r.data).some((v) => v.trim() !== ""));
  }

  async append(rows: Array<Partial<Record<Col, string>>>): Promise<void> {
    if (rows.length === 0) return;
    const header = await this.readHeader();
    await this.api.spreadsheets.values.append({
      spreadsheetId: this.spreadsheetId,
      range: `${quote(this.tab)}!A1`,
      valueInputOption: "RAW",
      insertDataOption: "INSERT_ROWS",
      requestBody: { values: rows.map((r) => header.map((h) => (r as Record<string, string | undefined>)[h] ?? "")) },
    });
  }

  /** Updates only the given columns of one row (other cells are untouched). */
  async update(rowNumber: number, patch: Partial<Record<Col, string>>): Promise<void> {
    const header = await this.readHeader();
    const data = Object.entries(patch)
      .filter(([k]) => header.includes(k))
      .map(([k, v]) => ({
        range: `${quote(this.tab)}!${columnLetter(header.indexOf(k))}${rowNumber}`,
        values: [[v ?? ""]],
      }));
    if (data.length === 0) return;
    await this.api.spreadsheets.values.batchUpdate({
      spreadsheetId: this.spreadsheetId,
      requestBody: { valueInputOption: "RAW", data },
    });
  }

  private async readHeader(force = false): Promise<string[]> {
    if (this.header && !force) return this.header;
    const res = await this.api.spreadsheets.values.get({
      spreadsheetId: this.spreadsheetId,
      range: `${quote(this.tab)}!1:1`,
    });
    this.header = ((res.data.values?.[0] ?? []) as unknown[]).map((h) => String(h ?? "").trim());
    return this.header;
  }

  private toRecord(cells: unknown[]): Record<Col, string> {
    const header = this.header ?? [];
    const out = Object.fromEntries(this.columns.map((c) => [c, ""])) as Record<Col, string>;
    header.forEach((h, i) => {
      if ((this.columns as readonly string[]).includes(h)) {
        out[h as Col] = String(cells[i] ?? "");
      }
    });
    return out;
  }
}

export function sheetsApi(auth: GoogleAuth): sheets_v4.Sheets {
  return google.sheets({ version: "v4", auth });
}

/** Quotes a tab name for A1 notation ("My Tab" -> 'My Tab'). */
export function quote(tab: string): string {
  return `'${tab.replace(/'/g, "''")}'`;
}
