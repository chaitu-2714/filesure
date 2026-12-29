/** Computes real-time KPI aggregates and state/status breakdowns for dashboard visuals. */
export function computeDashboardMetrics(results, totalCompanies) {
  const matchCount = results.length;
  let totalCapital = 0;
  let activeCount = 0;
  let oldNameCount = 0;

  const nameCounts = new Map();
  const stateCounts = new Map();
  const statusCounts = new Map();

  for (const { company } of results) {
    totalCapital += Number.isFinite(company.paid_up_capital_inr) ? company.paid_up_capital_inr : 0;
    if (company.status === 'Active') {
      activeCount += 1;
    }
    if (company.old_name) {
      oldNameCount += 1;
    }
    nameCounts.set(company.name, (nameCounts.get(company.name) ?? 0) + 1);
    stateCounts.set(company.state, (stateCounts.get(company.state) ?? 0) + 1);
    statusCounts.set(company.status, (statusCounts.get(company.status) ?? 0) + 1);
  }

  let duplicateNameCount = 0;
  for (const count of nameCounts.values()) {
    if (count > 1) {
      duplicateNameCount += 1;
    }
  }

  const averageCapital = matchCount > 0 ? totalCapital / matchCount : 0;
  const activeRate = matchCount > 0 ? Math.round((activeCount / matchCount) * 100) : 0;
  const shareOfRegistry = totalCompanies > 0 ? ((matchCount / totalCompanies) * 100).toFixed(1) : '0.0';

  const statusOrder = ['Active', 'Amalgamated', 'Strike Off', 'Under Liquidation'];
  const statusBreakdown = statusOrder.map((status) => {
    const count = statusCounts.get(status) ?? 0;
    return {
      label: status,
      count,
      percent: matchCount > 0 ? Math.round((count / matchCount) * 100) : 0,
    };
  });

  const stateBreakdown = [...stateCounts.entries()]
    .map(([label, count]) => ({
      label,
      count,
      percent: matchCount > 0 ? Math.round((count / matchCount) * 100) : 0,
    }))
    .sort((a, b) => (b.count !== a.count ? b.count - a.count : a.label.localeCompare(b.label)));

  return {
    matchCount,
    totalCompanies,
    shareOfRegistry,
    uniqueNamesInResults: nameCounts.size,
    duplicateNameCount,
    totalCapital,
    averageCapital,
    activeCount,
    activeRate,
    oldNameCount,
    statusBreakdown,
    stateBreakdown,
  };
}

/** Sorts ranked search results according to the selected dashboard sort mode. */
export function sortSearchResults(results, sortBy = 'relevance') {
  if (sortBy === 'relevance') {
    return results;
  }

  const copy = [...results];
  if (sortBy === 'capital-desc') {
    copy.sort((a, b) => b.company.paid_up_capital_inr - a.company.paid_up_capital_inr);
  } else if (sortBy === 'capital-asc') {
    copy.sort((a, b) => a.company.paid_up_capital_inr - b.company.paid_up_capital_inr);
  } else if (sortBy === 'date-desc') {
    copy.sort((a, b) => b.company.incorporated.localeCompare(a.company.incorporated));
  } else if (sortBy === 'name-asc') {
    copy.sort((a, b) => {
      const cmp = a.company.name.localeCompare(b.company.name);
      return cmp !== 0 ? cmp : a.company.company_number.localeCompare(b.company.company_number);
    });
  }
  return copy;
}
