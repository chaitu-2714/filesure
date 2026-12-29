"""Build a single self-contained HTML file (company-search.html) from source files."""

from __future__ import annotations

import csv
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent
TEMPLATE_PATH = ROOT / "index.html"
CSS_PATH = ROOT / "src" / "style.css"
OUTPUT_PATH = ROOT / "company-search.html"

JS_MODULES = [
    ROOT / "src" / "csv.js",
    ROOT / "src" / "format.js",
    ROOT / "src" / "cin.js",
    ROOT / "src" / "search.js",
    ROOT / "src" / "analytics.js",
    ROOT / "src" / "book-carousel.js",
    ROOT / "src" / "app.js",
]


def locate_csv() -> Path:
    for candidate in (ROOT / "data" / "companies.csv", ROOT / "companies.csv"):
        if candidate.exists():
            return candidate
    raise FileNotFoundError("Could not find data/companies.csv or companies.csv")


def load_companies(csv_path: Path) -> list[dict[str, object]]:
    rows: list[dict[str, object]] = []
    with csv_path.open("r", encoding="utf-8", newline="") as handle:
        reader = csv.DictReader(handle)
        for raw in reader:
            record: dict[str, object] = {}
            for key, value in raw.items():
                clean_key = (key or "").strip()
                clean_val = (value or "").strip()
                if clean_key == "paid_up_capital_inr":
                    record[clean_key] = int(clean_val) if clean_val else 0
                else:
                    record[clean_key] = clean_val
            rows.append(record)
    return rows


def strip_module_syntax(source: str) -> str:
    no_imports = re.sub(
        r'^import\s+[\s\S]*?\s+from\s+[\'"][^\'"]+[\'"];?\s*$',
        "",
        source,
        flags=re.MULTILINE,
    )
    no_exports = re.sub(r"^export\s+", "", no_imports, flags=re.MULTILINE)
    return no_exports.strip()


def build() -> None:
    template = TEMPLATE_PATH.read_text(encoding="utf-8")
    css = CSS_PATH.read_text(encoding="utf-8")
    companies = load_companies(locate_csv())

    bundled_parts = [
        f"// --- {path.name} ---\n{strip_module_syntax(path.read_text(encoding='utf-8'))}"
        for path in JS_MODULES
    ]
    bundled_js = "(function () {\n'use strict';\n\n" + "\n\n".join(bundled_parts) + "\n})();"
    safe_bundled_js = bundled_js.replace("</script>", "<\\/script>")

    json_payload = json.dumps(companies, ensure_ascii=False, separators=(",", ":"))
    safe_json = json_payload.replace("</", "<\\/")

    style_link = '<link rel="stylesheet" href="./src/style.css" />'
    script_tag = '<script type="module" src="./src/app.js"></script>'

    if style_link not in template:
        raise ValueError(f"Expected {style_link!r} in index.html template")
    if script_tag not in template:
        raise ValueError(f"Expected {script_tag!r} in index.html template")

    output = template.replace(style_link, f"<style>\n{css}\n</style>", 1)
    inline_scripts = (
        f"<script>\nwindow.__COMPANIES_DATA__ = {safe_json};\n</script>\n"
        f"<script>\n{safe_bundled_js}\n</script>"
    )
    output = output.replace(script_tag, inline_scripts, 1)

    OUTPUT_PATH.write_text(output, encoding="utf-8")
    print(f"Built {OUTPUT_PATH.name} ({len(companies)} companies, {OUTPUT_PATH.stat().st_size:,} bytes)")


if __name__ == "__main__":
    build()
