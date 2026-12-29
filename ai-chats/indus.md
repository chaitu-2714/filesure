he task: build a company search
People rarely type a company’s name the way it’s registered. Build a search page over our list of 600 made-up companies that finds the right one anyway. It should:

Find companies by name, old name or company number, even with a spelling mistake
Show enough to tell two similar companies apart
Filter by state and status
Make it clear when nothing matches, and what to try next okkasari project explain cheyyu
10:39 AM



Ran code · Managed files · Used skill
Response stopped.

dont build a project just explain the project

10:42 AM


Idi oka single-page company search app — 600 made-up companies data meeda, user type chese name ki match ayye company ni tappakunda cheyyali. Data lo 7 columns unnayi: company_number, name, old_name, state, incorporated, status, paid_up_capital_inr.

Data lo problem enti

600 rows lo only 424 unique names unnayi. 132 names 2 nundi 5 companies ki repeat avutunnayi (same name, different state / status / year). 90 companies ki old_name undi. 10 states, 4 statuses (Active, Amalgamated, Strike Off, Under Liquidation). So "name" okkate chalu kaadu — same name unna rendu companies ni separate ga chupinchali.

1. Name, old name, company number — typo unna kuda pattali

Normalize: lowercase, punctuation teesesi, pvt → private, ltd → limited la expand cheyyali. So "Chandika Textiles Pvt Ltd" and "chandika textiles private limited" same ga treat avutayi.
Word-by-word fuzzy match: query lo prathi word ni company name words ki compare cheyyali — Damerau-Levenshtein distance (swap ni kuda oka mistake ga count chestundi), tolerance word length batti: chinna word ki 1, pedda word ki 2-3. Prefix/substring unte bonus.
Score = per-word similarity average. Full phrase exact ga unte 1.0; old_name lo match ayithe koncham takkuva weight (0.97) and "matched by old name" badge.
Company number: query lo digits unte number path ki veltundi — substring match, leda 21-char number meeda sliding window fuzzy (1-2 edits varaku allow).
Threshold (around 0.72) daatina results matrame chupinchali; sort score desc, taruvata alphabetical.
Example: "chandka textiles" → Chandika Textiles..., "blupeak infra" → Bluepeak Infra..., "U63241UP2023PTC10000" (okka char miss) → still finds it.

2. Similar companies ni separate cheyyadaniki

Prathi result card lo: name, status badge, "Formerly " line, company number (CIN), state, incorporation date, paid-up capital. Same name unna rendu cards ki state/status/number differ avutayi — so user easy ga identify cheyyagaladu.

3. Filters

State dropdown (10 states) + status dropdown (4 statuses), rendu kalipi filter avutayi. Filter on unte meta line lo "20 matches · 1 after filters" la chupinchali.

4. Nothing matches — clear ga cheppali

Query ki emi match avakapothe: "No company matches 'xyz'" + next steps — spelling check cheyyi (typos ok), company number try cheyyi, name lo chinna part try cheyyi, old name kuda work avutundi.
Daggara unna names 3 "Did you mean" buttons ga — click chesthe ade search avutundi.
Query matches unnayi kani filters anni hide chesthe: "12 companies match, but none in your filters" + "Remove filters" button.
Single character type chesthe: "Keep typing — at least 2 characters".
"strike off" la status word type chesthe: adi status, name kaadu — Status filter vadandi ani cheppali.
Flow okkokkati

Query → normalize → tokens → name score, old_name score, number score lo best teesukovali → threshold pass ayinavi → state/status filter → sort → cards (60 varaku, "Show more"). Emi migilakapothe → suggestions + tips.


Sources · 1





can you provide detailed explantion about fuzzy

10:51 AM


