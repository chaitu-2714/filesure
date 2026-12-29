import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

import { computeDashboardMetrics, sortSearchResults } from '../src/analytics.js';
import { formatWhyMatched } from '../src/book-carousel.js';
import { checkCompanyNumberFormat, decodeCin } from '../src/cin.js';
import { parseCsv } from '../src/csv.js';
import { formatDate, formatInr, formatInrCompact } from '../src/format.js';
import {
  buildSearchIndex,
  editDistance,
  normaliseText,
  searchCompanies,
  suggestCompanyNames,
  tokenise,
} from '../src/search.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const csvText = readFileSync(join(ROOT, 'data', 'companies.csv'), 'utf8');
const companies = parseCsv(csvText);
const searchIndex = buildSearchIndex(companies);

test('dataset matches all specified structural counts', () => {
  assert.equal(companies.length, 600);

  const expectedKeys = [
    'company_number',
    'name',
    'old_name',
    'state',
    'incorporated',
    'status',
    'paid_up_capital_inr',
  ];
  assert.deepEqual(Object.keys(companies[0]), expectedKeys);

  const numbers = new Set(companies.map((c) => c.company_number));
  assert.equal(numbers.size, 600);

  const nameCounts = new Map();
  for (const c of companies) {
    nameCounts.set(c.name, (nameCounts.get(c.name) ?? 0) + 1);
  }
  assert.equal(nameCounts.size, 424);

  const repeats = [...nameCounts.values()].filter((n) => n > 1);
  assert.equal(repeats.length, 132);
  assert.ok(repeats.every((n) => n >= 2 && n <= 5));

  const oldNames = companies.filter((c) => c.old_name.length > 0);
  assert.equal(oldNames.length, 90);

  const states = new Set(companies.map((c) => c.state));
  assert.equal(states.size, 10);

  const statuses = new Set(companies.map((c) => c.status));
  assert.equal(statuses.size, 4);
});

test('parseCsv handles quotes, escaped quotes, and CRLF', () => {
  const sample =
    'company_number,name,old_name,state,incorporated,status,paid_up_capital_inr\r\n' +
    'U123,"Apex ""Gold"", Pvt Ltd",,Maharashtra,2020-01-15,Active,5000000\r\n';
  const parsed = parseCsv(sample);
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].name, 'Apex "Gold", Pvt Ltd');
  assert.equal(parsed[0].paid_up_capital_inr, 5000000);
});

test('formatters display Indian currency, compact units, and readable dates', () => {
  assert.equal(formatInr(14200000), '₹1,42,00,000');
  assert.equal(formatInr(4200000), '₹42,00,000');
  assert.equal(formatInrCompact(14200000), '₹1.42 Cr');
  assert.equal(formatInrCompact(4200000), '₹42.00 L');
  assert.equal(formatInrCompact(75000), '₹75,000');
  assert.equal(formatDate('2023-07-22'), '22 Jul 2023');
});

test('normalisation, tokenisation, and optimal string alignment distance', () => {
  assert.equal(normaliseText('Chandka, Ltd.'), 'chandka ltd');
  assert.deepEqual(tokenise('Chandka, Ltd.'), ['chandka', 'limited']);
  assert.equal(editDistance('chandka', 'chandika'), 1);
  assert.equal(editDistance('chandak', 'chandka'), 1);
});

test('worked example "chandka textiles" finds fuzzy matches and ranks accurately', () => {
  const res = searchCompanies(searchIndex, { query: 'chandka textiles' });
  assert.equal(res.results.length, 5);
  assert.ok(res.results.every((r) => r.company.name.startsWith('Chandika Textiles')));
  assert.equal(res.results[0].company.name, 'Chandika Textiles Private Limited');
  assert.equal(res.results[0].matchKind, 'fuzzy');
});

test('current name ranks above old_name ties and supports Pvt/Private equivalence', () => {
  const res = searchCompanies(searchIndex, { query: 'Harbourly Electricals Private Limited' });
  const topNames = res.results.slice(0, 5).map((r) => ({
    name: r.company.name,
    source: r.matchSource,
  }));
  assert.equal(topNames[0].name, 'Harbourly Electricals Private Limited');
  assert.equal(topNames[0].source, 'name');

  const oldHit = res.results.find((r) => r.company.name === 'Manthan Logistics Private Limited');
  assert.ok(oldHit);
  assert.equal(oldHit.matchSource, 'old_name');

  const everline = searchCompanies(searchIndex, { query: 'everline foods private limited' });
  assert.equal(everline.results.length, 1);
  assert.equal(everline.results[0].company.name, 'Quillon Agro India Private Limited');
  assert.equal(everline.results[0].company.old_name, 'Everline Foods Pvt Ltd');
});

