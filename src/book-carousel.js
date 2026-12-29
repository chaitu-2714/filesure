import { decodeCin } from './cin.js';
import { formatDate, formatInr, formatInrCompact } from './format.js';

const BOOK_PITCH = 162;
const BOARD_CENTER_OFFSET = 436; // 1120px board midpoint (560) minus half book width (124)
const MAX_BOOK_ITEMS = 32;
const SCORE_RING_CIRCUMFERENCE = 2 * Math.PI * 14; // r=14 => ~87.96

const COVER_PALETTES = [
  { bg: 'linear-gradient(155deg, #5a3822 0%, #341e11 100%)', accent: '#6B4423' },
  { bg: 'linear-gradient(155deg, #274437 0%, #162820 100%)', accent: '#2f6b4f' },
  { bg: 'linear-gradient(155deg, #253b54 0%, #152334 100%)', accent: '#2b5b8c' },
  { bg: 'linear-gradient(155deg, #622934 0%, #38141c 100%)', accent: '#963448' },
  { bg: 'linear-gradient(155deg, #5f4720 0%, #382810 100%)', accent: '#946c25' },
  { bg: 'linear-gradient(155deg, #2b4246 0%, #18272a 100%)', accent: '#366f77' },
];

function hashString(str) {
  let hash = 0;
  for (let i = 0; i < str.length; i += 1) {
    hash = (hash * 31 + str.charCodeAt(i)) | 0;
  }
  return Math.abs(hash);
}

function pickCoverPalette(company) {
  const key = `${company.company_number}-${company.status}`;
  return COVER_PALETTES[hashString(key) % COVER_PALETTES.length];
}

function describeMatchBadge(match) {
  if (match.matchSource === 'company_number') {
    return match.matchKind === 'fuzzy' ? 'Company ID (typo tolerated)' : 'Matched company number';
  }
  if (match.matchSource === 'old_name') {
    return match.matchKind === 'fuzzy' ? 'Matched old name (fuzzy)' : 'Matched old name';
  }
  if (match.matchSource === 'name' && match.matchKind === 'fuzzy') {
    return 'Close spelling match';
  }
  if (match.matchKind === 'phonetic') {
    return 'Sounds-like match';
  }
  return '';
}

/** Builds the "why this matched" line (only shown when non-exact). */
export function formatWhyMatched(match) {
  if (!match || match.matchSource === 'browse' || match.matchKind === 'exact') {
    return '';
  }

  const tokens = match.tokenMatches ?? [];
  const nonExact = tokens.filter((t) => t.kind !== 'exact');
  if (nonExact.length === 0) {
    return '';
  }

  const target = nonExact[0];
  const pct = Math.round(target.score * 100);
  const oldSuffix = match.matchSource === 'old_name' ? ' (old name)' : '';

  if (target.kind === 'phonetic') {
    return `${target.queryWord} → ${target.companyWord}${oldSuffix} · sounds like (${target.edits} edits) · ${pct}%`;
  }
  if (target.kind === 'prefix') {
    return `${target.queryWord} → ${target.companyWord}${oldSuffix} · prefix · ${pct}%`;
  }
  const editUnit = target.edits === 1 ? 'edit' : 'edits';
  return `${target.queryWord} → ${target.companyWord}${oldSuffix} · ${target.edits} ${editUnit} · ${pct}%`;
}

