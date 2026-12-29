import { computeDashboardMetrics, sortSearchResults } from './analytics.js';
import { createBookCarousel } from './book-carousel.js';
import { checkCompanyNumberFormat } from './cin.js';
import { parseCsv } from './csv.js';
import { formatDate, formatInr, formatInrCompact } from './format.js';
import {
  buildSearchIndex,
  normaliseText,
  searchCompanies,
  suggestCompanyNames,
} from './search.js';

const INITIAL_RENDER_LIMIT = 80;
const MAX_STATE_BARS = 6;
const THEME_STORAGE_KEY = 'company-search-theme';
const VALID_THEMES = new Set(['light', 'dark']);

const elements = {
  themeToggleBtn: document.getElementById('themeToggleBtn'),
  searchInput: document.getElementById('searchInput'),
  searchSuggestions: document.getElementById('searchSuggestions'),
  numberWarning: document.getElementById('numberWarning'),
  clearQueryBtn: document.getElementById('clearQueryBtn'),
  stateFilter: document.getElementById('stateFilter'),
  statusFilter: document.getElementById('statusFilter'),
  clearFiltersBtn: document.getElementById('clearFiltersBtn'),
  sortSelect: document.getElementById('sortSelect'),
  viewBookBtn: document.getElementById('viewBookBtn'),
  viewCardsBtn: document.getElementById('viewCardsBtn'),
  viewTableBtn: document.getElementById('viewTableBtn'),
  bookStage: document.getElementById('bookStage'),
  bookStageCount: document.getElementById('bookStageCount'),
  recoveryBanner: document.getElementById('recoveryBanner'),
  bookViewport: document.getElementById('bookViewport'),
  bookBoard: document.getElementById('bookBoard'),
  bookTrack: document.getElementById('bookTrack'),
  bookShadows: document.getElementById('bookShadows'),
  bookItems: document.getElementById('bookItems'),
  bookPrevBtn: document.getElementById('bookPrevBtn'),
  bookNextBtn: document.getElementById('bookNextBtn'),
  bookCaptionTitle: document.getElementById('bookCaptionTitle'),
  bookCaptionMeta: document.getElementById('bookCaptionMeta'),
  bookCaptionDecoded: document.getElementById('bookCaptionDecoded'),
  bookCaptionWhy: document.getElementById('bookCaptionWhy'),
  bookDetail: document.getElementById('bookDetail'),
  namesakePanel: document.getElementById('namesakePanel'),
  listRecoveryBanner: document.getElementById('listRecoveryBanner'),
  kpiMatchValue: document.getElementById('kpiMatchValue'),
  kpiMatchSub: document.getElementById('kpiMatchSub'),
  kpiCapitalValue: document.getElementById('kpiCapitalValue'),
  kpiCapitalSub: document.getElementById('kpiCapitalSub'),
  kpiActiveValue: document.getElementById('kpiActiveValue'),
  kpiActiveSub: document.getElementById('kpiActiveSub'),
  kpiActiveBar: document.getElementById('kpiActiveBar'),
  kpiHistoryValue: document.getElementById('kpiHistoryValue'),
  kpiHistorySub: document.getElementById('kpiHistorySub'),
  chartsSection: document.getElementById('chartsSection'),
  statusChart: document.getElementById('statusChart'),
  stateChart: document.getElementById('stateChart'),
  resultsSummary: document.getElementById('resultsSummary'),
  activePills: document.getElementById('activePills'),
  resultsList: document.getElementById('resultsList'),
  loadMoreWrap: document.getElementById('loadMoreWrap'),
  showAllBtn: document.getElementById('showAllBtn'),
  emptyState: document.getElementById('emptyState'),
};

const appState = {
  index: [],
  query: '',
  state: '',
  status: '',
  sortBy: 'relevance',
  viewMode: 'cards',
  manualViewOverride: false,
  lastHadQuery: false,
  showAll: false,
  theme: 'light',
};

let bookCarousel = null;
let namesakeMap = new Map();
let validStates = new Set();
let validStatuses = new Set();
let isApplyingHash = false;
let hashCommitTimer = null;
let lastPushedHash = '';