Fuzzy matching ante user type chesina name, data lo unna registered name exact ga same lekapoyina, daggari ga unna company ni pattatam — enduku ante companies ni evaru "Chandika Textiles Private Limited" ani full ga type cheyyaru, "chandka textiles", "chandika textile", "chandika pvt ltd" la type chestaru; so mundu normalization chestamu: text antha lowercase, letters kaani numbers kaani kaani characters ni space ga marchi, "pvt" → "private", "ltd" → "limited", "co" → "company" ani expand chesi, words (tokens) ga split chestamu — appudu "Chandika Textiles Pvt Ltd" and "chandika textiles private limited" rendu oke token list avutayi; taruvata query lo prathi word ni company name lo prathi word tho compare chesi 0 nundi 1 varaku similarity score isthamu: rendu words exact ga same ayithe 1, company word query word tho start ayithe (query word length 3 kaani ekkuva unte) 0.92, query word company word lo ekkadaina unte 0.85, avi emi kakapothe edit distance chustamu — Damerau-Levenshtein distance, ante oka letter insert cheyyadam, delete cheyyadam, replace cheyyadam, lekapothe pakkana unna rendu letters ni swap cheyyadam (transposition) — prathi okkati oka edit; "chandka" vs "chandika" ki distance 1, "sahyadriya" vs "sahiyadriya" la swap kuda 1 edit ye count avutundi; entha edit allow cheyyalo word length batti marchutundi — length 6 varaku 1 edit, 9 varaku 2, 13 varaku 3, ata pedda ayithe 4 — enduku ante chinna word ki oka edit ye pedda change, pedda word ki rendu moodu edits kuda chinna tappu; distance allow lo unte score 1 − (distance ÷ word length) × 1.1 la vastundi, 0.55 minimum floor tho — so "chandka" vs "chandika" (length 8, distance 1) → 1 − (1/8)×1.1 = 0.86; multi-word query lo prathi query word ki company lo edaina oka word tho match undali, okka word ki asalu match lekapothe aa company score 0 (ante "chandika xyz" ki emi match avvadu), taruvata weighted average testhamu — "private", "limited", "india" la legal suffix words ki weight 0.25 matrame (avi common ga untaayi, avi match ayina score ni dominate cheyyakudadu), migilina words ki weight 1; aa average meeda phrase bonus kuda undi: query tokens antha kalipi company tokens tho exact ga same ayithe score 1.0, company token string query tho start ayithe 0.97, lopala ekkadaina unte 0.93 — so "chandika tex" la half type chesina kuda top lo vastundi; old name ki same scoring ne apply chesi 0.97 multiplier (koncham takkuva weight, current name match ki priority) tho compare chestamu, edi ekkuva unte adi teesukuntamu and result card lo "matched by old name" badge chupistamu; company number ki alagaa separate path undi — query lo digits unte (U63241UP2023PTC100000 la) number ni uppercase chesi substring ga chustamu, exact ayithe 1, prefix ayithe 0.99, ekkadaina unte 0.97, avi kakapothe aa 21-character number meeda query length size window ni slide chesi prathi window ki edit distance chustamu, 2 edits varaku (query peddadi ayithe 3) allow chesi 0.85 istamu — so "U63241UP2023PTC10000" la oka character miss ayina company dorukutundi; 4-digit number token ni name word ga kaadu, incorporation year ga treat chestamu; final ga 0.72 threshold — dane match ga accept chestamu — daatina results ni score ekkuva nundi takkuva ki, score tie ayithe alphabetical ga sort chestamu, and threshold kindha unna top 3 ni "Did you mean" suggestions ga chupistamu; example ga "chandka textiles" ki "chandka"→"chandika" 0.86, "textiles" exact 1 → average 0.93 → hit, kani "bluepeak infra" ki "infra" vs "india" distance 2 kani length 5 ki allow 1 matrame — so reject avutundi, anduke aa query Bluepeak India companies ni pull cheyyadu; matched words ni result card lo highlight (yellow mark) chestamu, adi kuda same 0.72 similarity rule tho — ante highlight kuda fuzzy ne follow avutundi.


Sources · 1





project build cheyyadaniki english lo step by step ivvu

10:52 AM


Build it as one self-contained HTML file — the 600 rows inlined as JSON, no server and no library — and every step below is plain JavaScript.

Build it in order
1
Put the data in the page
Create company-search.html with a search input, two selects (state, status), a results div and a script tag. Convert companies.csv to arrays [number, name, old_name, state, incorporated, status, paid_up_capital] and paste them as window.__COMPANIES__ = [...]. 600 rows, 7 columns.
2
Normalise every name
norm(): lowercase, replace non-alphanumerics with a space, trim. toks(): split on space and expand pvt → private, ltd → limited, co → company. Run it once per company for name and old_name and store the token lists (nt, ot).
3
Write the word similarity function
tokenSim(q, t): equal → 1; t starts with q (q length 3+) → 0.92; t contains q → 0.85; else Damerau-Levenshtein distance (insert, delete, substitute, adjacent swap = 1 each) and accept when distance ≤ allowed: 1 up to length 6, 2 up to 9, 3 up to 13, else 4. Score = 1 − (distance ÷ length) × 1.1, floor 0.55.
4
Score a query against a company
Every query word must match at least one company word or the score is 0. Take the weighted average with private, limited and india at weight 0.25 and the rest at 1. Then a phrase bonus on the joined tokens: exact 1.0, startsWith 0.97, contains 0.93.
5
Handle old names
Run the same scorer against old_name, multiply by 0.97, keep the higher of the two, and set via = 'old' so the card shows a 'matched by old name' badge.
6
Add the company number path
If the query has digits, uppercase it and strip spaces: exact 1, prefix 0.99, substring 0.97. Otherwise slide a window of the query's length over the 21-character number, take the minimum edit distance, and accept ≤ 2 edits (3 for long queries) at 0.85. A 4-digit token is read as the incorporation year.
7
Rank and cut off
Accept score ≥ 0.72, sort by score descending then name, and keep the top 3 below the threshold to show under 'Did you mean'.
8
Build the filter controls
Fill the state select from the data (10 states) and the status select (4 statuses, with counts). Apply them after the search so the line can read '20 matches · 1 after filters'.
9
Draw the result card
Name with matched words wrapped in <mark>, a status badge in 4 colours, a 'Formerly …' line when old_name exists, then CIN in monospace, state, incorporated date and paid-up capital in Indian format (₹1,42,00,000). Render 60 cards, then a 'Show N more' button.
10
Write the empty state
Heading 'No company matches "xyz"', then tips: check the spelling, search the company number, use a shorter part of the name, old names work too. Add the 'Did you mean' buttons that re-run the search, a 'Remove filters' button when filters hid the matches, and 'Keep typing' for a one-character query.
11
Test the real cases
"chandka textiles" → 5 hits; "blupeak infra" → 3 hits; "U63241UP2023PTC10000" → 1 hit; "Everline Foods Pvt Ltd" → Quillon Agro India Private Limited via old name; "xyzabc" → empty state; Kerala + Active filters → filtered count line.





i want explanation prompt for agent

10:53 AM