function buildScoreRing(scoreValue) {
  const clamped = Math.max(0, Math.min(1, Number(scoreValue) || 0));
  const ring = document.createElement('div');
  ring.className = 'score-ring';
  ring.setAttribute('aria-label', `Match score ${clamped.toFixed(2)} (${Math.round(clamped * 100)}%)`);
  ring.title = `Score ${clamped.toFixed(2)} (${Math.round(clamped * 100)}%)`;

  const svgNs = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(svgNs, 'svg');
  svg.setAttribute('viewBox', '0 0 36 36');
  svg.setAttribute('aria-hidden', 'true');

  const track = document.createElementNS(svgNs, 'circle');
  track.setAttribute('class', 'score-ring-track');
  track.setAttribute('cx', '18');
  track.setAttribute('cy', '18');
  track.setAttribute('r', '14');

  const arc = document.createElementNS(svgNs, 'circle');
  arc.setAttribute('class', 'score-ring-arc');
  arc.setAttribute('cx', '18');
  arc.setAttribute('cy', '18');
  arc.setAttribute('r', '14');
  arc.setAttribute('stroke-dasharray', SCORE_RING_CIRCUMFERENCE.toFixed(2));
  arc.setAttribute(
    'stroke-dashoffset',
    (SCORE_RING_CIRCUMFERENCE * (1 - clamped)).toFixed(2),
  );

  svg.append(track, arc);

  const text = document.createElement('span');
  text.className = 'score-ring-text';
  text.textContent = clamped.toFixed(2);

  ring.append(svg, text);
  return ring;
}

function buildBookVolumeNode(match, index, total, namesakes, { onOpen, onOpenNamesakes }) {
  const { company } = match;
  const palette = pickCoverPalette(company);
  const volumeNumber = String(index + 1).padStart(2, '0');

  const item = document.createElement('div');
  item.className = 'book-item';
  item.setAttribute('role', 'listitem');
  item.tabIndex = 0;
  item.style.left = `${index * BOOK_PITCH}px`;
  item.style.top = '0px';
  item.style.zIndex = String((total - index) * 2);
  item.style.setProperty('--book-cover-bg', palette.bg);
  item.style.setProperty('--book-accent', palette.accent);
  item.setAttribute(
    'aria-label',
    `Volume ${volumeNumber}: ${company.name}, ${company.state}, ${company.status}`,
  );

  const camera = document.createElement('div');
  camera.className = 'book-camera';

  const volume = document.createElement('figure');
  volume.className = 'book-volume';

  const back = document.createElement('div');
  back.className = 'book-back';
  back.setAttribute('aria-hidden', 'true');

  const left = document.createElement('div');
  left.className = 'book-left';
  left.setAttribute('aria-hidden', 'true');

  const bottom = document.createElement('div');
  bottom.className = 'book-bottom';
  bottom.setAttribute('aria-hidden', 'true');

  const top = document.createElement('div');
  top.className = 'book-top';
  top.setAttribute('aria-hidden', 'true');

  const spine = document.createElement('div');
  spine.className = 'book-spine';
  spine.setAttribute('aria-hidden', 'true');

  const spineTitle = document.createElement('span');
  spineTitle.className = 'book-spine-title';
  spineTitle.textContent = company.name;

  const spineLabel = document.createElement('span');
  spineLabel.className = 'book-spine-label';
  spineLabel.textContent = volumeNumber;

  spine.append(spineTitle, spineLabel);

  const front = document.createElement('div');
  front.className = 'book-front';

  const coverTop = document.createElement('div');
  coverTop.className = 'book-cover-top';

  const volTag = document.createElement('span');
  volTag.className = 'book-vol-tag';
  volTag.textContent = `VOL. ${volumeNumber}`;

  const topRight = document.createElement('div');
  topRight.className = 'book-cover-top-right';

  const statusTag = document.createElement('span');
  statusTag.className = 'book-cover-status';
  statusTag.textContent = company.status;
  topRight.append(statusTag);

  if (match.matchSource !== 'browse' && typeof match.s === 'number') {
    topRight.append(buildScoreRing(match.s));
  }

  coverTop.append(volTag, topRight);

  const coverBody = document.createElement('div');
  coverBody.className = 'book-cover-body';

  const stateEl = document.createElement('span');
  stateEl.className = 'book-cover-state';
  stateEl.textContent = company.state;

  const titleEl = document.createElement('h3');
  titleEl.className = 'book-cover-title';
  titleEl.textContent = company.name;
  coverBody.append(stateEl, titleEl);

  if (company.old_name) {
    const oldEl = document.createElement('p');
    oldEl.className = 'book-cover-old';
    oldEl.textContent = `Formerly ${company.old_name}`;
    coverBody.append(oldEl);
  }

  if (namesakes.length > 1) {
    const namesakeBtn = document.createElement('button');
    namesakeBtn.type = 'button';
    namesakeBtn.className = 'book-namesake-btn';
    namesakeBtn.textContent = `${namesakes.length} companies share this name`;
    namesakeBtn.addEventListener('pointerdown', (event) => {
      event.stopPropagation();
    });
    namesakeBtn.addEventListener('click', (event) => {
      event.stopPropagation();
      onOpenNamesakes(index);
    });
    coverBody.append(namesakeBtn);
  }

  const coverFoot = document.createElement('div');
  coverFoot.className = 'book-cover-foot';

  const cinEl = document.createElement('span');
  cinEl.className = 'book-cover-cin';
  cinEl.textContent = company.company_number;

  const metricsEl = document.createElement('div');
  metricsEl.className = 'book-cover-metrics';

  const dateEl = document.createElement('span');
  dateEl.textContent = formatDate(company.incorporated);

  const capEl = document.createElement('span');
  capEl.textContent = formatInrCompact(company.paid_up_capital_inr);

  metricsEl.append(dateEl, capEl);
  coverFoot.append(cinEl, metricsEl);

  front.append(coverTop, coverBody, coverFoot);
  volume.append(back, left, bottom, top, spine, front);
  camera.append(volume);
  item.append(camera);

  item.addEventListener('click', () => {
    if (item.dataset.suppressClick === 'true') {
      item.dataset.suppressClick = 'false';
      return;
    }
    onOpen(index);
  });

  item.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      onOpen(index);
    }
  });

  return item;
}