function parseHashState() {
  const raw = (window.location.hash ?? '').replace(/^#/, '');
  const params = new URLSearchParams(raw);
  return {
    query: params.get('q') ?? '',
    state: params.get('state') ?? '',
    status: params.get('status') ?? '',
  };
}

function buildHashString({ query, state, status }) {
  const params = new URLSearchParams();
  if (query.trim()) params.set('q', query.trim());
  if (state) params.set('state', state);
  if (status) params.set('status', status);
  const str = params.toString();
  return str ? `#${str}` : '';
}

function writeHash(nextHash, { push = false } = {}) {
  if (isApplyingHash) return;
  const baseUrl = window.location.href.split('#')[0];
  const targetUrl = nextHash ? `${baseUrl}${nextHash}` : baseUrl;

  try {
    if (push) {
      if (nextHash !== lastPushedHash) {
        history.pushState(null, '', targetUrl);
        lastPushedHash = nextHash;
      }
    } else if ((window.location.hash ?? '') !== nextHash) {
      history.replaceState(null, '', targetUrl);
    }
  } catch {
    if ((window.location.hash ?? '') !== nextHash) {
      window.location.hash = nextHash;
    }
  }
}

function syncUrlHash({ debouncePush = false, pushNow = false } = {}) {
  if (isApplyingHash) return;
  const nextHash = buildHashString(appState);

  if (hashCommitTimer) {
    clearTimeout(hashCommitTimer);
    hashCommitTimer = null;
  }

  if (pushNow) {
    writeHash(nextHash, { push: true });
    return;
  }

  writeHash(nextHash, { push: false });
  if (debouncePush) {
    hashCommitTimer = setTimeout(() => {
      writeHash(buildHashString(appState), { push: true });
    }, 450);
  }
}

function readSavedTheme() {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    if (saved && VALID_THEMES.has(saved)) {
      return saved;
    }
  } catch {
    // Ignore storage errors in restricted browsing contexts
  }
  return 'light';
}

function applyTheme(themeName, { persist = true } = {}) {
  const nextTheme = VALID_THEMES.has(themeName) ? themeName : 'light';
  appState.theme = nextTheme;
  document.documentElement.dataset.theme = nextTheme;

  const isDark = nextTheme === 'dark';
  if (elements.themeToggleBtn) {
    elements.themeToggleBtn.setAttribute('aria-pressed', String(isDark));
    elements.themeToggleBtn.setAttribute(
      'aria-label',
      isDark ? 'Switch to light theme' : 'Switch to dark theme',
    );
    elements.themeToggleBtn.querySelectorAll('.theme-option[data-theme-label]').forEach((opt) => {
      opt.classList.toggle('is-selected', opt.dataset.themeLabel === nextTheme);
    });
  }

  if (persist) {
    try {
      localStorage.setItem(THEME_STORAGE_KEY, nextTheme);
    } catch {
      // Ignore storage errors in restricted browsing contexts
    }
  }
}

function toggleTheme() {
  applyTheme(appState.theme === 'dark' ? 'light' : 'dark');
}

function statusSlug(status) {
  return status.toLowerCase().replace(/\s+/g, '-');
}

function matchBadgeText(match) {
  if (match.matchSource === 'company_number') {
    return match.matchKind === 'fuzzy' ? 'Company ID (typo tolerated)' : 'Matched company number';
  }
  if (match.matchSource === 'old_name') {
    return match.matchKind === 'fuzzy' ? 'Matched old name (fuzzy)' : 'Matched old name';
  }
  if (match.matchSource === 'name' && match.matchKind === 'fuzzy') {
    return 'Close spelling match';
  }
  return '';
}

function createMetaItem(label, value) {
  const wrap = document.createElement('div');
  wrap.className = 'meta-item';

  const labelEl = document.createElement('span');
  labelEl.className = 'meta-label';
  labelEl.textContent = label;

  const valueEl = document.createElement('span');
  valueEl.className = 'meta-value';
  valueEl.textContent = value;

  wrap.append(labelEl, valueEl);
  return wrap;
}