test('company number lookup handles exact, spaces, prefix, and 1-typo recovery', () => {
  const exact = searchCompanies(searchIndex, { query: 'U63241UP2023PTC100000' });
  assert.equal(exact.results.length, 1);
  assert.equal(exact.results[0].matchSource, 'company_number');
  assert.equal(exact.results[0].matchKind, 'exact');

  const spacedPrefix = searchCompanies(searchIndex, { query: 'u63241 up 2023' });
  assert.equal(spacedPrefix.results.length, 1);
  assert.equal(spacedPrefix.results[0].company.company_number, 'U63241UP2023PTC100000');

  const oneTypo = searchCompanies(searchIndex, { query: 'u6324up2023' });
  assert.equal(oneTypo.results.length, 1);
  assert.equal(oneTypo.results[0].company.company_number, 'U63241UP2023PTC100000');
  assert.equal(oneTypo.results[0].matchKind, 'fuzzy');
});

test('state and status filters apply AND logic and work without query text', () => {
  const filtered = searchCompanies(searchIndex, {
    query: 'chandka textiles',
    state: 'Uttar Pradesh',
    status: 'Strike Off',
  });
  assert.equal(filtered.results.length, 1);
  assert.equal(filtered.results[0].company.company_number, 'U63241UP2023PTC100000');

  const browseOnly = searchCompanies(searchIndex, {
    state: 'Kerala',
    status: 'Active',
  });
  assert.ok(browseOnly.results.length > 0);
  assert.ok(
    browseOnly.results.every(
      (r) => r.company.state === 'Kerala' && r.company.status === 'Active',
    ),
  );
});

test('empty state reports filter conflicts and single-token recovery hints', () => {
  const filterBlocked = searchCompanies(searchIndex, {
    query: 'chandka textiles',
    state: 'Gujarat',
  });
  assert.equal(filterBlocked.results.length, 0);
  assert.ok(filterBlocked.emptyState);
  assert.equal(filterBlocked.emptyState.hasFilters, true);
  assert.equal(filterBlocked.emptyState.unfilteredCount, 5);
  assert.ok(filterBlocked.emptyState.availableStates.includes('Maharashtra'));

  const partialQuery = searchCompanies(searchIndex, {
    query: 'chandka xyz',
  });
  assert.ok(partialQuery.results.length > 0);
  assert.equal(partialQuery.recoveryNote, 'xyz ignored — no company has that word');

  const allBad = searchCompanies(searchIndex, {
    query: 'qqqwww zzzxxx',
  });
  assert.equal(allBad.results.length, 0);
  assert.ok(allBad.emptyState);
  assert.equal(allBad.emptyState.unfilteredCount, 0);
  assert.equal(allBad.emptyState.nameSuggestions.length, 0);

  // Relaxed company name suggestions for heavily misspelled / truncated names
  const zeferus = suggestCompanyNames(searchIndex, 'zeferus');
  assert.ok(zeferus.some((s) => s.suggestedName.startsWith('Zephyrus')));

  const parvti = searchCompanies(searchIndex, { query: 'parvti' });
  assert.equal(parvti.results.length, 0);
  assert.ok(parvti.emptyState.nameSuggestions.some((s) => s.suggestedName.startsWith('Parvatiya')));

  const compound = suggestCompanyNames(searchIndex, 'chandikatextiles');
  assert.ok(compound.some((s) => s.suggestedName === 'Chandika Textiles Private Limited'));

  const partialWithOneGood = searchCompanies(searchIndex, {
    query: 'chandka mumbai',
  });
  assert.ok(partialWithOneGood.results.length > 0);
});

