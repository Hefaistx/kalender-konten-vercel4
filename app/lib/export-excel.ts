// Unduh tabel sebagai file Excel (.xlsx) dengan judul dan header berwarna; dipakai semua menu monitoring dan master.

export type ExcelData = {
  judul: string;
  subjudul?: string;
  head: string[];
  rows: (string | number)[][];
  berkas: string;
  sheet?: string;
};

export async function unduhExcel({ judul, subjudul, head, rows, berkas, sheet = 'Data' }: ExcelData): Promise<void> {
  const XLSX = await import('xlsx-js-style');
  const aoa: (string | number)[][] = [[judul], ...(subjudul ? [[subjudul]] : []), head, ...rows];
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  const barisHead = subjudul ? 2 : 1;
  ws['!cols'] = head.map((h, c) => ({ wch: Math.min(45, Math.max(10, h.length + 2, ...rows.map(r => String(r[c] ?? '').length + 2))) }));
  head.forEach((_, c) => {
    const cell = ws[XLSX.utils.encode_cell({ r: barisHead, c })];
    if (cell) cell.s = { font: { bold: true, color: { rgb: 'FFFFFF' } }, fill: { fgColor: { rgb: '1C3972' } }, alignment: { wrapText: true, vertical: 'center' } };
  });
  ws['A1'].s = { font: { bold: true, sz: 13 } };
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheet.slice(0, 31));
  XLSX.writeFile(wb, berkas);
}