function renderCompanyCard(match) {
  const { company } = match;

  const card = document.createElement('article');
  card.className = 'company-card';

  const top = document.createElement('div');
  top.className = 'card-top';

  const titleGroup = document.createElement('div');
  titleGroup.className = 'card-title-group';

  const nameEl = document.createElement('h2');
  nameEl.className = 'company-name';
  nameEl.textContent = company.name;

  const subline = document.createElement('div');
  subline.className = 'card-subline';

  const cinEl = document.createElement('span');
  cinEl.className = 'cin-code';
  cinEl.textContent = company.company_number;
  subline.append(cinEl);

  const badgeLabel = matchBadgeText(match);
  if (badgeLabel) {
    const matchBadge = document.createElement('span');
    matchBadge.className = 'match-badge';
    matchBadge.textContent = badgeLabel;
    subline.append(matchBadge);
  }

  titleGroup.append(nameEl, subline);

  if (company.old_name) {
    const oldNameEl = document.createElement('p');
    oldNameEl.className = 'old-name-banner';
    const prefix = document.createTextNode('Formerly: ');
    const strong = document.createElement('strong');
    strong.textContent = company.old_name;
    oldNameEl.append(prefix, strong);
    titleGroup.append(oldNameEl);
  }

  const statusEl = document.createElement('span');
  statusEl.className = `status-badge status-${statusSlug(company.status)}`;
  statusEl.textContent = company.status;

  top.append(titleGroup, statusEl);

  const metaGrid = document.createElement('div');
  metaGrid.className = 'card-meta';
  metaGrid.append(
    createMetaItem('State', company.state),
    createMetaItem('Incorporated', formatDate(company.incorporated)),
    createMetaItem('Paid-up Capital', formatInr(company.paid_up_capital_inr)),
  );

  card.append(top, metaGrid);
  return card;
}

function renderResultsTable(matches) {
  const wrap = document.createElement('div');
  wrap.className = 'results-table-wrap';

  const table = document.createElement('table');
  table.className = 'registry-table';

  const thead = document.createElement('thead');
  const headRow = document.createElement('tr');
  const headers = [
    { label: 'Company Number', cls: '' },
    { label: 'Company Name', cls: '' },
    { label: 'State', cls: '' },
    { label: 'Incorporated', cls: '' },
    { label: 'Status', cls: '' },
    { label: 'Paid-up Capital', cls: 'num-col' },
  ];
  for (const h of headers) {
    const th = document.createElement('th');
    th.scope = 'col';
    if (h.cls) th.className = h.cls;
    th.textContent = h.label;
    headRow.append(th);
  }
  thead.append(headRow);

  const tbody = document.createElement('tbody');
  for (const match of matches) {
    const { company } = match;
    const tr = document.createElement('tr');

    const tdCin = document.createElement('td');
    const cinSpan = document.createElement('span');
    cinSpan.className = 'cin-code';
    cinSpan.textContent = company.company_number;
    tdCin.append(cinSpan);

    const tdName = document.createElement('td');
    tdName.className = 'table-name-cell';
    const nameStrong = document.createElement('strong');
    nameStrong.textContent = company.name;
    tdName.append(nameStrong);
    if (company.old_name) {
      const oldNote = document.createElement('span');
      oldNote.className = 'table-sub-note';
      oldNote.textContent = `Formerly: ${company.old_name}`;
      tdName.append(oldNote);
    }
    const badgeLabel = matchBadgeText(match);
    if (badgeLabel) {
      const badge = document.createElement('span');
      badge.className = 'match-badge';
      badge.textContent = badgeLabel;
      tdName.append(badge);
    }

    const tdState = document.createElement('td');
    tdState.textContent = company.state;

    const tdDate = document.createElement('td');
    tdDate.textContent = formatDate(company.incorporated);

    const tdStatus = document.createElement('td');
    const statusBadge = document.createElement('span');
    statusBadge.className = `status-badge status-${statusSlug(company.status)}`;
    statusBadge.textContent = company.status;
    tdStatus.append(statusBadge);

    const tdCap = document.createElement('td');
    tdCap.className = 'num-col';
    tdCap.textContent = formatInr(company.paid_up_capital_inr);

    tr.append(tdCin, tdName, tdState, tdDate, tdStatus, tdCap);
    tbody.append(tr);
  }

  table.append(thead, tbody);
  wrap.append(table);
  return wrap;
}

function renderKpis(metrics) {
  elements.kpiMatchValue.textContent = String(metrics.matchCount);
  elements.kpiMatchSub.textContent =
    metrics.matchCount === 0
      ? '0% of registry matched'
      : `${metrics.shareOfRegistry}% of registry · ${metrics.uniqueNamesInResults} unique names`;

  elements.kpiCapitalValue.textContent =
    metrics.matchCount > 0 ? formatInrCompact(metrics.totalCapital) : '₹0';
  elements.kpiCapitalSub.textContent =
    metrics.matchCount > 0
      ? `Avg ${formatInrCompact(metrics.averageCapital)} per firm`
      : 'No capital in view';

  elements.kpiActiveValue.textContent = `${metrics.activeRate}%`;
  elements.kpiActiveBar.style.width = `${metrics.activeRate}%`;
  elements.kpiActiveSub.textContent = `${metrics.activeCount} of ${metrics.matchCount} active`;

  elements.kpiHistoryValue.textContent = String(metrics.oldNameCount);
  elements.kpiHistorySub.textContent = `${metrics.oldNameCount} with former name · ${metrics.duplicateNameCount} shared names`;
}