test('v5 helpers: CIN decoder, number validator, phonetic kilon, and why-matched', () => {
  const decoded = decodeCin('U63241UP2023PTC100000');
  assert.equal(decoded.stateCode, 'UP');
  assert.equal(decoded.stateName, 'Uttar Pradesh');
  assert.equal(decoded.year, '2023');
  assert.equal(decoded.entityCode, 'PTC');
  assert.equal(decoded.summaryLine, 'UP · 2023 · PTC');

  const twentyChar = checkCompanyNumberFormat('U63241UP2023PTC10000');
  assert.equal(twentyChar.message, 'A company number is 21 characters — this one is 20.');

  const badChar21 = checkCompanyNumberFormat('U63241-UP2023PTC10000');
  assert.ok(badChar21.message.includes('Only A-Z and 0-9'));
  assert.ok(badChar21.message.includes('-'));

  const badChar22 = checkCompanyNumberFormat('U63241-UP2023PTC100000');
  assert.ok(badChar22.message.includes('21 characters'));
  assert.ok(badChar22.message.includes('22'));
  assert.ok(badChar22.message.includes('-'));

  assert.equal(checkCompanyNumberFormat('chandka textiles'), null);
  assert.equal(checkCompanyNumberFormat('U63241UP2023PTC100000'), null);

  const kilon = searchCompanies(searchIndex, { query: 'kilon' });
  assert.ok(kilon.results.length > 0);
  assert.equal(kilon.results[0].s, 0.8);
  assert.ok(formatWhyMatched(kilon.results[0]).includes('80%'));
  assert.ok(formatWhyMatched(kilon.results[0]).includes('kilon → Quillon'));

  const chandka = searchCompanies(searchIndex, { query: 'chandka textiles' });
  assert.equal(Number(chandka.results[0].s.toFixed(2)), 0.93);
  assert.equal(formatWhyMatched(chandka.results[0]), 'chandka → Chandika · 1 edit · 86%');
});

test('dashboard analytics compute metrics and sort modes accurately', () => {
  const fullRes = searchCompanies(searchIndex, {});
  const fullMetrics = computeDashboardMetrics(fullRes.results, fullRes.totalCompanies);
  assert.equal(fullMetrics.matchCount, 600);
  assert.equal(fullMetrics.uniqueNamesInResults, 424);
  assert.equal(fullMetrics.duplicateNameCount, 132);
  assert.equal(fullMetrics.oldNameCount, 90);
  assert.equal(fullMetrics.stateBreakdown.length, 10);
  assert.equal(fullMetrics.statusBreakdown.length, 4);

  const chandkaRes = searchCompanies(searchIndex, { query: 'chandka textiles' });
  const chandkaMetrics = computeDashboardMetrics(chandkaRes.results, chandkaRes.totalCompanies);
  assert.equal(chandkaMetrics.matchCount, 5);
  assert.equal(chandkaMetrics.activeCount, 3);
  assert.equal(chandkaMetrics.activeRate, 60);
  assert.equal(chandkaMetrics.duplicateNameCount, 2);

  const byCapital = sortSearchResults(chandkaRes.results, 'capital-desc');
  assert.ok(
    byCapital[0].company.paid_up_capital_inr >= byCapital[1].company.paid_up_capital_inr,
  );
  const byDate = sortSearchResults(chandkaRes.results, 'date-desc');
  assert.ok(byDate[0].company.incorporated >= byDate[1].company.incorporated);
});

