const inrFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
});

const dateFormatter = new Intl.DateTimeFormat('en-IN', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});

/** Formats a numeric INR amount using the Indian numbering system (e.g. ₹50,00,000). */
export function formatInr(amount) {
  if (!Number.isFinite(amount)) {
    return '—';
  }
  return inrFormatter.format(amount);
}

/** Formats large INR totals compactly using Crores (Cr) and Lakhs (L) for KPI cards. */
export function formatInrCompact(amount) {
  if (!Number.isFinite(amount)) {
    return '—';
  }
  const abs = Math.abs(amount);
  if (abs >= 1e7) {
    return `₹${(amount / 1e7).toFixed(2)} Cr`;
  }
  if (abs >= 1e5) {
    return `₹${(amount / 1e5).toFixed(2)} L`;
  }
  return inrFormatter.format(amount);
}

/** Formats an ISO date string (YYYY-MM-DD) into a readable date (e.g. 12 Mar 2011). */
export function formatDate(isoDate) {
  if (!isoDate) {
    return '—';
  }
  const parsed = new Date(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) {
    return isoDate;
  }
  return dateFormatter.format(parsed);
}