function renderBarRows(container, items, { activeValue, onSelect, useStatusColor = false }) {
  container.replaceChildren();
  const maxCount = Math.max(1, ...items.map((item) => item.count));

  for (const item of items) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'chart-row-btn';
    if (activeValue === item.label) {
      btn.classList.add('is-selected');
    }
    btn.setAttribute('aria-pressed', String(activeValue === item.label));
    btn.addEventListener('click', () => onSelect(item.label));

    const label = document.createElement('span');
    label.className = 'chart-row-label';
    label.textContent = item.label;
    label.title = item.label;

    const track = document.createElement('div');
    track.className = 'chart-track';
    const fill = document.createElement('div');
    fill.className = useStatusColor ? `chart-fill fill-${statusSlug(item.label)}` : 'chart-fill';
    const widthPct = item.count === 0 ? 0 : Math.max(4, Math.round((item.count / maxCount) * 100));
    fill.style.width = `${widthPct}%`;
    track.append(fill);

    const countEl = document.createElement('span');
    countEl.className = 'chart-row-count';
    countEl.textContent = `${item.count} (${item.percent}%)`;

    btn.append(label, track, countEl);
    container.append(btn);
  }
}

function renderCharts(metrics) {
  if (metrics.matchCount === 0) {
    elements.chartsSection.hidden = true;
    return;
  }

  elements.chartsSection.hidden = false;

  renderBarRows(elements.statusChart, metrics.statusBreakdown, {
    activeValue: appState.status,
    useStatusColor: true,
    onSelect: (statusLabel) => {
      const next = appState.status === statusLabel ? '' : statusLabel;
      appState.status = next;
      elements.statusFilter.value = next;
      appState.showAll = false;
      syncUrlHash({ pushNow: true });
      render();
    },
  });

  renderBarRows(elements.stateChart, metrics.stateBreakdown.slice(0, MAX_STATE_BARS), {
    activeValue: appState.state,
    useStatusColor: false,
    onSelect: (stateLabel) => {
      const next = appState.state === stateLabel ? '' : stateLabel;
      appState.state = next;
      elements.stateFilter.value = next;
      appState.showAll = false;
      syncUrlHash({ pushNow: true });
      render();
    },
  });
}

function renderActivePills() {
  elements.activePills.replaceChildren();
  const items = [];
  if (appState.query.trim()) {
    items.push(`Query: "${appState.query.trim()}"`);
  }
  if (appState.state) {
    items.push(`State: ${appState.state}`);
  }
  if (appState.status) {
    items.push(`Status: ${appState.status}`);
  }

  for (const text of items) {
    const pill = document.createElement('span');
    pill.className = 'active-pill';
    pill.textContent = text;
    elements.activePills.append(pill);
  }
}