Copy this prompt into the agent — swap the bracketed parts for your own.



You are a senior frontend engineer. Explain the "company search" project to a junior developer who knows basic HTML and JavaScript.

Project: a single-page search over a CSV of 600 made-up Indian companies.
Columns: company_number, name, old_name, state, incorporated, status, paid_up_capital_inr.
Data facts: 424 unique names out of 600 rows, 132 names repeat (2 to 5 companies each), 90 companies have an old name, 10 states, 4 statuses.

Requirements:
1. Find a company by name, old name or company number, even with a spelling mistake.
2. Show enough to tell two similar companies apart.
3. Filter by state and status.
4. Make it clear when nothing matches and what to try next.

Explain in this order:
1. What the project is and who uses it (2 sentences).
2. The data: the columns, what is messy, and what "similar companies" means here.
3. The search pipeline, step by step: normalise, tokenise, fuzzy word similarity (explain edit distance in one line), scoring, threshold, ranking.
4. How the company number and the old name are searched.
5. How a result card tells two similar companies apart.
6. Filters and how the result count is shown.
7. The empty state and every hint it gives.
8. One worked example: trace the query "chandka textiles" through the steps.

Rules:
- One short paragraph per section, no code, no file names.
- Plain English; define every technical term the first time.
- Give a concrete example for every rule you state.
- Do not add anything that was not asked for.





i want neat explanation

10:56 AM




Role: You are a senior frontend engineer explaining a project to a junior developer.

Project: a single-page company search over a CSV of 600 made-up Indian companies.
Columns: company_number, name, old_name, state, incorporated, status, paid_up_capital_inr.
Facts: 424 unique names, 132 names repeat (2 to 5 companies each), 90 old names, 10 states, 4 statuses.

Requirements the page must meet:
1. Find a company by name, old name or company number, even with a spelling mistake.
2. Show enough to tell two similar companies apart.
3. Filter by state and status.
4. Say clearly when nothing matches, and what to try next.

Explain the project in this exact structure, using these headings:
1. What it is
2. The data
3. How the search works (normalise, tokenise, fuzzy word match, score, threshold, rank)
4. Company number and old name
5. The result card
6. Filters
7. The empty state
8. Worked example: "chandka textiles"

Formatting rules:
- One heading per section, numbered as above.
- Under each heading: at most 4 short lines, each line one idea, starting with a bold label.
- One concrete example per rule, in the same line.
- No code, no file names, no long paragraphs.
- Define each technical term the first time it appears, in brackets.
- Keep the whole answer under 400 words.





Add a diagram of the search pipeline

10:56 AM


The prompt now asks the agent for a pipeline diagram too — the stages it should draw are shown below.



Role: You are a senior frontend engineer explaining a project to a junior developer.

Project: a single-page company search over a CSV of 600 made-up Indian companies.
Columns: company_number, name, old_name, state, incorporated, status, paid_up_capital_inr.
Facts: 424 unique names, 132 names repeat (2 to 5 companies each), 90 old names, 10 states, 4 statuses.

Requirements the page must meet:
1. Find a company by name, old name or company number, even with a spelling mistake.
2. Show enough to tell two similar companies apart.
3. Filter by state and status.
4. Say clearly when nothing matches, and what to try next.

Explain the project in this exact structure, using these headings:
1. What it is
2. The data
3. How the search works (normalise, tokenise, fuzzy word match, score, threshold, rank)
4. Company number and old name
5. The result card
6. Filters
7. The empty state
8. Worked example: "chandka textiles"
9. The pipeline diagram

Formatting rules:
- One heading per section, numbered as above.
- Under each heading: at most 4 short lines, each line one idea, starting with a bold label.
- One concrete example per rule, in the same line.
- No code, no file names, no long paragraphs.
- Define each technical term the first time it appears, in brackets.
- Keep the whole answer under 400 words.
- Section 9: draw the pipeline as ONE flow diagram, 7 boxes joined by arrows in the order the query travels, one short label per box (2 to 4 words), no sentences in the boxes.
The search pipeline: the typed query is normalised, split into words, fuzzy-scored against each company, cut at 0.72, filtered by state and status, and shown ranked best first
The search pipeline






Add a diagram for the empty-state flow

10:57 AM


The prompt now asks for a second diagram covering the empty-state flow; its six boxes are below.



Role: You are a senior frontend engineer explaining a project to a junior developer.

Project: a single-page company search over a CSV of 600 made-up Indian companies.
Columns: company_number, name, old_name, state, incorporated, status, paid_up_capital_inr.
Facts: 424 unique names, 132 names repeat (2 to 5 companies each), 90 old names, 10 states, 4 statuses.

Requirements the page must meet:
1. Find a company by name, old name or company number, even with a spelling mistake.
2. Show enough to tell two similar companies apart.
3. Filter by state and status.
4. Say clearly when nothing matches, and what to try next.

Explain the project in this exact structure, using these headings:
1. What it is
2. The data
3. How the search works (normalise, tokenise, fuzzy word match, score, threshold, rank)
4. Company number and old name
5. The result card
6. Filters
7. The empty state
8. Worked example: "chandka textiles"
9. The pipeline diagram
10. The empty-state flow diagram

