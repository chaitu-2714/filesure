export const CIN_STATE_NAMES = {
  UP: 'Uttar Pradesh',
  RJ: 'Rajasthan',
  TN: 'Tamil Nadu',
  KA: 'Karnataka',
  WB: 'West Bengal',
  MH: 'Maharashtra',
  GJ: 'Gujarat',
  TG: 'Telangana',
  KL: 'Kerala',
  DL: 'Delhi',
};

/** Decodes a 21-character Indian CIN into industry, state, year, and entity type parts. */
export function decodeCin(companyNumber) {
  const cin = String(companyNumber ?? '').trim().toUpperCase();
  if (cin.length < 15) {
    return null;
  }

  const industryCode = cin.slice(0, 6);
  const stateCode = cin.slice(6, 8);
  const stateName = CIN_STATE_NAMES[stateCode] ?? stateCode;
  const year = cin.slice(8, 12);
  const entityCode = cin.slice(12, 15);
  const entityLabel =
    entityCode === 'PTC' ? 'Private' : entityCode === 'PLC' ? 'Public' : entityCode;
  const serial = cin.slice(15);

  return {
    industryCode,
    stateCode,
    stateName,
    year,
    entityCode,
    entityLabel,
    serial,
    summaryLine: `${stateCode} · ${year} · ${entityCode}`,
  };
}

/**
 * Checks whether a query looks like a company number (mostly uppercase A-Z and 0-9, length >= 10)
 * and warns if its length is not 21 or if it contains characters outside A-Z and 0-9.
 */
export function checkCompanyNumberFormat(rawQuery) {
  const trimmed = String(rawQuery ?? '').trim();
  if (trimmed.length < 10) {
    return null;
  }

  const upperOrDigitCount = (trimmed.match(/[A-Z0-9]/g) ?? []).length;
  const hasDigit = /\d/.test(trimmed);
  if (!hasDigit || upperOrDigitCount / trimmed.length < 0.7) {
    return null;
  }

  const invalidChars = [...new Set(trimmed.match(/[^A-Z0-9]/g) ?? [])];
  const wrongLength = trimmed.length !== 21;

  if (!wrongLength && invalidChars.length === 0) {
    return null;
  }

  const messages = [];
  if (wrongLength) {
    messages.push(`A company number is 21 characters — this one is ${trimmed.length}.`);
  }
  if (invalidChars.length > 0) {
    const formattedChars = invalidChars.map((ch) => (ch === ' ' ? 'space' : ch)).join(', ');
    messages.push(`Only A-Z and 0-9 are allowed (found: ${formattedChars}).`);
  }

  return {
    length: trimmed.length,
    invalidChars,
    message: messages.join(' '),
  };
}