function renderEmptyState(emptyState) {
  elements.emptyState.replaceChildren();
  elements.emptyState.hidden = false;

  const heading = document.createElement('h2');
  const trimmedQuery = appState.query.trim();
  heading.textContent = trimmedQuery
    ? `No companies matched "${trimmedQuery}"`
    : 'No companies match the selected filters';

  const lead = document.createElement('p');
  lead.className = 'empty-lead';
  if (trimmedQuery && emptyState.hasFilters && emptyState.unfilteredCount === 0) {
    lead.textContent = 'No company name, former name, or company number matched your search even before filtering.';
  } else if (trimmedQuery && emptyState.hasFilters && emptyState.unfilteredCount > 0) {
    lead.textContent = 'Your search matched companies in the dataset, but your current state or status filters hid them.';
  } else if (trimmedQuery) {
    lead.textContent = 'We searched current names, 90 former names, and all company numbers with typo tolerance.';
  } else {
    lead.textContent = 'Try broadening your state or status filter to view matching companies.';
  }

  elements.emptyState.append(heading, lead);

  if (emptyState.hasFilters && emptyState.unfilteredCount > 0) {
    const conflictBox = document.createElement('div');
    conflictBox.className = 'filter-conflict-box';

    const conflictText = document.createElement('span');
    const statePreview = emptyState.availableStates.slice(0, 4).join(', ');
    const moreSuffix = emptyState.availableStates.length > 4 ? ', …' : '';
    conflictText.textContent = `${emptyState.unfilteredCount} matching ${
      emptyState.unfilteredCount === 1 ? 'company exists' : 'companies exist'
    } outside your active filters (in ${statePreview}${moreSuffix}).`;

    const clearFiltersBtn = document.createElement('button');
    clearFiltersBtn.type = 'button';
    clearFiltersBtn.className = 'primary-btn';
    clearFiltersBtn.textContent = `Clear filters (show ${emptyState.unfilteredCount})`;
    clearFiltersBtn.addEventListener('click', () => {
      resetFilters();
    });

    conflictBox.append(conflictText, clearFiltersBtn);
    elements.emptyState.append(conflictBox);
  }

  const tipsWrap = document.createElement('div');
  tipsWrap.className = 'empty-suggestions';
  const tipsHeading = document.createElement('h3');
  tipsHeading.textContent = 'What to try next';
  const tipsList = document.createElement('ul');

  const tips = [
    'Check for extra words or spelling differences—for example, try a single core word like "chandika".',
    'Search by a former company name (90 records carry an old name), such as "Everline Foods".',
    'Search by full or partial company number (CIN), such as "U63241UP".',
  ];
  if (emptyState.hasFilters && emptyState.unfilteredCount === 0) {
    tips.unshift('Reset your state or status filters to search across all 600 companies.');
  }

  for (const tip of tips) {
    const li = document.createElement('li');
    li.textContent = tip;
    tipsList.append(li);
  }
  tipsWrap.append(tipsHeading, tipsList);
  elements.emptyState.append(tipsWrap);

  const actions = document.createElement('div');
  actions.className = 'empty-actions';

  for (const hint of emptyState.nameSuggestions ?? []) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'chip-btn';
    btn.textContent =
      hint.source === 'old_name'
        ? `Did you mean "${hint.suggestedName}" (old name)?`
        : `Did you mean "${hint.suggestedName}"?`;
    btn.addEventListener('click', () => {
      setQuery(hint.suggestedName, { fromChip: true });
      elements.searchInput.focus();
    });
    actions.append(btn);
  }

  for (const hint of emptyState.tokenSuggestions) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'chip-btn';
    btn.textContent = `Try "${hint.token}" (${hint.count})`;
    btn.addEventListener('click', () => {
      setQuery(hint.token);
    });
    actions.append(btn);
  }

  if (trimmedQuery) {
    const clearSearchBtn = document.createElement('button');
    clearSearchBtn.type = 'button';
    clearSearchBtn.className = 'secondary-btn';
    clearSearchBtn.textContent = 'Clear search text';
    clearSearchBtn.addEventListener('click', () => {
      setQuery('');
    });
    actions.append(clearSearchBtn);
  }

  if (emptyState.hasFilters) {
    const resetAllBtn = document.createElement('button');
    resetAllBtn.type = 'button';
    resetAllBtn.className = 'secondary-btn';
    resetAllBtn.textContent = 'Reset search & filters';
    resetAllBtn.addEventListener('click', () => {
      resetAll();
    });
    actions.append(resetAllBtn);
  }

  elements.emptyState.append(actions);
}

function updateViewButtons() {
  const isBook = appState.viewMode === 'book';
  const isCards = appState.viewMode === 'cards';
  const isTable = appState.viewMode === 'table';

  elements.viewBookBtn.classList.toggle('is-active', isBook);
  elements.viewBookBtn.setAttribute('aria-pressed', String(isBook));
  elements.viewCardsBtn.classList.toggle('is-active', isCards);
  elements.viewCardsBtn.setAttribute('aria-pressed', String(isCards));
  elements.viewTableBtn.classList.toggle('is-active', isTable);
  elements.viewTableBtn.setAttribute('aria-pressed', String(isTable));
  elements.resultsList.classList.toggle('is-table-mode', isTable);
}

function renderNumberWarning() {
  if (!elements.numberWarning) return;
  const warning = checkCompanyNumberFormat(appState.query);
  if (warning) {
    elements.numberWarning.textContent = warning.message;
    elements.numberWarning.hidden = false;
  } else {
    elements.numberWarning.textContent = '';
    elements.numberWarning.hidden = true;
  }
}