Formatting rules:
- One heading per section, numbered as above.
- Under each heading: at most 4 short lines, each line one idea, starting with a bold label.
- One concrete example per rule, in the same line.
- No code, no file names, no long paragraphs.
- Define each technical term the first time it appears, in brackets.
- Keep the whole answer under 400 words.
- Section 9: draw the pipeline as ONE flow diagram, 7 boxes joined by arrows in the order the query travels, one short label per box (2 to 4 words), no sentences in the boxes.
- Section 10: draw the empty-state flow as ONE flow diagram, 6 boxes joined by arrows in the order the user meets them, one short label per box (2 to 4 words), no sentences in the boxes.
The empty-state flow: zero results leads to the filter check, then the did-you-mean buttons, the tips, a remove-filters button, and back to search
The empty-state flow






Add a diagram for the filter flow

10:57 AM


The prompt now asks for a third diagram, for the filter flow; its six boxes are below.



Role: You are a senior frontend engineer explaining a project to a junior developer.

Project: a single-page company search over a CSV of 600 made-up Indian companies.
Columns: company_number, name, old_name, state, incorporated, status, paid_up_capital_inr.
Facts: 424 unique names, 132 names repeat (2 to 5 companies each), 90 old names, 10 states, 4 statuses.

Requirements the page must meet:
1. Find a company by name, old name or company number, even with a spelling mistake.
2. Show enough to tell two similar companies apart.
3. Filter by state and status.
4. Say clearly when nothing matches, and what to try next.

Explain the project in this exact structure, using these headings:
1. What it is
2. The data
3. How the search works (normalise, tokenise, fuzzy word match, score, threshold, rank)
4. Company number and old name
5. The result card
6. Filters
7. The empty state
8. Worked example: "chandka textiles"
9. The pipeline diagram
10. The empty-state flow diagram
11. The filter flow diagram

Formatting rules:
- One heading per section, numbered as above.
- Under each heading: at most 4 short lines, each line one idea, starting with a bold label.
- One concrete example per rule, in the same line.
- No code, no file names, no long paragraphs.
- Define each technical term the first time it appears, in brackets.
- Keep the whole answer under 450 words.
- Section 9: draw the pipeline as ONE flow diagram, 7 boxes joined by arrows in the order the query travels, one short label per box (2 to 4 words), no sentences in the boxes.
- Section 10: draw the empty-state flow as ONE flow diagram, 6 boxes joined by arrows in the order the user meets them, one short label per box (2 to 4 words), no sentences in the boxes.
- Section 11: draw the filter flow as ONE flow diagram, 6 boxes joined by arrows in the order a filter is applied, one short label per box (2 to 4 words), no sentences in the boxes.
The filter flow: dropdowns are filled from the data, a filter is picked, applied after the search, the count line updates, and if it leaves zero the page offers a remove-filters button
The filter flow






Give the whole prompt as a single copy-ready block

10:57 AM




Role: You are a senior frontend engineer explaining a project to a junior developer.

Project: a single-page company search over a CSV of 600 made-up Indian companies.
Columns: company_number, name, old_name, state, incorporated, status, paid_up_capital_inr.
Facts: 424 unique names, 132 names repeat (2 to 5 companies each), 90 old names, 10 states, 4 statuses.

Requirements the page must meet:
1. Find a company by name, old name or company number, even with a spelling mistake.
2. Show enough to tell two similar companies apart.
3. Filter by state and status.
4. Say clearly when nothing matches, and what to try next.

Explain the project in this exact structure, using these headings:
1. What it is
2. The data
3. How the search works (normalise, tokenise, fuzzy word match, score, threshold, rank)
4. Company number and old name
5. The result card
6. Filters
7. The empty state
8. Worked example: "chandka textiles"
9. The pipeline diagram
10. The empty-state flow diagram
11. The filter flow diagram

Formatting rules:
- One heading per section, numbered as above.
- Under each heading: at most 4 short lines, each line one idea, starting with a bold label.
- One concrete example per rule, in the same line.
- No code, no file names, no long paragraphs.
- Define each technical term the first time it appears, in brackets.
- Keep the whole answer under 450 words.
- Section 9: draw the pipeline as ONE flow diagram, 7 boxes joined by arrows in the order the query travels, one short label per box (2 to 4 words), no sentences in the boxes.
- Section 10: draw the empty-state flow as ONE flow diagram, 6 boxes joined by arrows in the order the user meets them, one short label per box (2 to 4 words), no sentences in the boxes.
- Section 11: draw the filter flow as ONE flow diagram, 6 boxes joined by arrows in the order a filter is applied, one short label per box (2 to 4 words), no sentences in the boxes.





build this project

11:06 AM



Ran code
This is already built and delivered above — company-search.html (92 KB, single self-contained page with all 600 companies inlined). I rebuilt it from the same sources and it came out byte-identical, and the search tests still pass: "chandka textiles" → 5 hits, "U63241UP2023PTC10000" → 1 hit, "xyzabc" → the empty state with tips, no console errors.

If you want a changed version — different look, extra field, CSV export — say what to change and I'll rebuild and deliver a new file.






build enitre project after that provide source code and output

11:08 AM



Ran code · Managed files · Used 1 tool
Built — the whole project is in company-search-project.zip (source + data + output), and the same files are also delivered separately so you can open them without unzipping.

Output

company-search.html — the working page, open it in any browser
preview.png — screenshot of "chandka textiles" results
preview-empty.png — screenshot of the empty state
Source

app.js — normalise, fuzzy scoring, filters, rendering, empty state
style.css — styling (responsive, works at 360 px)
build.py — reads companies.csv + the two source files and writes company-search.html
README.md — how it works, the scoring rules, test cases, limits
To change anything: edit app.js or style.css, run python3 build.py, refresh the page.

