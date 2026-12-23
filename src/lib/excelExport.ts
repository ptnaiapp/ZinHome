import * as XLSX from 'xlsx';

export interface ExcelColumnDef<T> {
  key: string;
  header: string;
  getValue: (row: T) => string | number | boolean | null | undefined;
  width?: number;
}

export interface ExportExcelOptions<T> {
  rows: T[];
  columns: ExcelColumnDef<T>[];
  sheetName: string;
  filePrefix: string;
}

function getTodayFileDateStamp(): string {
  const now = new Date();
  const dd = String(now.getDate()).padStart(2, '0');
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const yy = String(now.getFullYear()).slice(-2);
  return `${dd}-${mm}-${yy}`;
}

function sanitizeSheetName(name: string): string {
  const cleaned = name.replace(/[\\/?*[\]:]/g, ' ').trim();
  return (cleaned || 'DuLieu').slice(0, 31);
}

function sanitizeFilePrefix(prefix: string): string {
  return (
    prefix
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd')
      .replace(/Đ/g, 'D')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'zinhome-export'
  );
}

function normalizeCellValue(val: string | number | boolean | null | undefined): string | number {
  if (val === null || val === undefined) return '';
  if (typeof val === 'number') return Number.isFinite(val) ? val : '';
  if (typeof val === 'boolean') return val ? 'Có' : 'Không';
  return String(val);
}

/**
 * Exports rows & visible columns into a real `.xlsx` workbook in the browser.
 * File name automatically appends current date formatted as `dd-mm-yy`.
 */
export function exportToExcelXlsx<T>({
  rows,
  columns,
  sheetName,
  filePrefix,
}: ExportExcelOptions<T>): { ok: boolean; fileName: string; rowCount: number } {
  const safeFileName = `${sanitizeFilePrefix(filePrefix)}-${getTodayFileDateStamp()}.xlsx`;
  if (rows.length === 0 || columns.length === 0) {
    return { ok: false, fileName: safeFileName, rowCount: 0 };
  }

  const headerRow = columns.map((c) => c.header);
  const dataRows = rows.map((row) =>
    columns.map((c) => normalizeCellValue(c.getValue(row)))
  );

  const worksheet = XLSX.utils.aoa_to_sheet([headerRow, ...dataRows]);

  // Compute readable column widths capped at 48 chars
  worksheet['!cols'] = columns.map((col, colIdx) => {
    if (col.width) return { wch: Math.min(48, Math.max(8, col.width)) };
    let maxLen = col.header.length;
    for (let r = 0; r < dataRows.length; r += 1) {
      const cellStr = String(dataRows[r][colIdx] ?? '');
      if (cellStr.length > maxLen) maxLen = cellStr.length;
    }
    return { wch: Math.min(48, Math.max(10, maxLen + 3)) };
  });

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, sanitizeSheetName(sheetName));
  XLSX.writeFile(workbook, safeFileName);

  return { ok: true, fileName: safeFileName, rowCount: rows.length };
}