function renderSearchSuggestions(searchOutcome, trimmedQuery) {
  if (!elements.searchSuggestions) return;

  if (!trimmedQuery || checkCompanyNumberFormat(trimmedQuery) || /\d{4,}/.test(trimmedQuery)) {
    elements.searchSuggestions.replaceChildren();
    elements.searchSuggestions.hidden = true;
    return;
  }

  const normQ = normaliseText(trimmedQuery);
  const suggestions = [];
  const seen = new Set();

  if (searchOutcome.results.length === 0) {
    const list =
      searchOutcome.emptyState?.nameSuggestions ??
      suggestCompanyNames(appState.index, trimmedQuery, 5);
    for (const item of list) {
      if (seen.has(item.suggestedName)) continue;
      seen.add(item.suggestedName);
      suggestions.push(item);
    }
  } else {
    const topResult = searchOutcome.results[0];
    const hasFuzzyOrRecovery =
      Boolean(searchOutcome.recoveryNote) ||
      topResult.matchKind === 'fuzzy' ||
      topResult.matchKind === 'phonetic';

    if (hasFuzzyOrRecovery) {
      for (const r of searchOutcome.results) {
        const candidateName =
          r.matchSource === 'old_name' ? r.company.old_name : r.company.name;
        if (!candidateName || seen.has(candidateName)) continue;
        if (normaliseText(candidateName) === normQ) continue;
        seen.add(candidateName);
        suggestions.push({
          suggestedName: candidateName,
          source: r.matchSource,
        });
        if (suggestions.length >= 4) break;
      }
    }
  }

  if (suggestions.length === 0) {
    elements.searchSuggestions.replaceChildren();
    elements.searchSuggestions.hidden = true;
    return;
  }

  const label = document.createElement('span');
  label.className = 'search-suggestions-label';
  label.textContent = 'Did you mean:';

  const nodes = [label];
  for (const item of suggestions) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'suggestion-pill-btn';
    btn.textContent = item.suggestedName;
    if (item.source === 'old_name') {
      const tag = document.createElement('small');
      tag.textContent = 'Former name';
      btn.append(tag);
    }
    btn.addEventListener('click', () => {
      setQuery(item.suggestedName, { fromChip: true });
      elements.searchInput.focus();
    });
    nodes.push(btn);
  }

  elements.searchSuggestions.replaceChildren(...nodes);
  elements.searchSuggestions.hidden = false;
}

function render() {
  renderNumberWarning();

  const searchOutcome = searchCompanies(appState.index, {
    query: appState.query,
    state: appState.state,
    status: appState.status,
  });
  const { results, totalCompanies, recoveryNote, emptyState } = searchOutcome;

  renderSearchSuggestions(searchOutcome, appState.query.trim());

  const sortedResults = sortSearchResults(results, appState.sortBy);
  const metrics = computeDashboardMetrics(sortedResults, totalCompanies);

  const hasFilters = Boolean(appState.state || appState.status);
  elements.clearFiltersBtn.hidden = !hasFilters;
  elements.clearQueryBtn.hidden = appState.query.length === 0;

  renderKpis(metrics);
  renderCharts(metrics);
  renderActivePills();
  updateViewButtons();

  if (sortedResults.length === 0) {
    elements.resultsSummary.textContent = `0 of ${totalCompanies} companies shown`;
    elements.bookStage.hidden = true;
    elements.recoveryBanner.hidden = true;
    elements.listRecoveryBanner.hidden = true;
    elements.resultsList.hidden = true;
    elements.resultsList.replaceChildren();
    elements.loadMoreWrap.hidden = true;
    renderEmptyState(emptyState);
    return;
  }

  elements.emptyState.hidden = true;
  elements.emptyState.replaceChildren();

  const summaryBase =
    sortedResults.length === totalCompanies
      ? `Showing all ${totalCompanies} companies`
      : `Showing ${sortedResults.length} matching ${
          sortedResults.length === 1 ? 'company' : 'companies'
        } of ${totalCompanies}`;

  if (appState.viewMode === 'book' && bookCarousel) {
    elements.resultsSummary.textContent = summaryBase;
    elements.bookStage.hidden = false;
    elements.listRecoveryBanner.hidden = true;
    if (recoveryNote) {
      elements.recoveryBanner.textContent = recoveryNote;
      elements.recoveryBanner.hidden = false;
    } else {
      elements.recoveryBanner.textContent = '';
      elements.recoveryBanner.hidden = true;
    }
    elements.resultsList.hidden = true;
    elements.resultsList.replaceChildren();
    elements.loadMoreWrap.hidden = true;
    bookCarousel.setItems(sortedResults);
    return;
  }

  elements.bookStage.hidden = true;
  elements.recoveryBanner.hidden = true;
  if (recoveryNote) {
    elements.listRecoveryBanner.textContent = recoveryNote;
    elements.listRecoveryBanner.hidden = false;
  } else {
    elements.listRecoveryBanner.textContent = '';
    elements.listRecoveryBanner.hidden = true;
  }
  elements.resultsList.hidden = false;

  const limit = appState.showAll ? sortedResults.length : INITIAL_RENDER_LIMIT;
  const visible = sortedResults.slice(0, limit);

  elements.resultsSummary.textContent =
    visible.length < sortedResults.length
      ? `${summaryBase} (displaying first ${visible.length})`
      : summaryBase;

  if (appState.viewMode === 'table') {
    elements.resultsList.replaceChildren(renderResultsTable(visible));
  } else {
    const fragment = document.createDocumentFragment();
    for (const match of visible) {
      fragment.append(renderCompanyCard(match));
    }
    elements.resultsList.replaceChildren(fragment);
  }

  if (visible.length < sortedResults.length) {
    elements.loadMoreWrap.hidden = false;
    elements.showAllBtn.textContent = `Show all ${sortedResults.length} matching companies`;
  } else {
    elements.loadMoreWrap.hidden = true;
  }
}

