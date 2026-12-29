export const SCORE_THRESHOLD = 0.72;

/** Lowercases text, converts punctuation to spaces, and collapses whitespace. */
export function normaliseText(value) {
  return String(value ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Lowercases and removes all spaces/punctuation for company number comparison. */
export function normaliseCompact(value) {
  return String(value ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

const LEGAL_BOILERPLATE = new Set([
  'private',
  'limited',
  'llp',
  'india',
]);

const TOKEN_ALIASES = {
  pvt: 'private',
  ltd: 'limited',
};

/** Splits normalised text into word tokens, expanding standard corporate abbreviations. */
export function tokenise(value) {
  const norm = normaliseText(value);
  if (!norm) return [];
  return norm.split(' ').map((tok) => TOKEN_ALIASES[tok] ?? tok);
}

/** Extracts display-cased word entries aligned with normalised tokens. */
function extractWordEntries(value) {
  const rawMatches = String(value ?? '').match(/[A-Za-z0-9]+/g) ?? [];
  return rawMatches.map((raw) => {
    const lower = raw.toLowerCase();
    return {
      raw,
      token: TOKEN_ALIASES[lower] ?? lower,
    };
  });
}

/** Simplified phonetic key for Indian-English company word fallback (e.g. kilon <-> Quillon). */
export function phoneticKey(word) {
  let s = String(word ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
  if (!s) return '';
  s = s
    .replace(/qu/g, 'k')
    .replace(/ph/g, 'f')
    .replace(/gh/g, 'g')
    .replace(/kh/g, 'k')
    .replace(/dh/g, 'd')
    .replace(/th/g, 't')
    .replace(/bh/g, 'b')
    .replace(/ck/g, 'k')
    .replace(/c([eiy])/g, 's$1')
    .replace(/c/g, 'k')
    .replace(/q/g, 'k')
    .replace(/w/g, 'v')
    .replace(/z/g, 's')
    .replace(/ee|ea|y/g, 'i')
    .replace(/oo/g, 'u')
    .replace(/aa/g, 'a')
    .replace(/(.)\1+/g, '$1');
  return s;
}

/**
 * Optimal String Alignment (restricted Damerau-Levenshtein) distance.
 * Counts insertions, deletions, substitutions, and adjacent transpositions as 1 edit.
 */
export function editDistance(a, b) {
  const m = a.length;
  const n = b.length;
  if (a === b) return 0;
  if (m === 0) return n;
  if (n === 0) return m;

  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 0; i <= m; i += 1) dp[i][0] = i;
  for (let j = 0; j <= n; j += 1) dp[0][j] = j;

  for (let i = 1; i <= m; i += 1) {
    for (let j = 1; j <= n; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let best = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + cost,
      );
      if (
        i > 1 &&
        j > 1 &&
        a[i - 1] === b[j - 2] &&
        a[i - 2] === b[j - 1]
      ) {
        best = Math.min(best, dp[i - 2][j - 2] + 1);
      }
      dp[i][j] = best;
    }
  }
  return dp[m][n];
}

function maxEditsForToken(length) {
  if (length <= 2) return 0;
  if (length <= 5) return 1;
  return 2;
}

/** Scores a single query token against a single record token in [0, 1]. */
export function scoreTokenMatch(queryToken, targetToken) {
  if (queryToken === targetToken) {
    return { score: 1.0, kind: 'exact', distance: 0 };
  }

  if (queryToken.length >= 3 && targetToken.startsWith(queryToken)) {
    const coverage = queryToken.length / targetToken.length;
    return { score: 0.86 + 0.08 * coverage, kind: 'prefix', distance: 0 };
  }

  const maxEdits = maxEditsForToken(queryToken.length);
  if (maxEdits > 0 && targetToken.length > 2 && Math.abs(queryToken.length - targetToken.length) <= maxEdits) {
    const dist = editDistance(queryToken, targetToken);
    if (dist === 1) {
      const fuzzyScore = Math.max(0.75, 1 - 1 / Math.max(4, queryToken.length));
      return { score: fuzzyScore, kind: 'fuzzy', distance: 1 };
    }
    if (dist === 2 && Math.min(queryToken.length, targetToken.length) >= 6) {
      return { score: 0.72, kind: 'fuzzy', distance: 2 };
    }
  }

  // Phonetic sounds-like fallback (e.g. "kilon" -> "Quillon")
  if (queryToken.length >= 4 && targetToken.length >= 4) {
    const qKey = phoneticKey(queryToken);
    const tKey = phoneticKey(targetToken);
    if (qKey.length >= 3 && qKey === tKey) {
      return {
        score: 0.80,
        kind: 'phonetic',
        distance: editDistance(queryToken, targetToken),
      };
    }
  }

  return { score: 0, kind: 'none', distance: Infinity };
}

/**
 * Scores query word entries against a field's word entries.
 * Preserves per-token match details for UI match explanation.
 */
export function scoreTextField(queryEntries, fieldEntries) {
  if (queryEntries.length === 0 || fieldEntries.length === 0) {
    return null;
  }

  const coreEntries = queryEntries.filter((qe) => !LEGAL_BOILERPLATE.has(qe.token));
  const useCoreGate = coreEntries.length > 0;

  let weightedSum = 0;
  let totalWeight = 0;
  let coreSum = 0;
  let maxDistance = 0;
  let usedFuzzy = false;
  let usedPhonetic = false;
  let usedPrefix = false;
  const tokenMatches = [];

  for (const qe of queryEntries) {
    let best = { score: 0, kind: 'none', distance: Infinity, companyWord: '' };
    for (const fe of fieldEntries) {
      const candidate = scoreTokenMatch(qe.token, fe.token);
      if (candidate.score > best.score) {
        best = { ...candidate, companyWord: fe.raw };
      }
    }

    const isCore = !LEGAL_BOILERPLATE.has(qe.token);
    const weight = useCoreGate && !isCore ? 0.2 : 1.0;
    weightedSum += best.score * weight;
    totalWeight += weight;

    if (isCore) {
      coreSum += best.score;
    }

    if (best.score > 0) {
      tokenMatches.push({
        queryWord: qe.raw,
        companyWord: best.companyWord,
        kind: best.kind,
        edits: best.distance,
        score: best.score,
      });
    }

    if (best.kind === 'fuzzy') {
      usedFuzzy = true;
      maxDistance = Math.max(maxDistance, best.distance);
    } else if (best.kind === 'phonetic') {
      usedPhonetic = true;
      maxDistance = Math.max(maxDistance, best.distance);
    } else if (best.kind === 'prefix') {
      usedPrefix = true;
    }
  }

  if (useCoreGate && coreSum / coreEntries.length < SCORE_THRESHOLD) {
    return null;
  }

  const averageScore = weightedSum / totalWeight;
  if (averageScore < SCORE_THRESHOLD) {
    return null;
  }

  const lengthFitBonus = 0.005 * (Math.min(queryEntries.length, fieldEntries.length) / fieldEntries.length);
  const matchKind = usedFuzzy
    ? 'fuzzy'
    : usedPhonetic
      ? 'phonetic'
      : usedPrefix
        ? 'prefix'
        : 'exact';

  return {
    score: Math.min(1, averageScore),
    rankScore: averageScore + lengthFitBonus,
    matchKind,
    maxDistance,
    tokenMatches,
  };
}

/** Scores compact query against a company number (exact, prefix, substring, or 1-typo fallback). */
export function scoreCompanyNumber(rawQuery, companyNumber) {
  const cq = normaliseCompact(rawQuery);
  const cn = normaliseCompact(companyNumber);
  if (cq.length < 3 || !cn) {
    return null;
  }

  if (cn === cq) {
    return { score: 1.0, rankScore: 120, matchKind: 'exact' };
  }
  if (cn.startsWith(cq)) {
    return {
      score: Math.min(0.99, 0.92 + 0.07 * (cq.length / cn.length)),
      rankScore: 105 + 5 * (cq.length / cn.length),
      matchKind: 'prefix',
    };
  }
  const hasDigits = /\d/.test(cq);
  if (hasDigits && cq.length >= 4 && cn.includes(cq)) {
    return { score: 0.90, rankScore: 92, matchKind: 'substring' };
  }

  if (hasDigits && cq.length >= 6) {
    const candidates = [
      cn,
      cn.slice(0, cq.length),
      cn.slice(0, cq.length + 1),
      cn.slice(0, Math.max(0, cq.length - 1)),
    ];
    for (const slice of candidates) {
      if (slice.length >= 5 && editDistance(cq, slice) === 1) {
        return { score: 0.80, rankScore: 78, matchKind: 'fuzzy' };
      }
    }
  }

  return null;
}

/** Pre-tokenises all companies once on load so live typing stays instantaneous. */
export function buildSearchIndex(companies) {
  return companies.map((company) => ({
    company,
    nameEntries: extractWordEntries(company.name),
    oldNameEntries: extractWordEntries(company.old_name),
  }));
}

const SOURCE_PRIORITY = {
  company_number: 3,
  name: 2,
  old_name: 1,
};

function evaluateRecord(entry, rawQuery, queryEntries) {
  const { company, nameEntries, oldNameEntries } = entry;

  const idMatch = scoreCompanyNumber(rawQuery, company.company_number);
  const nameMatch = scoreTextField(queryEntries, nameEntries);
  const oldNameMatch = scoreTextField(queryEntries, oldNameEntries);

  const candidates = [];
  if (idMatch) {
    candidates.push({
      s: idMatch.score,
      score: idMatch.rankScore,
      matchSource: 'company_number',
      matchKind: idMatch.matchKind,
      tokenMatches: [
        {
          queryWord: rawQuery.trim(),
          companyWord: company.company_number,
          kind: idMatch.matchKind,
          edits: idMatch.matchKind === 'fuzzy' ? 1 : 0,
          score: idMatch.score,
        },
      ],
    });
  }
  if (nameMatch) {
    candidates.push({
      s: nameMatch.score,
      score: nameMatch.rankScore * 100,
      matchSource: 'name',
      matchKind: nameMatch.matchKind,
      tokenMatches: nameMatch.tokenMatches,
    });
  }
  if (oldNameMatch) {
    candidates.push({
      s: Number((oldNameMatch.score * 0.94).toFixed(4)),
      score: oldNameMatch.rankScore * 88,
      matchSource: 'old_name',
      matchKind: oldNameMatch.matchKind,
      tokenMatches: oldNameMatch.tokenMatches,
    });
  }

  if (candidates.length === 0) {
    return null;
  }

  candidates.sort((a, b) => {
    if (Math.abs(b.score - a.score) > 1e-6) return b.score - a.score;
    return SOURCE_PRIORITY[b.matchSource] - SOURCE_PRIORITY[a.matchSource];
  });

  return {
    company,
    ...candidates[0],
  };
}

function compareRankedResults(a, b) {
  if (Math.abs(b.score - a.score) > 1e-6) {
    return b.score - a.score;
  }
  const sourceDiff = SOURCE_PRIORITY[b.matchSource] - SOURCE_PRIORITY[a.matchSource];
  if (sourceDiff !== 0) {
    return sourceDiff;
  }
  const nameCmp = a.company.name.localeCompare(b.company.name);
  if (nameCmp !== 0) {
    return nameCmp;
  }
  const stateCmp = a.company.state.localeCompare(b.company.state);
  if (stateCmp !== 0) {
    return stateCmp;
  }
  return a.company.company_number.localeCompare(b.company.company_number);
}

function attemptPartialMatchRecovery(index, queryEntries) {
  if (queryEntries.length < 2) {
    return null;
  }

  const keptEntries = [];
  const ignoredWords = [];

  for (const qe of queryEntries) {
    let anyHit = false;
    for (const entry of index) {
      if (evaluateRecord(entry, qe.raw, [qe])) {
        anyHit = true;
        break;
      }
    }
    if (anyHit) {
      keptEntries.push(qe);
    } else {
      ignoredWords.push(qe.raw);
    }
  }

  if (ignoredWords.length === 0 || keptEntries.length === 0) {
    return null;
  }

  const recoveredQuery = keptEntries.map((e) => e.raw).join(' ');
  const recoveredMatches = [];
  for (const entry of index) {
    const match = evaluateRecord(entry, recoveredQuery, keptEntries);
    if (match) {
      recoveredMatches.push(match);
    }
  }

  if (recoveredMatches.length === 0) {
    return null;
  }

  recoveredMatches.sort(compareRankedResults);

  const note =
    ignoredWords.length === 1
      ? `${ignoredWords[0]} ignored — no company has that word`
      : `${ignoredWords.join(', ')} ignored — no company has those words`;

  return {
    recoveredMatches,
    ignoredWords,
    recoveryNote: note,
  };
}

function buildEmptyRecovery(index, rawQuery, queryEntries, queryMatches, stateFilter, statusFilter) {
  const hasFilters = Boolean(stateFilter || statusFilter);
  const unfilteredCount = queryMatches.length;

  const availableStates = [...new Set(queryMatches.map((m) => m.company.state))].sort();
  const availableStatuses = [...new Set(queryMatches.map((m) => m.company.status))].sort();

  const tokenSuggestions = [];
  if (rawQuery.trim() && unfilteredCount === 0 && queryEntries.length >= 2) {
    for (const qe of queryEntries) {
      if (qe.token.length < 3) continue;
      let count = 0;
      for (const entry of index) {
        if (evaluateRecord(entry, qe.raw, [qe])) {
          count += 1;
        }
      }
      if (count > 0) {
        tokenSuggestions.push({ token: qe.raw, count });
      }
    }
  }

  const nameSuggestions =
    rawQuery.trim() && unfilteredCount === 0 ? suggestCompanyNames(index, rawQuery, 5) : [];

  return {
    hasFilters,
    unfilteredCount,
    availableStates,
    availableStatuses,
    tokenSuggestions,
    nameSuggestions,
  };
}

function scoreRelaxedToken(qt, tt) {
  if (qt === tt) return 1.0;

  const shortLen = Math.min(qt.length, tt.length);
  const longLen = Math.max(qt.length, tt.length);

  let prefixSim = 0;
  if (shortLen >= 3 && (tt.startsWith(qt) || qt.startsWith(tt))) {
    prefixSim = 0.86 + 0.12 * (shortLen / longLen);
  }

  let phoneticSim = 0;
  if (qt.length >= 3 && tt.length >= 3) {
    const pQ = phoneticKey(qt);
    const pT = phoneticKey(tt);
    if (pQ.length >= 3 && pT.length >= 3) {
      if (pQ === pT) {
        phoneticSim = 0.85;
      } else if (Math.min(pQ.length, pT.length) >= 4 && editDistance(pQ, pT) === 1) {
        phoneticSim = 0.76;
      }
    }
  }

  const dist = editDistance(qt, tt);
  const editSim = Math.max(0, 1 - dist / longLen);

  return Math.max(prefixSim, phoneticSim, editSim);
}

/** Suggests closest canonical company or former names for misspelled/wrong search queries. */
export function suggestCompanyNames(index, rawQuery, maxSuggestions = 5) {
  const trimmed = String(rawQuery ?? '').trim();
  const compact = normaliseCompact(trimmed);
  if (compact.length < 2 || /\d{4,}/.test(compact) || /^[lu]\d{2,}/i.test(trimmed)) {
    return [];
  }

  const queryEntries = extractWordEntries(trimmed);
  if (queryEntries.length === 0) return [];
  const filteredQuery = queryEntries.filter((e) => !LEGAL_BOILERPLATE.has(e.token));
  const coreQuery = filteredQuery.length > 0 ? filteredQuery : queryEntries;
  const compactQuery = coreQuery.map((e) => e.token).join('');

  const seenCandidates = new Set();
  const scored = [];

  for (const entry of index) {
    const sources = [
      { name: entry.company.name, entries: entry.nameEntries, source: 'name' },
      entry.company.old_name
        ? { name: entry.company.old_name, entries: entry.oldNameEntries, source: 'old_name' }
        : null,
    ].filter(Boolean);

    for (const candidate of sources) {
      if (seenCandidates.has(candidate.name)) continue;
      seenCandidates.add(candidate.name);

      const coreField = candidate.entries.filter((e) => !LEGAL_BOILERPLATE.has(e.token));
      const targetEntries = coreField.length > 0 ? coreField : candidate.entries;
      if (targetEntries.length === 0) continue;

      let sumSim = 0;
      let bestToken = 0;
      for (const qe of coreQuery) {
        let maxSim = 0;
        for (const te of targetEntries) {
          const sim = scoreRelaxedToken(qe.token, te.token);
          if (sim > maxSim) maxSim = sim;
        }
        sumSim += maxSim;
        if (maxSim > bestToken) bestToken = maxSim;
      }

      let avgSim = sumSim / coreQuery.length;

      // Also handle missing-space compound queries (e.g. "chandikatextiles")
      if (coreQuery.length === 1 && compactQuery.length >= 6 && targetEntries.length >= 2) {
        const joinedField = targetEntries.map((e) => e.token).join('');
        const compDist = editDistance(compactQuery, joinedField);
        const compSim = Math.max(0, 1 - compDist / Math.max(compactQuery.length, joinedField.length));
        if (compSim > avgSim) {
          avgSim = compSim;
          bestToken = Math.max(bestToken, compSim);
        }
      }

      if (bestToken >= 0.56 && avgSim >= 0.52) {
        const exactBonus = avgSim >= 0.999 ? 0.05 : 0;
        const sourceBonus = candidate.source === 'name' ? 0.02 : 0;
        const lengthPenalty = targetEntries.length * 0.002;
        scored.push({
          suggestedName: candidate.name,
          source: candidate.source,
          score: avgSim + exactBonus + sourceBonus - lengthPenalty,
        });
      }
    }
  }

  scored.sort((a, b) => {
    if (Math.abs(b.score - a.score) > 1e-6) return b.score - a.score;
    return a.suggestedName.localeCompare(b.suggestedName);
  });

  return scored.slice(0, maxSuggestions);
}

/**
 * Runs the full search pipeline:
 * raw query -> normalise -> tokenise -> fuzzy/phonetic/ID match -> score & threshold -> partial-match recovery -> rank -> state/status filter.
 */
export function searchCompanies(index, { query = '', state = '', status = '' } = {}) {
  const trimmedQuery = query.trim();
  const queryEntries = extractWordEntries(trimmedQuery);

  let queryMatches;
  let recoveryNote = '';
  let ignoredWords = [];

  if (!trimmedQuery || (queryEntries.length === 0 && normaliseCompact(trimmedQuery).length < 3)) {
    queryMatches = index.map((entry) => ({
      company: entry.company,
      s: 1.0,
      score: 100,
      matchSource: 'browse',
      matchKind: 'all',
      tokenMatches: [],
    }));
    queryMatches.sort((a, b) => {
      const nameCmp = a.company.name.localeCompare(b.company.name);
      if (nameCmp !== 0) return nameCmp;
      return a.company.company_number.localeCompare(b.company.company_number);
    });
  } else {
    queryMatches = [];
    for (const entry of index) {
      const match = evaluateRecord(entry, trimmedQuery, queryEntries);
      if (match) {
        queryMatches.push(match);
      }
    }
    queryMatches.sort(compareRankedResults);

    if (queryMatches.length === 0) {
      const recovery = attemptPartialMatchRecovery(index, queryEntries);
      if (recovery) {
        queryMatches = recovery.recoveredMatches;
        recoveryNote = recovery.recoveryNote;
        ignoredWords = recovery.ignoredWords;
      }
    }
  }

  const filteredMatches = queryMatches.filter(({ company }) => {
    if (state && company.state !== state) return false;
    if (status && company.status !== status) return false;
    return true;
  });

  const emptyState =
    filteredMatches.length === 0
      ? buildEmptyRecovery(index, trimmedQuery, queryEntries, queryMatches, state, status)
      : null;

  return {
    results: filteredMatches,
    totalCompanies: index.length,
    unfilteredMatchCount: queryMatches.length,
    recoveryNote,
    ignoredWords,
    emptyState,
  };
}
