/**
 * Parses RFC-4180 style CSV text into an array of company objects.
 * Supports quoted values, escaped double quotes, and CRLF or LF line endings.
 */
export function parseCsv(csvText) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < csvText.length; i += 1) {
    const ch = csvText[i];

    if (inQuotes) {
      if (ch === '"') {
        if (csvText[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\r') {
      if (csvText[i + 1] === '\n') {
        i += 1;
      }
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else if (ch === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  if (rows.length === 0) {
    return [];
  }

  const headers = rows[0].map((h) => h.trim());
  const records = [];

  for (let r = 1; r < rows.length; r += 1) {
    const cols = rows[r];
    if (cols.length === 1 && cols[0].trim() === '') {
      continue;
    }

    const record = {};
    for (let c = 0; c < headers.length; c += 1) {
      const key = headers[c];
      const val = (cols[c] ?? '').trim();
      record[key] = key === 'paid_up_capital_inr' ? Number(val) : val;
    }
    records.push(record);
  }

  return records;
}