function syncViewOnQueryChange(nextQuery, { fromChip = false } = {}) {
  const hasQuery = nextQuery.trim().length > 0;
  if (hasQuery && (!appState.lastHadQuery || fromChip)) {
    appState.viewMode = 'book';
    appState.manualViewOverride = false;
  } else if (!hasQuery && appState.lastHadQuery && !appState.manualViewOverride) {
    appState.viewMode = 'cards';
  }
  appState.lastHadQuery = hasQuery;
}

function setQuery(nextQuery, { fromChip = false, pushNow = true } = {}) {
  appState.query = nextQuery;
  appState.showAll = false;
  elements.searchInput.value = nextQuery;
  syncViewOnQueryChange(nextQuery, { fromChip });
  syncUrlHash({ pushNow });
  render();
}

function resetFilters() {
  appState.state = '';
  appState.status = '';
  appState.showAll = false;
  elements.stateFilter.value = '';
  elements.statusFilter.value = '';
  syncUrlHash({ pushNow: true });
  render();
}

function resetAll() {
  appState.query = '';
  appState.state = '';
  appState.status = '';
  appState.showAll = false;
  appState.manualViewOverride = false;
  appState.lastHadQuery = false;
  appState.viewMode = 'cards';
  elements.searchInput.value = '';
  elements.stateFilter.value = '';
  elements.statusFilter.value = '';
  syncUrlHash({ pushNow: true });
  render();
}

function applyFromHash() {
  isApplyingHash = true;
  const parsed = parseHashState();
  const nextQuery = parsed.query;
  const nextState = validStates.has(parsed.state) ? parsed.state : '';
  const nextStatus = validStatuses.has(parsed.status) ? parsed.status : '';

  appState.query = nextQuery;
  appState.state = nextState;
  appState.status = nextStatus;
  appState.showAll = false;
  appState.manualViewOverride = false;
  appState.lastHadQuery = nextQuery.trim().length > 0;
  appState.viewMode = appState.lastHadQuery ? 'book' : 'cards';

  elements.searchInput.value = nextQuery;
  elements.stateFilter.value = nextState;
  elements.statusFilter.value = nextStatus;
  lastPushedHash = buildHashString(appState);

  render();
  isApplyingHash = false;
}

function populateSelectOptions(companies) {
  const states = [...new Set(companies.map((c) => c.state))].sort();
  const statuses = [...new Set(companies.map((c) => c.status))].sort();
  validStates = new Set(states);
  validStatuses = new Set(statuses);

  elements.stateFilter.replaceChildren(new Option(`All states (${states.length})`, ''));
  for (const state of states) {
    elements.stateFilter.append(new Option(state, state));
  }

  elements.statusFilter.replaceChildren(new Option(`All statuses (${statuses.length})`, ''));
  for (const status of statuses) {
    elements.statusFilter.append(new Option(status, status));
  }
}

function buildNamesakeMap(companies) {
  const map = new Map();
  for (const company of companies) {
    if (!map.has(company.name)) {
      map.set(company.name, []);
    }
    map.get(company.name).push(company);
  }
  return map;
}