Checked: the zip extracts and rebuilds to a byte-identical page; "chandka textiles" → 5 hits, "U63241UP2023PTC10000" → 1 hit, "Everline Foods Pvt Ltd" → Quillon Agro via old name, "xyzabc" → empty state with tips, "a" → keep typing, no console errors.


README.md
README.md
Markdown · 4.2 kB


company-search-project.zip
company-search-project.zip
ZIP · 189.2 kB


build.py
build.py
Python · 2.5 kB


app.js
app.js
JavaScript · 15.4 kB




style.css
style.css
CSS · 6 kB








figureout some unique features about this project

11:13 AM



Check whether the company number encodes state, year and type
The best one to add is phonetic matching — a sounds-like code per word, which catches the transliteration spellings ("Lakshmi" vs "Laxmi") that edit distance cannot; the CIN decoder is the easiest to demo because the data confirms it.

Unique features to add
Phonetic match
sounds-like word codes

A Soundex code per word finds Chandhika for Chandika and Laxmi for Lakshmi — typos are covered, spellings are not.

CIN decoder
reads the company number

Split it on the card: UP = Uttar Pradesh, 2023 = year, PTC = private, PLC = public. All 600 numbers match their state, year and type.

Why this matched
letter alignment and score

Show 'chandka → Chandika, 1 letter missing, 86%' so the user sees why a result appeared.

Namesake compare
same name, different company

132 names belong to 2 to 5 companies; one tap opens them side by side — state, status, CIN, year, capital.

Partial-match recovery
drop the word that failed

If one word matches nothing in 'chandika xyzabc', show the rest with a note instead of a blank page.

Shareable search link
query and filters in the URL

Put q, state and status in the hash so a result can be sent as a link and Back works.






can you that feature

11:14 AM



Ran code · Used 1 tool
Added the phonetic ("sounds-like") match to the project — now v2, same files updated.

What changed

app.js — new phoneticKey() (ch→c, sh→s, ph→f, dh→d, th→t, z→j, w→v, then keep the first letter, drop vowels and h), used as a fallback when the typo score falls below 0.72 → 0.8; new isPhonetic() for the badge
style.css — blue "sounds-like match" badge
build.py — footer stamp v2; README.md — the rule and new test cases
Now working

kilon → 31 hits, Quillon … with the badge
sahyadree → 24 hits, Sahyadriya …
harborlee → 34 hits, Harbourly … · rangolee → 26 hits, Rangoliya …
Typo matches like chandka textiles are unchanged (5 hits)
One collision was caught and blocked: parvatiya and private give the same sound code (PRVT), so the fallback is skipped for the legal words private / limited / india — parvatiya still returns its 35 normal hits, private 506.


build.py
build.py
Python · 2.5 kB


README.md
README.md
Markdown · 5.1 kB


app.js
app.js
JavaScript · 17.6 kB


company-search-project.zip
company-search-project.zip
ZIP · 273.7 kB






HTML file
company-search.html
Ecmarkup · 94.5 kB




style.css
style.css
CSS · 6.1 kB






and i want change color so provide color names with code mocha brown and platinum silver

11:19 AM



Ran code · Used 1 tool
The page is re-themed to Mocha Brown and Platinum Silver (v3) — the exact codes and where each one is used are below.

Colour palette
Colour
Code
Mocha Brown

accent — buttons, focus ring, links, Amalgamated badge

#6B4423
Platinum Silver

page background

#E5E4E2
Espresso

body text

#2E241C
Warm Taupe

muted text and placeholders

#7B6B5F
Latte

highlight on matched words

#E4C9A8
Mocha Tint

hover and active filter background

#F4EBE2
Silver Line

card and input borders

#D8D4CF
Updated files: style.css, company-search.html, README.md, the three previews and the zip.


build.py
build.py
Python · 2.5 kB


README.md
README.md
Markdown · 5.6 kB


company-search-project.zip
company-search-project.zip
ZIP · 273.3 kB


HTML file
company-search.html
Ecmarkup · 94.7 kB




style.css
style.css
CSS · 6.2 kB










so now i want to add three ui based on three different types os like mac os ios android and windows os

11:38 AM


Read style.css
Response stopped.

generate a prompt

11:39 AM




You are a senior frontend engineer working on an existing project: a single-page company search over a CSV of 600 made-up Indian companies.