/** Creates and controls the 3D Book-Sleeve Carousel inside #bookStage. */
export function createBookCarousel(dom) {
  let items = [];
  let bookNodes = [];
  let activeIndex = 0;
  let detailIndex = null;
  let namesakeOpen = false;
  let getNamesakes = () => [];

  let pointerDown = false;
  let dragStartX = 0;
  let dragDeltaX = 0;
  let didDrag = false;

  function formatMetaLine(match, index) {
    const { company } = match;
    const parts = [
      `Book ${index + 1} of ${items.length}`,
      company.state,
      company.status,
      company.company_number,
      formatInr(company.paid_up_capital_inr),
    ];
    if (company.old_name) {
      parts.push(`Formerly: ${company.old_name}`);
    }
    return parts.join(' · ');
  }

  function updateCaption(displayIndex) {
    const match = items[displayIndex];
    if (!match) {
      dom.captionTitle.textContent = '';
      dom.captionMeta.textContent = '';
      dom.captionDecoded.textContent = '';
      dom.captionWhy.textContent = '';
      dom.captionWhy.hidden = true;
      return;
    }

    dom.captionTitle.textContent = match.company.name;
    dom.captionMeta.textContent = formatMetaLine(match, displayIndex);

    const decoded = decodeCin(match.company.company_number);
    dom.captionDecoded.textContent = decoded ? decoded.summaryLine : '';

    const whyText = formatWhyMatched(match);
    if (whyText) {
      dom.captionWhy.textContent = whyText;
      dom.captionWhy.hidden = false;
    } else {
      dom.captionWhy.textContent = '';
      dom.captionWhy.hidden = true;
    }
  }

  function updateTrackTransform(extraOffset = 0) {
    const offset = BOARD_CENTER_OFFSET - activeIndex * BOOK_PITCH + extraOffset;
    dom.track.style.transform = `translate3d(${offset}px, 0, 0)`;

    bookNodes.forEach((node, idx) => {
      node.classList.toggle('is-featured', idx === activeIndex);
    });
  }

  function updateNavButtons() {
    const singleOrEmpty = items.length <= 1;
    dom.prevBtn.disabled = singleOrEmpty;
    dom.nextBtn.disabled = singleOrEmpty;
  }

  function step(direction) {
    if (items.length <= 1) return;
    activeIndex = (activeIndex + direction + items.length) % items.length;
    updateTrackTransform();
    updateCaption(activeIndex);
  }

  function closeDetail() {
    detailIndex = null;
    dom.detail.hidden = true;
    dom.detail.replaceChildren();
    dom.stage.classList.remove('is-detail');
  }

  function closeNamesakes() {
    namesakeOpen = false;
    dom.namesakePanel.hidden = true;
    dom.namesakePanel.replaceChildren();
  }

  function openNamesakes(index) {
    const match = items[index];
    if (!match) return;
    const namesakes = getNamesakes(match.company.name);
    if (namesakes.length <= 1) return;

    closeDetail();
    activeIndex = index;
    updateTrackTransform();
    updateCaption(index);

    namesakeOpen = true;
    const card = document.createElement('div');
    card.className = 'namesake-card';

    const head = document.createElement('div');
    head.className = 'namesake-head';

    const headText = document.createElement('div');
    const title = document.createElement('h3');
    title.textContent = match.company.name;
    const sub = document.createElement('p');
    sub.className = 'namesake-sub';
    sub.textContent = `${namesakes.length} companies share this name across the registry`;
    headText.append(title, sub);

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'secondary-btn';
    closeBtn.textContent = 'Close';
    closeBtn.addEventListener('click', closeNamesakes);

    head.append(headText, closeBtn);

    const grid = document.createElement('div');
    grid.className = 'namesake-grid';

    for (const firm of namesakes) {
      const col = document.createElement('div');
      const isCurrent = firm.company_number === match.company.company_number;
      col.className = isCurrent ? 'namesake-col is-current' : 'namesake-col';

      const colHead = document.createElement('div');
      colHead.className = 'namesake-col-head';
      const stateBadge = document.createElement('strong');
      stateBadge.textContent = firm.state;
      const statusBadge = document.createElement('span');
      statusBadge.className = `status-badge status-${firm.status.toLowerCase().replace(/\s+/g, '-')}`;
      statusBadge.textContent = firm.status;
      colHead.append(stateBadge, statusBadge);

      const dl = document.createElement('dl');
      dl.className = 'namesake-dl';
      const year = firm.incorporated ? firm.incorporated.slice(0, 4) : '—';
      const rows = [
        ['CIN', firm.company_number],
        ['Year', `${year} (${formatDate(firm.incorporated)})`],
        ['Paid-up Capital', formatInr(firm.paid_up_capital_inr)],
      ];
      if (firm.old_name) {
        rows.push(['Former Name', firm.old_name]);
      }

      for (const [k, v] of rows) {
        const wrap = document.createElement('div');
        const dt = document.createElement('dt');
        dt.textContent = k;
        const dd = document.createElement('dd');
        dd.textContent = v;
        wrap.append(dt, dd);
        dl.append(wrap);
      }

      col.append(colHead, dl);
      grid.append(col);
    }

    card.append(head, grid);
    dom.namesakePanel.replaceChildren(card);
    dom.namesakePanel.hidden = false;
  }

  function openDetail(index) {
    const match = items[index];
    if (!match) return;

    closeNamesakes();
    activeIndex = index;
    detailIndex = index;
    updateTrackTransform();
    updateCaption(index);

    const { company } = match;
    const palette = pickCoverPalette(company);
    const volumeNumber = String(index + 1).padStart(2, '0');
    const decoded = decodeCin(company.company_number);

    const card = document.createElement('div');
    card.className = 'open-book-card';

    const coverPane = document.createElement('div');
    coverPane.className = 'open-book-cover-pane';
    coverPane.style.setProperty('--book-cover-bg', palette.bg);

    const paneTop = document.createElement('div');
    const volText = document.createElement('span');
    volText.className = 'book-vol-tag';
    volText.textContent = `VOLUME ${volumeNumber} OF ${String(items.length).padStart(2, '0')}`;
    const coverTitle = document.createElement('h3');
    coverTitle.textContent = company.name;
    paneTop.append(volText, coverTitle);

    const paneFoot = document.createElement('div');
    const stateLabel = document.createElement('span');
    stateLabel.className = 'book-cover-state';
    stateLabel.textContent = company.state;
    const statusPill = document.createElement('span');
    statusPill.className = 'book-cover-status';
    statusPill.textContent = company.status;
    paneFoot.append(stateLabel, statusPill);

    coverPane.append(paneTop, paneFoot);

    const ledger = document.createElement('div');
    ledger.className = 'open-book-ledger';

    const head = document.createElement('div');
    head.className = 'open-book-head';

    const headText = document.createElement('div');
    const ledgerHeading = document.createElement('h4');
    ledgerHeading.textContent = 'Registry Ledger Record';
    headText.append(ledgerHeading);

    const matchLabel = describeMatchBadge(match);
    if (matchLabel) {
      const badge = document.createElement('span');
      badge.className = 'match-badge';
      badge.textContent = matchLabel;
      headText.append(badge);
    }

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'secondary-btn';
    closeBtn.textContent = 'Close';
    closeBtn.addEventListener('click', closeDetail);

    head.append(headText, closeBtn);

    const dl = document.createElement('dl');
    dl.className = 'open-book-fields';
    const fields = [
      ['Company Number', company.company_number],
      [
        'CIN Decoded',
        decoded
          ? `${decoded.summaryLine} (${decoded.stateName}, ${decoded.entityLabel})`
          : '—',
      ],
      ['Former Name', company.old_name || 'None recorded'],
      ['Incorporated', formatDate(company.incorporated)],
      ['Status', company.status],
      ['Paid-up Capital', formatInr(company.paid_up_capital_inr)],
    ];

    for (const [label, value] of fields) {
      const wrap = document.createElement('div');
      const dt = document.createElement('dt');
      dt.textContent = label;
      const dd = document.createElement('dd');
      dd.textContent = value;
      wrap.append(dt, dd);
      dl.append(wrap);
    }

    const actions = document.createElement('div');
    actions.className = 'open-book-actions';

    const navGroup = document.createElement('div');
    navGroup.className = 'book-nav';

    const prevBookBtn = document.createElement('button');
    prevBookBtn.type = 'button';
    prevBookBtn.className = 'secondary-btn';
    prevBookBtn.textContent = '← Previous book';
    prevBookBtn.disabled = items.length <= 1;
    prevBookBtn.addEventListener('click', () => {
      openDetail((index - 1 + items.length) % items.length);
    });

    const nextBookBtn = document.createElement('button');
    nextBookBtn.type = 'button';
    nextBookBtn.className = 'secondary-btn';
    nextBookBtn.textContent = 'Next book →';
    nextBookBtn.disabled = items.length <= 1;
    nextBookBtn.addEventListener('click', () => {
      openDetail((index + 1) % items.length);
    });

    navGroup.append(prevBookBtn, nextBookBtn);
    actions.append(navGroup);

    ledger.append(head, dl, actions);
    card.append(coverPane, ledger);

    dom.detail.replaceChildren(card);
    dom.detail.hidden = false;
    dom.stage.classList.add('is-detail');
  }

  function wireControls() {
    dom.prevBtn.addEventListener('click', () => step(-1));
    dom.nextBtn.addEventListener('click', () => step(1));

    dom.stage.addEventListener('keydown', (event) => {
      if (namesakeOpen) {
        if (event.key === 'Escape') {
          event.preventDefault();
          closeNamesakes();
        }
        return;
      }
      if (detailIndex !== null) {
        if (event.key === 'Escape') {
          event.preventDefault();
          closeDetail();
        }
        return;
      }
      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        step(-1);
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        step(1);
      }
    });

    dom.detail.addEventListener('click', (event) => {
      if (event.target === dom.detail) {
        closeDetail();
      }
    });

    dom.namesakePanel.addEventListener('click', (event) => {
      if (event.target === dom.namesakePanel) {
        closeNamesakes();
      }
    });

    dom.viewport.addEventListener('pointerdown', (event) => {
      if (items.length <= 1 || detailIndex !== null || namesakeOpen) return;
      if (event.button !== undefined && event.button !== 0) return;
      pointerDown = true;
      dragStartX = event.clientX;
      dragDeltaX = 0;
      didDrag = false;
      dom.stage.classList.add('is-dragging');
    });

    dom.viewport.addEventListener('pointermove', (event) => {
      if (!pointerDown) return;
      dragDeltaX = event.clientX - dragStartX;
      if (Math.abs(dragDeltaX) > 8) {
        didDrag = true;
      }
      if (didDrag) {
        updateTrackTransform(dragDeltaX);
      }
    });

    const finishDrag = () => {
      if (!pointerDown) return;
      pointerDown = false;
      dom.stage.classList.remove('is-dragging');

      if (didDrag) {
        bookNodes.forEach((n) => {
          n.dataset.suppressClick = 'true';
        });
        setTimeout(() => {
          bookNodes.forEach((n) => {
            n.dataset.suppressClick = 'false';
          });
        }, 0);

        if (Math.abs(dragDeltaX) >= 44) {
          const steps = Math.max(1, Math.round(Math.abs(dragDeltaX) / BOOK_PITCH));
          const direction = dragDeltaX < 0 ? 1 : -1;
          step(direction * steps);
        } else {
          updateTrackTransform(0);
        }
      }
    };

    dom.viewport.addEventListener('pointerup', finishDrag);
    dom.viewport.addEventListener('pointercancel', finishDrag);
    dom.viewport.addEventListener('pointerleave', finishDrag);
  }

  wireControls();

  return {
    setNamesakeLookup(fn) {
      getNamesakes = fn;
    },
    setItems(matches) {
      closeDetail();
      closeNamesakes();
      items = matches.slice(0, MAX_BOOK_ITEMS);
      activeIndex = 0;

      dom.items.replaceChildren();
      dom.shadows.replaceChildren();
      bookNodes = [];

      if (matches.length > MAX_BOOK_ITEMS) {
        dom.countLabel.textContent = `Top ${MAX_BOOK_ITEMS} of ${matches.length} volumes`;
      } else {
        dom.countLabel.textContent = `${items.length} ${items.length === 1 ? 'volume' : 'volumes'}`;
      }

      const itemsFrag = document.createDocumentFragment();
      const shadowsFrag = document.createDocumentFragment();

      items.forEach((match, idx) => {
        const namesakes = getNamesakes(match.company.name);
        const node = buildBookVolumeNode(match, idx, items.length, namesakes, {
          onOpen: openDetail,
          onOpenNamesakes: openNamesakes,
        });
        node.addEventListener('pointerenter', () => {
          if (detailIndex === null && !namesakeOpen && !pointerDown) {
            updateCaption(idx);
          }
        });
        node.addEventListener('focusin', () => {
          if (detailIndex === null && !namesakeOpen) {
            updateCaption(idx);
          }
        });
        node.addEventListener('pointerleave', () => {
          if (detailIndex === null && !namesakeOpen && !pointerDown) {
            updateCaption(activeIndex);
          }
        });

        bookNodes.push(node);
        itemsFrag.append(node);

        if (idx % 2 === 0 || items.length <= 4) {
          const shadow = document.createElement('div');
          shadow.className = 'book-shadow';
          shadow.style.left = `${idx * BOOK_PITCH + 12}px`;
          shadow.style.top = '344px';
          shadowsFrag.append(shadow);
        }
      });

      dom.items.append(itemsFrag);
      dom.shadows.append(shadowsFrag);

      updateNavButtons();
      updateTrackTransform();
      updateCaption(activeIndex);
    },
    getActiveIndex() {
      return activeIndex;
    },
    step,
    openDetail,
    closeDetail,
    openNamesakes,
    closeNamesakes,
  };
}