function wireEvents() {
  elements.searchInput.addEventListener('input', (event) => {
    appState.query = event.target.value;
    appState.showAll = false;
    syncViewOnQueryChange(appState.query);
    syncUrlHash({ debouncePush: true });
    render();
  });

  elements.clearQueryBtn.addEventListener('click', () => {
    setQuery('');
    elements.searchInput.focus();
  });

  elements.stateFilter.addEventListener('change', (event) => {
    appState.state = event.target.value;
    appState.showAll = false;
    syncUrlHash({ pushNow: true });
    render();
  });

  elements.statusFilter.addEventListener('change', (event) => {
    appState.status = event.target.value;
    appState.showAll = false;
    syncUrlHash({ pushNow: true });
    render();
  });

  elements.clearFiltersBtn.addEventListener('click', () => {
    resetFilters();
  });

  elements.sortSelect.addEventListener('change', (event) => {
    appState.sortBy = event.target.value;
    appState.showAll = false;
    render();
  });

  elements.viewBookBtn.addEventListener('click', () => {
    if (appState.viewMode !== 'book') {
      appState.viewMode = 'book';
      appState.manualViewOverride = true;
      render();
    }
  });

  elements.viewCardsBtn.addEventListener('click', () => {
    if (appState.viewMode !== 'cards') {
      appState.viewMode = 'cards';
      appState.manualViewOverride = true;
      render();
    }
  });

  elements.viewTableBtn.addEventListener('click', () => {
    if (appState.viewMode !== 'table') {
      appState.viewMode = 'table';
      appState.manualViewOverride = true;
      render();
    }
  });

  elements.showAllBtn.addEventListener('click', () => {
    appState.showAll = true;
    render();
  });

  if (elements.themeToggleBtn) {
    elements.themeToggleBtn.addEventListener('click', toggleTheme);
  }

  document.querySelectorAll('.chip-btn[data-query]').forEach((btn) => {
    btn.addEventListener('click', () => {
      setQuery(btn.dataset.query ?? '', { fromChip: true });
      elements.searchInput.focus();
    });
  });

  document.addEventListener('pointermove', (event) => {
    const btn = event.target?.closest?.(
      '.primary-btn, .secondary-btn, .sidebar-reset-btn, .chip-btn, .theme-toggle-btn, .book-circle-btn, .book-namesake-btn',
    );
    if (!btn || typeof btn.getBoundingClientRect !== 'function') return;
    const rect = btn.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const xPct = Math.round(((event.clientX - rect.left) / rect.width) * 100);
    const yPct = Math.round(((event.clientY - rect.top) / rect.height) * 100);
    btn.style.setProperty('--buddy-x', `${xPct}%`);
    btn.style.setProperty('--buddy-y', `${yPct}%`);
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === '/' && document.activeElement !== elements.searchInput) {
      const tag = document.activeElement?.tagName;
      if (tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'SELECT') {
        event.preventDefault();
        elements.searchInput.focus();
      }
    } else if (event.key === 'Escape' && document.activeElement === elements.searchInput && appState.query) {
      setQuery('');
    }
  });
  window.addEventListener('hashchange', applyFromHash);
  window.addEventListener('popstate', applyFromHash);
}

async function loadCompaniesData() {
  if (Array.isArray(window.__COMPANIES_DATA__)) {
    return window.__COMPANIES_DATA__;
  }
  const response = await fetch('./data/companies.csv');
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }
  const csvText = await response.text();
  return parseCsv(csvText);
}

async function init() {
  applyTheme(readSavedTheme(), { persist: false });
  bookCarousel = createBookCarousel({
    stage: elements.bookStage,
    countLabel: elements.bookStageCount,
    viewport: elements.bookViewport,
    track: elements.bookTrack,
    shadows: elements.bookShadows,
    items: elements.bookItems,
    prevBtn: elements.bookPrevBtn,
    nextBtn: elements.bookNextBtn,
    captionTitle: elements.bookCaptionTitle,
    captionMeta: elements.bookCaptionMeta,
    captionDecoded: elements.bookCaptionDecoded,
    captionWhy: elements.bookCaptionWhy,
    detail: elements.bookDetail,
    namesakePanel: elements.namesakePanel,
  });
  wireEvents();

  try {
    const companies = await loadCompaniesData();

    namesakeMap = buildNamesakeMap(companies);
    bookCarousel.setNamesakeLookup((name) => namesakeMap.get(name) ?? []);
    appState.index = buildSearchIndex(companies);
    populateSelectOptions(companies);
    applyFromHash();
  } catch (err) {
    elements.resultsSummary.textContent = 'Unable to load company dataset.';
    elements.emptyState.hidden = false;
    elements.emptyState.textContent =
      'Failed to load the company dataset. Run python build.py for the standalone file or npm start for local serving.';
    console.error(err);
  }
}

init();