test('standalone company-search.html supports Light/Dark toggle, v5 stamp, URL hash, and all 7 v5 features', async () => {
  const builtHtml = readFileSync(join(ROOT, 'company-search.html'), 'utf8');
  const css = readFileSync(join(ROOT, 'src', 'style.css'), 'utf8');

  assert.ok(!builtHtml.includes('./src/style.css'));
  assert.ok(!builtHtml.includes('./src/app.js'));
  assert.ok(builtHtml.includes('>v5<'));
  assert.ok(!builtHtml.includes('macos-titlebar'));
  assert.ok(builtHtml.includes('id="themeToggleBtn"'));
  assert.ok(css.includes('html[data-theme="light"]'));
  assert.ok(css.includes('html[data-theme="dark"]'));
  assert.ok(css.includes('--buddy-bg:'));
  assert.ok(css.includes('buddyHoverBob'));
  assert.ok(builtHtml.includes('--buddy-x'));
  assert.ok(!css.includes('#0d1117'));
  assert.ok(!builtHtml.includes('class="runbay-banner"'));

  const scriptMatches = [...builtHtml.matchAll(/<script>([\s\S]*?)<\/script>/g)];
  assert.equal(scriptMatches.length, 3);
  const preInitCode = scriptMatches[0][1];
  const dataCode = scriptMatches[1][1];
  const bundleCode = scriptMatches[2][1];

  // Minimal DOM + localStorage + URL hash harness
  function findNodesByClass(rootNode, className, acc = []) {
    if (rootNode?.classList?.contains(className)) acc.push(rootNode);
    for (const child of rootNode?.children ?? []) {
      findNodesByClass(child, className, acc);
    }
    return acc;
  }

  function createHarness(initialStorage = {}, initialHash = '') {
    const store = new Map(Object.entries(initialStorage));
    const localStorage = {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
    };
    const windowListeners = new Map();
    const locationObj = {
      pathname: '/company-search.html',
      search: '',
      hash: initialHash,
      get href() {
        return `https://example.test${this.pathname}${this.search}${this.hash}`;
      },
    };
    const historyStack = [initialHash];
    const historyObj = {
      replaceState: (_s, _t, url) => {
        const idx = String(url).indexOf('#');
        locationObj.hash = idx >= 0 ? String(url).slice(idx) : '';
        historyStack[historyStack.length - 1] = locationObj.hash;
      },
      pushState: (_s, _t, url) => {
        const idx = String(url).indexOf('#');
        locationObj.hash = idx >= 0 ? String(url).slice(idx) : '';
        historyStack.push(locationObj.hash);
      },
    };

    function makeNode(tag, attrs = {}) {
      const listeners = new Map();
      const classSet = new Set((attrs.className ?? '').split(/\s+/).filter(Boolean));
      const node = {
        tagName: tag.toUpperCase(),
        id: attrs.id ?? '',
        dataset: { ...(attrs.dataset ?? {}) },
        attributes: new Map(),
        style: {
          setProperty(k, v) {
            this[k] = v;
          },
        },
        value: '',
        hidden: false,
        textContent: '',
        title: '',
        children: [],
        options: [],
        classList: {
          add: (...cls) => cls.forEach((c) => classSet.add(c)),
          remove: (...cls) => cls.forEach((c) => classSet.delete(c)),
          toggle: (c, force) => {
            const on = force === undefined ? !classSet.has(c) : Boolean(force);
            if (on) classSet.add(c);
            else classSet.delete(c);
          },
          contains: (c) => classSet.has(c),
        },
        set className(val) {
          classSet.clear();
          String(val)
            .split(/\s+/)
            .filter(Boolean)
            .forEach((c) => classSet.add(c));
        },
        get className() {
          return [...classSet].join(' ');
        },
        setAttribute: (k, v) => node.attributes.set(k, String(v)),
        getAttribute: (k) => node.attributes.get(k) ?? null,
        addEventListener: (ev, fn) => {
          if (!listeners.has(ev)) listeners.set(ev, []);
          listeners.get(ev).push(fn);
        },
        dispatchEvent: (ev) => {
          for (const fn of listeners.get(ev.type) ?? []) {
            fn({
              target: node,
              stopPropagation: () => {},
              preventDefault: () => {},
              ...ev,
            });
          }
        },
        append: (...items) => {
          for (const item of items) {
            if (typeof item === 'string') {
              node.children.push({ textContent: item });
            } else if (item && item.tagName === 'FRAGMENT') {
              node.children.push(...item.children);
            } else {
              if (node.tagName === 'SELECT' && item.tagName === 'OPTION') {
                node.options.push(item);
              }
              node.children.push(item);
            }
          }
        },
        replaceChildren: (...items) => {
          node.children = [];
          if (node.tagName === 'SELECT') node.options = [];
          node.append(...items);
        },
        focus: () => {},
      };
      return node;
    }

    const byId = new Map();
    const allIds = [
      'themeToggleBtn',
      'stateFilter',
      'statusFilter',
      'clearFiltersBtn',
      'searchInput',
      'searchSuggestions',
      'numberWarning',
      'clearQueryBtn',
      'kpiMatchValue',
      'kpiMatchSub',
      'kpiCapitalValue',
      'kpiCapitalSub',
      'kpiActiveValue',
      'kpiActiveSub',
      'kpiActiveBar',
      'kpiHistoryValue',
      'kpiHistorySub',
      'chartsSection',
      'statusChart',
      'stateChart',
      'resultsSummary',
      'activePills',
      'sortSelect',
      'viewBookBtn',
      'viewCardsBtn',
      'viewTableBtn',
      'bookStage',
      'bookStageCount',
      'recoveryBanner',
      'bookViewport',
      'bookBoard',
      'bookTrack',
      'bookShadows',
      'bookItems',
      'bookPrevBtn',
      'bookNextBtn',
      'bookCaptionTitle',
      'bookCaptionMeta',
      'bookCaptionDecoded',
      'bookCaptionWhy',
      'bookDetail',
      'namesakePanel',
      'listRecoveryBanner',
      'resultsList',
      'loadMoreWrap',
      'showAllBtn',
      'emptyState',
    ];
    for (const id of allIds) {
      const tag = id.includes('Filter') || id === 'sortSelect' ? 'select' : id.includes('Input') ? 'input' : 'div';
      byId.set(id, makeNode(tag, { id }));
    }

    const themeOptions = ['light', 'dark'].map((mode) =>
      makeNode('span', {
        className: mode === 'light' ? 'theme-option is-selected' : 'theme-option',
        dataset: { themeLabel: mode },
      }),
    );
    const toggleBtn = byId.get('themeToggleBtn');
    toggleBtn.querySelectorAll = (selector) =>
      selector === '.theme-option[data-theme-label]' ? themeOptions : [];

    const documentElement = makeNode('html', { dataset: { theme: 'light' } });
    const document = {
      documentElement,
      activeElement: null,
      getElementById: (id) => byId.get(id) ?? null,
      querySelectorAll: () => [],
      createElement: (tag) => makeNode(tag),
      createElementNS: (_ns, tag) => makeNode(tag),
      createTextNode: (text) => ({ textContent: text }),
      createDocumentFragment: () => makeNode('fragment'),
      addEventListener: () => {},
    };

    function Option(text, value) {
      const opt = makeNode('option');
      opt.textContent = text;
      opt.value = value;
      return opt;
    }

    const context = {
      window: {},
      document,
      localStorage,
      location: locationObj,
      history: historyObj,
      URLSearchParams,
      Option,
      console,
      Intl,
      Set,
      Map,
      Array,
      Math,
      Number,
      String,
      Boolean,
      RegExp,
      Error,
      setTimeout,
      clearTimeout,
    };
    context.window = context;
    context.addEventListener = (ev, fn) => {
      if (!windowListeners.has(ev)) windowListeners.set(ev, []);
      windowListeners.get(ev).push(fn);
    };
    context.dispatchWindowEvent = (ev) => {
      for (const fn of windowListeners.get(ev) ?? []) {
        fn({ type: ev });
      }
    };

    vm.runInNewContext(preInitCode, context);
    vm.runInNewContext(dataCode, context);
    vm.runInNewContext(bundleCode, context);

    return { context, byId, themeOptions, store, locationObj, historyStack };
  }

  async function createHarnessAsync(initialStorage = {}, initialHash = '') {
    const result = createHarness(initialStorage, initialHash);
    await new Promise((resolve) => setImmediate(resolve));
    return result;
  }

  const firstLoad = await createHarnessAsync();
  assert.equal(firstLoad.context.document.documentElement.dataset.theme, 'light');
  assert.equal(firstLoad.byId.get('kpiMatchValue').textContent, '600');

  // 1 & 2 & 3 & 6: "chandka textiles" -> why-matched line, CIN decoded, score ring, namesake panel
  const input = firstLoad.byId.get('searchInput');
  input.value = 'chandka textiles';
  input.dispatchEvent({ type: 'input' });
  assert.equal(firstLoad.byId.get('kpiMatchValue').textContent, '5');
  assert.equal(firstLoad.byId.get('bookCaptionWhy').textContent, 'chandka → Chandika · 1 edit · 86%');
  assert.equal(firstLoad.byId.get('bookCaptionWhy').hidden, false);
  assert.ok(firstLoad.byId.get('bookCaptionDecoded').textContent.includes('·'));

  const scoreTexts = findNodesByClass(firstLoad.byId.get('bookItems').children[0], 'score-ring-text');
  assert.equal(scoreTexts[0].textContent, '0.93');

  const namesakeBtns = findNodesByClass(firstLoad.byId.get('bookItems').children[0], 'book-namesake-btn');
  assert.equal(namesakeBtns[0].textContent, '3 companies share this name');
  namesakeBtns[0].dispatchEvent({ type: 'click' });
  assert.equal(firstLoad.byId.get('namesakePanel').hidden, false);
  assert.equal(findNodesByClass(firstLoad.byId.get('namesakePanel'), 'namesake-col').length, 3);
  firstLoad.byId.get('bookStage').dispatchEvent({ type: 'keydown', key: 'Escape', preventDefault: () => {} });
  assert.equal(firstLoad.byId.get('namesakePanel').hidden, true);

  // 6: "kilon" shows 0.80 & 80%
  input.value = 'kilon';
  input.dispatchEvent({ type: 'input' });
  assert.equal(findNodesByClass(firstLoad.byId.get('bookItems').children[0], 'score-ring-text')[0].textContent, '0.80');
  assert.ok(firstLoad.byId.get('bookCaptionWhy').textContent.includes('80%'));

  // 7: 20-char company number shows length warning
  input.value = 'U63241UP2023PTC10000';
  input.dispatchEvent({ type: 'input' });
  assert.equal(firstLoad.byId.get('numberWarning').hidden, false);
  assert.equal(
    firstLoad.byId.get('numberWarning').textContent,
    'A company number is 21 characters — this one is 20.',
  );

  // 4: "chandika xyzabc" recovers and shows note above sleeves
  input.value = 'chandika xyzabc';
  input.dispatchEvent({ type: 'input' });
  assert.equal(firstLoad.byId.get('numberWarning').hidden, true);
  assert.equal(firstLoad.byId.get('recoveryBanner').hidden, false);
  assert.equal(firstLoad.byId.get('recoveryBanner').textContent, 'xyzabc ignored — no company has that word');
  assert.ok(Number(firstLoad.byId.get('kpiMatchValue').textContent) > 0);

  // Search-bar Did-You-Mean suggestions on misspelled queries ("parvti" -> 0 hits -> suggests Parvatiya...)
  input.value = 'parvti';
  input.dispatchEvent({ type: 'input' });
  assert.equal(firstLoad.byId.get('kpiMatchValue').textContent, '0');
  assert.equal(firstLoad.byId.get('searchSuggestions').hidden, false);
  const suggestionBtns = findNodesByClass(firstLoad.byId.get('searchSuggestions'), 'suggestion-pill-btn');
  assert.ok(suggestionBtns.some((b) => b.textContent.includes('Parvatiya')));
  suggestionBtns[0].dispatchEvent({ type: 'click' });
  assert.ok(firstLoad.byId.get('searchInput').value.includes('Parvatiya'));
  assert.ok(Number(firstLoad.byId.get('kpiMatchValue').textContent) >= 1);
  assert.equal(firstLoad.byId.get('searchSuggestions').hidden, true);

  // 5: Shareable URL hash reloads same search & filters, and Back button restores previous hash
  input.value = 'chandka';
  input.dispatchEvent({ type: 'input' });
  const stateSel = firstLoad.byId.get('stateFilter');
  stateSel.value = 'Karnataka';
  stateSel.dispatchEvent({ type: 'change' });
  const statusSel = firstLoad.byId.get('statusFilter');
  statusSel.value = 'Active';
  statusSel.dispatchEvent({ type: 'change' });
  assert.equal(firstLoad.locationObj.hash, '#q=chandka&state=Karnataka&status=Active');

  const reloadedFromHash = await createHarnessAsync({}, firstLoad.locationObj.hash);
  assert.equal(reloadedFromHash.byId.get('searchInput').value, 'chandka');
  assert.equal(reloadedFromHash.byId.get('stateFilter').value, 'Karnataka');
  assert.equal(reloadedFromHash.byId.get('statusFilter').value, 'Active');
  assert.equal(reloadedFromHash.byId.get('bookStage').hidden, false);
  const filteredCount = Number(reloadedFromHash.byId.get('kpiMatchValue').textContent);
  assert.equal(filteredCount, 2);

  // Simulate Back button changing hash back to #q=chandka
  reloadedFromHash.locationObj.hash = '#q=chandka';
  reloadedFromHash.context.dispatchWindowEvent('popstate');
  assert.equal(reloadedFromHash.byId.get('stateFilter').value, '');
  assert.ok(Number(reloadedFromHash.byId.get('kpiMatchValue').textContent) > filteredCount);

  // Toggle dark theme and verify persistence across reload
  firstLoad.byId.get('themeToggleBtn').dispatchEvent({ type: 'click' });
  const reloadedDark = await createHarnessAsync(Object.fromEntries(firstLoad.store));
  assert.equal(reloadedDark.context.document.documentElement.dataset.theme, 'dark');
  assert.equal(reloadedDark.byId.get('themeToggleBtn').getAttribute('aria-pressed'), 'true');
});