Current state:
- Files: company-search.html (built output), src/app.js, src/style.css, build.py, companies.csv, README.md
- Vanilla HTML/CSS/JS, no framework, no dependencies; build.py inlines the CSV as JSON and writes company-search.html
- Search: fuzzy name / old-name / company-number matching, state and status filters, empty state with tips
- Theme: CSS variables in the :root block of style.css (Mocha Brown #6B4423 + Platinum Silver #E5E4E2)
- Footer carries a version stamp

Task: add OS-style interface themes — macOS, iOS, Android and Windows — switchable on the page.

Requirements:
1. Add a theme switcher (a segmented row of buttons) at the top: Mocha (current), macOS, iOS, Android, Windows.
2. Each theme restyles the whole page through CSS variables on html[data-theme="..."] plus a few theme-scoped rules:
   - macOS: SF font stack, #F5F5F7 background, white cards with 10px radius and a soft shadow, #007AFF accent, a fake window title bar with red/yellow/green traffic lights, 8px rounded search field with a blue focus ring.
   - iOS: #F2F2F7 grouped background, large bold 34px title, #E3E3E8 search field with 10px radius, white cards with 12px radius and no border, #007AFF accent, pill badges.
   - Android (Material 3): Roboto, #FEF7FF surface, #6750A4 primary, fully rounded 28px pill search field on #ECE6F0, 16px radius cards on #F7F2FA, 8px radius chips.
   - Windows (Fluent): Segoe UI, #F3F3F3 background, #0078D4 accent, 4 to 8px radius, 1px #E5E5E5 card borders, a 2px blue bottom line on the search box.
3. Switching is instant (no reload); the choice is saved in localStorage and restored on load; the default stays Mocha.
4. Do not change the search, scoring, filter or empty-state logic.
5. Keep the output one self-contained HTML file: edit src/style.css, src/app.js and the template in build.py, then run python3 build.py.
6. Bump the footer stamp to v4 and add a short "Themes" section to README.md.

Check before you finish: switch through all five themes on a 360px viewport and a desktop viewport, confirm no console errors, confirm results and filters still work in each theme, and confirm the chosen theme survives a reload.





Use this design reference from Kombai's gallery to guide what you build for me.

Name: Record Sleeve

Type: Carousel section

Page: https://kombai.com/gallery/inspirations/carousel-web-111/

Description: Record-crate carousel that fans album sleeves into a receding 3D row. Style: clean white stage, true-perspective sleeves with visible vinyl edges and spine shadows. Layout: 1440px desktop, the sleeve row sweeping across the fold with prev and next controls beneath and a now-playing title and artist caption. Components: 3D sleeve stack, circular arrow buttons, track caption, drag and keyboard navigation. Vibe: tactile, music-shop, playful — streaming and music discovery.

Reference ID: kombai:import-screen:carousel-web-111

Instructions: Open the page URL to see the full design: live preview, palette, typography, and spec. Recreate its look and feel in my project: match the layout, color system, and type scale, adapting structure and content to my stack. If it's unclear where to apply it, ask me first. when i search the company it should be display the book type

Show more
11:42 AM



Searched the web · Ran code · Used 2 tools
Search results now appear as a fanned row of record sleeves instead of a plain list — the Kombai "Record Sleeve" reference rebuilt in plain CSS 3D. I could only read the written description of the reference (the preview image host is blocked from here), so the layout follows that text: clean white stage, receding sleeve row, vinyl edges, spine shadows, circular arrows, now-playing caption, drag and keyboard.

What you get after a search

Each sleeve = one company: big monogram, short name, status tag; colour from a hash of the name (8-colour palette)
Active sleeve in front, neighbours step back with translateZ, turn with rotateY, fade; a vinyl disc peeks out behind and the left edge has a spine shadow
Under the row: circular ‹ › buttons and the now-playing caption — full name, state, status, incorporation date, CIN, paid-up capital, former name
Move with the arrows, the ← / → keys, a click on any sleeve, or a sideways drag
60 sleeves drawn at a time; "Show N more" adds the rest; the empty state is still the tips card
Checked at 1440 px and 360 px: "chandka textiles" → 5 sleeves, "kilon" → 31, "U63241UP2023PTC10000" → 1, "xyzabc" → empty state, no console errors; buttons, keyboard, click and drag all change the caption; the zip rebuilds to a byte-identical page.

Updated to v4: company-search.html, style.css, app.js, README.md, five previews, and the zip.


README.md
README.md
Markdown · 6.7 kB


app.js
app.js
JavaScript · 22.4 kB


company-search-project.zip
company-search-project.zip
ZIP · 596.8 kB


build.py
build.py
Python · 2.5 kB


HTML file
company-search.html
Ecmarkup · 101.6 kB










style.css
style.css
CSS · 8.3 kB




Sources · 1





and list out some most unique features

11:54 AM


The one that stands out most is phonetic matching — it finds Quillon from "kilon" by sound, not spelling; the 3D sleeve carousel is the one people notice first.

Unique features in the project
Sounds-like matching
kilon → Quillon

A phonetic key (ch→c, ph→f, dh→d, z→j, w→v, vowels dropped) is tried when the typo score fails, and the card shows a sounds-like badge.

3D record-sleeve carousel
results as album sleeves

Perspective fan with vinyl disc, spine shadow, drag, arrow keys and a now-playing caption.

Company number, one char missing
U63241UP2023PTC10000

A sliding window edit distance over the 21-character number, up to 2 edits.

Typo budget scales with word length
1 edit up to 6 letters

Damerau-Levenshtein counts a swap as one edit; 4 edits allowed on long words, plus prefix and contains bonuses.

Old-name search
matched by old name

The same scorer runs on the former name at 0.97 weight and the card says so.

Year as a word
chandika 1993

A 4-digit token is read as the incorporation year, not a name word.

Did-you-mean from the same scorer
top 3 below 0.72

Near misses come from the same score list that ranks the hits, so they are always close names.

Empty state that knows the cause
20 matches, none in filters

It tells whether the query or the filter emptied the list and offers the right fix.






i want to add some unique fature for my project

11:54 AM


The strongest one left to add is the CIN decoder — the data backs it up: all 600 company numbers match their state code, year and PTC/PLC type.

CIN decoder
reads the company number

U63241UP2023PTC100000 → UP = Uttar Pradesh, 2023 = year, PTC = private. All 600 rows match their state, year and type.

Why this matched
letter alignment and score

chandka → Chandika, 1 letter missing, 86% — the score is already computed, just show it under the caption.

Namesake compare
same name, different company

132 names belong to 2 to 5 companies; one tap lines them up side by side — state, status, CIN, year, capital.

Partial-match recovery
drop the word that failed

chandika xyzabc still shows the 20 chandika sleeves, with a note that xyzabc was ignored.

Shareable search link
query and filters in the URL

#q=chandka&state=Kerala, so a result can be sent as a link and the Back button works.

Match score on the sleeve
a small confidence arc

The 0 to 1 score drawn as a ring on the active sleeve — 0.93 for chandka, 0.80 for kilon.

Number format check
says what is wrong

Type a 20-character number and it tells you the CIN needs 21 — a length and character check before searching.






The strongest one left to add is the CIN decoder — the data backs it up: all 600 company numbers match their state code, year and PTC/PLC type.

CIN decoder

reads the company number

U63241UP2023PTC100000 → UP = Uttar Pradesh, 2023 = year, PTC = private. All 600 rows match their state, year and type.

Why this matched

letter alignment and score

chandka → Chandika, 1 letter missing, 86% — the score is already computed, just show it under the caption.

Namesake compare

same name, different company

132 names belong to 2 to 5 companies; one tap lines them up side by side — state, status, CIN, year, capital.

Partial-match recovery

drop the word that failed

chandika xyzabc still shows the 20 chandika sleeves, with a note that xyzabc was ignored.

Shareable search link

query and filters in the URL

#q=chandka&state=Kerala, so a result can be sent as a link and the Back button works.

Match score on the sleeve

a small confidence arc

The 0 to 1 score drawn as a ring on the active sleeve — 0.93 for chandka, 0.80 for kilon.

Number format check

says what is wrong

Type a 20-character number and it tells you the CIN needs 21 — a length and character check before searching. give me prompt

Show more
11:57 AM




You are a senior frontend engineer working on an existing project: a single-page company search over a CSV of 600 made-up Indian companies.

Current state (v4):
- Files: company-search.html (built output), src/app.js, src/style.css, build.py, companies.csv, README.md
- Vanilla HTML/CSS/JS, no framework, no dependencies; build.py inlines the CSV as JSON and writes company-search.html
- Search: typo-tolerant fuzzy matching (name, old name, company number), phonetic sounds-like fallback, state and status filters, empty state with tips
- Results: a 3D record-sleeve carousel with prev/next arrows, a now-playing caption and drag / keyboard navigation
- Every search result carries a score s (0 to 1) and the hit line is s >= 0.72

Task: add these seven features.

1. CIN decoder
   - Parse the company number: chars 1-6 industry code, chars 7-8 state code (UP = Uttar Pradesh, RJ = Rajasthan, TN = Tamil Nadu, KA = Karnataka, WB = West Bengal, MH = Maharashtra, GJ = Gujarat, TG = Telangana, KL = Kerala, DL = Delhi), chars 9-12 year, chars 13-15 PTC (private) or PLC (public).
   - Show the decoded parts under the now-playing caption as a small line: "UP · 2023 · PTC".

2. Why this matched
   - Under the caption, for the active result, show how the query matched: the query word, an arrow, the company word, the number of edits and the score as a percentage.
   - Example: "chandka → Chandika · 1 edit · 86%". Only show when the match is not exact.

3. Namesake compare
   - 132 names belong to 2 to 5 companies. On the active sleeve show "3 companies share this name".
   - Tapping it opens a small panel listing those companies side by side: state, status, CIN, year, paid-up capital.

4. Partial-match recovery
   - If no company matches every query word, drop the word that matched nothing and search the rest.
   - Show a note above the sleeves: "xyzabc ignored — no company has that word" and still show the remaining results.

5. Shareable search link
   - Put q, state and status in the URL hash (#q=chandka&state=Kerala&status=Active).
   - Read the hash on load and apply it; update it as the user types or filters; support the Back button.

6. Match score ring
   - Draw the 0 to 1 score as a small circular arc on the active sleeve.
   - Example: 0.93 for "chandka", 0.80 for "kilon".

7. Number format check
   - If the query looks like a company number (mostly uppercase letters and digits, length 10 or more) and is not 21 characters, say so before searching: "A company number is 21 characters — this one is 20."
   - Also flag characters outside A-Z and 0-9.

Rules:
- Do not change the existing search, scoring, filter, phonetic or empty-state logic.
- Keep the output one self-contained HTML file; edit src/style.css, src/app.js and the template in build.py, then run python3 build.py.
- Bump the footer stamp to v5 and add a short section for each feature to README.md.
- Keep it vanilla JS, no new libraries.

Check before you finish: "chandka textiles" shows the why-matched line; "kilon" shows 80%; a number missing one character shows the length warning; "chandika xyzabc" recovers and shows the note; the namesake panel opens for a repeated name; the hash link reopens the same search after a reload; no console errors at 360px and 1440px.





what are the benfits of CIN decoder

11:59 AM


The CIN decoder turns a string of 21 characters into free information — state, year and private vs public — with no lookup and no library.

Reads the number at a glance
UP · 2023 · PTC

The code already carries the state, the incorporation year and private vs public — no extra lookup.

Checks the data against itself
state code vs state column

All 600 rows match their state, year and type, so a mismatch would flag a bad record.

Tells namesakes apart
older, or private vs public

Same name twice: the number says which is older and which is a Limited company.

Validates a pasted number
21 characters, A-Z and 0-9

A length and character check catches a mistyped CIN before the search runs.

Makes parts searchable
UP 2023, PTC

The decoded pieces can feed the same search — the year is already a searchable token.

Zero cost, works offline
string slicing only

No API, no lookup table, no library — fits in the single HTML file.

One limit: the first five digits are an industry code in real CINs, but in this made-up data they are random (600 different codes for 600 rows), so the decoder should not claim an industry.






What are the limits of the CIN decoder

11:59 AM


The decoder reads the format, not the truth: in this data the industry code is random, only 10 state codes and 2 type codes exist, and nothing is checked against the registry.

Industry code means nothing
600 codes for 600 rows

The first five digits are random in this made-up data, so the decoder cannot name an industry.

Only 10 state codes
UP, RJ, TN, KA, WB, MH, GJ, TG, KL, DL

Real CINs use more (AP, HR, MP, OD, UK …); a code outside this list stays undecoded.

Only two type codes
PTC and PLC

Real numbers also use FTC, FLC, OPC and others — those are not mapped.

Ownership letter is always U
no listed company in the data

All 600 start with U, so the listed (L) case cannot be shown.

No validity check
well-formed is not real

It checks only 21 characters and A-Z / 0-9; a made-up number that fits the pattern decodes fine, and nothing is verified against the MCA registry.

Repeats the columns
state and year already exist

The decoder adds a cross-check, not new information.






Use this design reference from Kombai's gallery to guide what you build for me.

Name: Buddy

Type: Spline Greeting Robot animation

Page: https://kombai.com/gallery/inspirations/spline-greeting-robot/

Description: Embedded interactive Spline 3D scene — a mascot that greets the visitor. Trigger: cursor tracking; the character responds to pointer position. Motion: a rounded matte-black robot waves hello and turns to follow the cursor in live 3D, bobbing weightlessly with a glowing smile, headphone rings and chest ring. Structure: full-bleed Spline iframe edge-masked into a violet backdrop with rising bokeh orbs and a pulsing hover-shadow beneath the character, plus vignette and film grain. Best for: friendly first-impression heroes where a character should acknowledge the user.

Reference ID: kombai:add-skill:spline-greeting-robot

Instructions: Open the page URL to see the full design: live preview, palette, typography, and spec. Recreate its look and feel in my project: match the layout, color system, and type scale, adapting structure and content to my stack. If it's unclear where to apply it, ask me first. i want to use this ui for buttons

Show more
2:26 PM


Read https://kombai.com/gallery/inspirations/spline-greeting-robo…
Which buttons should get the Buddy look?

Use this design reference from Kombai's gallery to guide what you build for me. Name: Browser IDE Landing Page Type: Kombai Select Page: https://kombai.com/selects/designs/browser-ide-landing-page-2090500694398652481/ Description: A dark landing page for a browser-based coding environment. The hero says “Your browser should be your IDE” above a detailed product screenshot combining chat, file navigation, code, and review panels. Instructions: Open the page URL and look at the large image or video. That is the design. Ignore everything else on the page, such as the side panel, buttons, links and video controls. Recreate its look and feel in my project: match the layout, color system, and type scale, adapting structure and content to my stack. If it's unclear where to apply it, ask me first.

How much of the reference should the buttons take?

[No preference]

Searched the web · Ran code
Use this design reference from Kombai's gallery to guide what you build for me.

Name: Runbay

Type: Dashboard template

Page: https://kombai.com/gallery/inspirations/dashboards-web-5/

Description: DevOps service-monitoring dashboard for a cloud compute platform. Style: dark theme, near-black navy canvas, teal-green accents with amber and lavender chart lines, monospace IDs and log lines. Layout: three-pane — services sidebar, instance list column, wide detail panel. Components: CPU/memory/network line charts, status cards, instance table, error-badge tabs, live log tail, promo banner. Vibe: technical, vigilant — developer infrastructure ops.

Reference ID: kombai:import-screen:dashboards-web-5

Instructions: Open the page URL to see the full design: live preview, palette, typography, and spec. Recreate its look and feel in my project: match the layout, color system, and type scale, adapting structure and content to my stack. If it's unclear where to apply it, ask me first.

Show more
2:55 PM


Ran code · Managed files · Used 2 tools
The page is now a dark three-pane dashboard in the Runbay style — navy canvas, teal accents, monospace IDs — and the sleeve carousel is replaced by the dashboard's layout.

What changed

Top bar: brand, search box, status tabs with live counts (All 600 · Active 339 · Amalgamated 91 · Strike Off 85 · Under Liquidation 85), and a promo strip with example queries
Sidebar: the 10 states as a service list with counts for the current query
List column: rows with name, CIN in monospace, status dot + state, match %
Detail panel: status badge, CIN, four KPI cards (state, incorporated, paid-up, match), a bar chart of every company sharing the name, and a monospace match log (chandka → chandika 0.86 edit 1 · score 0.93 ≥ 0.72 → hit)
/ focuses search, ↑ ↓ move the selected company, tabs and states toggle
Checked at 1440 px and 390 px: "chandka textiles" → 5 rows and the detail panel, Active tab → 3 after filters, Kerala → the "none in your filters" empty state, "kilon" → 31, "xyzabc" → tips card, "a" → keep typing; no console errors.

Updated to v5: company-search.html, style.css, app.js, build.py, README.md, five previews, and the zip.