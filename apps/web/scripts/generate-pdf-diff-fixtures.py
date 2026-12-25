#!/usr/bin/env python3
"""
Generate 14 deterministic, real-world PDF diff test-case pairs across 7 generation pathways:
  - pdflatex (TeX)
  - xelatex (XeTeX + booktabs)
  - pandoc -> LaTeX PDF
  - pandoc -> DOCX -> LibreOffice PDF
  - google-chrome --headless --print-to-pdf (HTML/CSS & inline SVG)
  - python fpdf2 + Pillow (raster images embedded in PDF)
  - python pycairo + Pillow (image-only scanned PDF, zero text layer)
  - target/debug/ogun doc convert (Ogun's own Rust PDF generator)

Outputs:
  apps/web/src/test/fixtures/pdf-diff/<case-id>/{prev.pdf,ref.pdf}
  apps/web/src/test/fixtures/pdf-diff/manifest.json
"""

from __future__ import annotations

import json
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path
from typing import Any

import cairo
from fpdf import FPDF
from PIL import Image, ImageDraw

REPO_ROOT = Path(__file__).resolve().parents[3]
FIXTURES_DIR = REPO_ROOT / "apps" / "web" / "src" / "test" / "fixtures" / "pdf-diff"
OGUN_BIN = REPO_ROOT / "target" / "debug" / "ogun"


def run(cmd: list[str], cwd: Path | None = None, env: dict[str, str] | None = None) -> None:
    merged_env = os.environ.copy()
    if env:
        merged_env.update(env)
    proc = subprocess.run(
        cmd,
        cwd=str(cwd) if cwd else None,
        env=merged_env,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
    )
    if proc.returncode != 0:
        raise RuntimeError(
            f"Command failed ({proc.returncode}): {' '.join(cmd)}\n"
            f"STDOUT:\n{proc.stdout[-1500:]}\nSTDERR:\n{proc.stderr[-1500:]}"
        )


def build_tex_pdf(engine: str, tex_source: str, out_pdf: Path, workdir: Path, stem: str) -> None:
    tex_path = workdir / f"{stem}.tex"
    tex_path.write_text(tex_source, encoding="utf-8")
    run([engine, "-interaction=nonstopmode", "-halt-on-error", tex_path.name], cwd=workdir)
    shutil.copy2(workdir / f"{stem}.pdf", out_pdf)


def build_pandoc_pdf(md_source: str, out_pdf: Path, workdir: Path, stem: str) -> None:
    md_path = workdir / f"{stem}.md"
    md_path.write_text(md_source, encoding="utf-8")
    run(
        [
            "pandoc",
            str(md_path),
            "-o",
            str(out_pdf),
            "--pdf-engine=pdflatex",
            "-V",
            "geometry:margin=1in",
            "-V",
            "colorlinks=true",
        ],
        cwd=workdir,
    )


def build_docx_libreoffice_pdf(md_source: str, out_pdf: Path, workdir: Path, stem: str) -> None:
    md_path = workdir / f"{stem}.md"
    docx_path = workdir / f"{stem}.docx"
    profile_dir = workdir / f"lo-profile-{stem}"
    profile_dir.mkdir(parents=True, exist_ok=True)
    md_path.write_text(md_source, encoding="utf-8")
    run(["pandoc", str(md_path), "-o", str(docx_path)], cwd=workdir)
    run(
        [
            "libreoffice",
            "--headless",
            f"-env:UserInstallation=file://{profile_dir}",
            "--convert-to",
            "pdf",
            "--outdir",
            str(workdir),
            str(docx_path),
        ],
        cwd=workdir,
    )
    shutil.copy2(workdir / f"{stem}.pdf", out_pdf)


def build_chrome_pdf(html_source: str, out_pdf: Path, workdir: Path, stem: str) -> None:
    html_path = workdir / f"{stem}.html"
    html_path.write_text(html_source, encoding="utf-8")
    run(
        [
            "google-chrome",
            "--headless=new",
            "--disable-gpu",
            "--no-sandbox",
            "--no-pdf-header-footer",
            f"--print-to-pdf={out_pdf}",
            f"file://{html_path}",
        ],
        cwd=workdir,
    )


def build_fpdf_image_pdf(
    title: str,
    caption: str,
    body_paragraphs: list[str],
    images: list[tuple[Path, float, float]],  # (path, w_mm, h_mm)
    out_pdf: Path,
) -> None:
    pdf = FPDF(orientation="P", unit="mm", format="A4")
    pdf.set_auto_page_break(auto=True, margin=15)
    pdf.add_page()
    pdf.set_font("Helvetica", "B", 16)
    pdf.cell(0, 10, title, new_x="LMARGIN", new_y="NEXT")
    pdf.ln(2)
    pdf.set_font("Helvetica", "", 11)
    for para in body_paragraphs:
        pdf.multi_cell(0, 6, para)
        pdf.ln(3)
    for img_path, w_mm, h_mm in images:
        pdf.image(str(img_path), x=20, w=w_mm, h=h_mm)
        pdf.ln(4)
    pdf.set_font("Helvetica", "I", 10)
    pdf.multi_cell(0, 5, caption)
    pdf.output(str(out_pdf))


def make_diagram_png(path: Path, badge_text: str, badge_color: tuple[int, int, int]) -> None:
    img = Image.new("RGB", (600, 260), (248, 250, 252))
    draw = ImageDraw.Draw(img)
    # Border and static architecture boxes
    draw.rectangle([4, 4, 595, 255], outline=(148, 163, 184), width=3)
    draw.rounded_rectangle([35, 85, 175, 175], radius=12, fill=(219, 234, 254), outline=(37, 99, 235), width=3)
    draw.rounded_rectangle([230, 85, 370, 175], radius=12, fill=(220, 252, 231), outline=(22, 163, 74), width=3)
    draw.rounded_rectangle([425, 85, 565, 175], radius=12, fill=(241, 245, 249), outline=(71, 85, 105), width=3)
    draw.line([175, 130, 230, 130], fill=(71, 85, 105), width=4)
    draw.line([370, 130, 425, 130], fill=(71, 85, 105), width=4)
    draw.text((70, 122), "INPUT", fill=(30, 58, 138))
    draw.text((262, 122), "ENGINE", fill=(20, 83, 45))
    draw.text((462, 122), "OUTPUT", fill=(30, 41, 59))
    # Corner callout badge (only region modified in case 10)
    draw.rounded_rectangle([440, 18, 578, 56], radius=8, fill=badge_color)
    draw.text((465, 30), badge_text, fill=(255, 255, 255))
    img.save(path, format="PNG")


def make_secondary_figure_png(path: Path) -> None:
    img = Image.new("RGB", (600, 150), (255, 251, 235))
    draw = ImageDraw.Draw(img)
    draw.rectangle([3, 3, 596, 146], outline=(217, 119, 6), width=3)
    for i in range(6):
        x = 40 + i * 90
        draw.rectangle([x, 45, x + 55, 115], fill=(245, 158, 11), outline=(180, 83, 9), width=2)
    draw.text((210, 16), "NEW INSERTED BANNER FIGURE", fill=(146, 64, 14))
    img.save(path, format="PNG")


def make_scanned_pdf(path: Path, is_ref: bool, workdir: Path, stem: str) -> None:
    """Create an image-only PDF (zero text layer) simulating a scanned document."""
    w, h = 800, 1040
    surface = cairo.ImageSurface(cairo.FORMAT_RGB24, w, h)
    ctx = cairo.Context(surface)
    ctx.set_source_rgb(0.99, 0.99, 0.985)
    ctx.paint()

    # Tiny offset on ref simulates real scanner drift (2px right, 2px down)
    if is_ref:
        ctx.translate(2, 2)

    ctx.select_font_face("Sans", cairo.FONT_SLANT_NORMAL, cairo.FONT_WEIGHT_BOLD)
    ctx.set_font_size(28)
    ctx.set_source_rgb(0.1, 0.12, 0.15)
    ctx.move_to(60, 90)
    ctx.show_text("Scanned Inspection Record")

    ctx.select_font_face("Sans", cairo.FONT_SLANT_NORMAL, cairo.FONT_WEIGHT_NORMAL)
    ctx.set_font_size(18)
    lines = [
        "Facility: North Warehouse Bay 4",
        "Inspector: M. Alvarez",
        "Date: 2026-12-10",
        "Pressure Valve Check: Nominal",
        "Electrical Panel Check: Nominal",
        "Emergency Lighting Test: Nominal",
        "Fire Extinguisher Seal: Verified",
    ]
    y = 165
    for line in lines:
        ctx.move_to(60, y)
        ctx.show_text(line)
        y += 42

    # Unchanged lower table box
    ctx.set_source_rgb(0.35, 0.38, 0.42)
    ctx.set_line_width(2)
    ctx.rectangle(60, 500, 680, 180)
    ctx.stroke()
    ctx.move_to(60, 560)
    ctx.line_to(740, 560)
    ctx.move_to(60, 620)
    ctx.line_to(740, 620)
    ctx.stroke()
    ctx.set_source_rgb(0.12, 0.14, 0.17)
    ctx.move_to(80, 540)
    ctx.show_text("Section A: Structural integrity verified")
    ctx.move_to(80, 600)
    ctx.show_text("Section B: Ventilation flow within spec")
    ctx.move_to(80, 660)
    ctx.show_text("Section C: Loading dock sensors active")

    if is_ref:
        # Localized added stamp box in top-right corner
        ctx.set_source_rgb(0.09, 0.55, 0.28)
        ctx.set_line_width(4)
        ctx.rectangle(530, 140, 210, 68)
        ctx.stroke()
        ctx.select_font_face("Sans", cairo.FONT_SLANT_NORMAL, cairo.FONT_WEIGHT_BOLD)
        ctx.set_font_size(24)
        ctx.move_to(565, 183)
        ctx.show_text("VERIFIED")

        # Small added note near bottom
        ctx.select_font_face("Sans", cairo.FONT_SLANT_NORMAL, cairo.FONT_WEIGHT_NORMAL)
        ctx.set_font_size(18)
        ctx.set_source_rgb(0.1, 0.12, 0.15)
        ctx.move_to(60, 760)
        ctx.show_text("Follow-up note: Replacement gasket installed.")

    png_path = workdir / f"{stem}.png"
    surface.write_to_png(str(png_path))
    img = Image.open(png_path).convert("RGB")
    img.save(path, format="PDF", resolution=96.0)


def build_ogun_pdf(md_source: str, out_pdf: Path, workdir: Path, stem: str) -> str:
    md_path = workdir / f"{stem}.md"
    md_path.write_text(md_source, encoding="utf-8")
    if OGUN_BIN.exists():
        run([str(OGUN_BIN), "doc", "convert", str(md_path), "--from", "md", "--to", "pdf", "-o", str(out_pdf)], cwd=workdir)
        return "ogun-doc"
    # Fallback only if binary wasn't built
    build_pandoc_pdf(md_source, out_pdf, workdir, stem)
    return "pandoc-fallback"


def main() -> None:
    if FIXTURES_DIR.exists():
        shutil.rmtree(FIXTURES_DIR)
    FIXTURES_DIR.mkdir(parents=True, exist_ok=True)

    manifest: list[dict[str, Any]] = []

    def case_dir(case_id: str) -> Path:
        d = FIXTURES_DIR / case_id
        d.mkdir(parents=True, exist_ok=True)
        return d

    with tempfile.TemporaryDirectory(prefix="ogun-pdf-diff-gen-") as tmp:
        wd = Path(tmp)

        # ── 1. pdflatex: single word replace + short phrase insert causing full reflow ──
        cid = "01-tex-single-word-reflow"
        d = case_dir(cid)
        tex_prev = r"""\documentclass[11pt]{article}
\usepackage[margin=1in]{geometry}
\pagestyle{empty}
\begin{document}
\section*{Quarterly Architecture Memo}
This preliminary report summarizes the performance evaluation of the local document pipeline across
desktop and mobile platforms. All measurements were collected under deterministic workloads using
offline assets without external network access, ensuring reproducible timings across builds.

The storage subsystem maintains predictable read latency across repeated executions. Caching
intermediate artifacts inside the application sandbox reduces startup overhead and keeps memory
utilization bounded even on constrained mobile hardware.

In the next quarter, engineering teams will prioritize incremental indexing, stricter regression
benchmarks, and automated visual validation across all supported rendering backends.
\end{document}
"""
        tex_ref = tex_prev.replace(
            "This preliminary report summarizes",
            "This finalized and independently verified report summarizes",
        )
        build_tex_pdf("pdflatex", tex_prev, d / "prev.pdf", wd, f"{cid}-prev")
        build_tex_pdf("pdflatex", tex_ref, d / "ref.pdf", wd, f"{cid}-ref")
        manifest.append({
            "id": cid,
            "pathway": "pdflatex",
            "category": "text-reflow",
            "expectStatus": "changed",
            "expectedStrategy": "hybrid",
            "maxChangePercent": 5.0,
            "expectedChangedTexts": ["finalized", "independently", "verified"],
            "unchangedAnchorTexts": ["storage", "subsystem", "predictable", "incremental", "benchmarks"],
        })

        # ── 2. pdflatex: new numbered section inserted pushing sections 2 & 3 downward ──
        cid = "02-tex-section-inserted"
        d = case_dir(cid)
        tex_sec_prev = r"""\documentclass[11pt]{article}
\usepackage[margin=1in]{geometry}
\pagestyle{empty}
\begin{document}
\section{Overview}
The system processes user documents entirely on the local device without remote servers or
telemetry endpoints. Every transformation is reproducible across Linux, macOS, and Windows.

\section{Performance Targets}
Startup stays under one second on modern hardware and common document operations complete
interactively with bounded memory overhead.

\section{Maintenance Plan}
Routine dependency audits and regression test runs execute on every pull request to keep
cross-platform builds healthy and predictable.
\end{document}
"""
        tex_sec_ref = tex_sec_prev.replace(
            r"\section{Performance Targets}",
            r"""\section{Data Governance}
All temporary buffers remain strictly inside the local application sandbox and are purged as soon
as processing completes.

\section{Performance Targets}""",
        )
        build_tex_pdf("pdflatex", tex_sec_prev, d / "prev.pdf", wd, f"{cid}-prev")
        build_tex_pdf("pdflatex", tex_sec_ref, d / "ref.pdf", wd, f"{cid}-ref")
        manifest.append({
            "id": cid,
            "pathway": "pdflatex",
            "category": "section-insert",
            "expectStatus": "changed",
            "expectedStrategy": "hybrid",
            "maxChangePercent": 8.0,
            "expectedChangedTexts": ["Governance", "temporary", "sandbox"],
            "unchangedAnchorTexts": ["Startup", "hardware", "Maintenance", "dependency", "audits"],
        })

        # ── 3. xelatex + booktabs: 6x4 table with 2 numeric cells edited ──
        cid = "03-tex-table-cell-edit"
        d = case_dir(cid)
        tex_tbl_prev = r"""\documentclass[11pt]{article}
\usepackage[margin=1in]{geometry}
\usepackage{booktabs}
\pagestyle{empty}
\begin{document}
\section*{Annual Operating Summary}
Below are the audited quarterly figures reported across all four business units.

\vspace{1em}
\begin{tabular}{lrrr}
\toprule
Department & Revenue (\$k) & Costs (\$k) & Efficiency \\
\midrule
Engineering & 3,420 & 1,810 & 91.5\% \\
Operations  & 2,150 & 1,240 & 88.0\% \\
Research    & 1,980 & 1,105 & 94.2\% \\
Support     & 1,410 & 820   & 90.1\% \\
Logistics   & 2,670 & 1,590 & 86.7\% \\
Training    & 940   & 495   & 93.4\% \\
\bottomrule
\end{tabular}

\vspace{1em}
All totals were verified against ledger statements before final publication.
\end{document}
"""
        tex_tbl_ref = tex_tbl_prev.replace("1,240", "1,480").replace("94.2\\%", "97.8\\%")
        build_tex_pdf("xelatex", tex_tbl_prev, d / "prev.pdf", wd, f"{cid}-prev")
        build_tex_pdf("xelatex", tex_tbl_ref, d / "ref.pdf", wd, f"{cid}-ref")
        manifest.append({
            "id": cid,
            "pathway": "xelatex",
            "category": "table-cell-edit",
            "expectStatus": "changed",
            "expectedStrategy": "hybrid",
            "maxChangePercent": 3.5,
            "expectedChangedTexts": ["1,480", "97.8%"],
            "unchangedAnchorTexts": ["Engineering", "3,420", "Support", "Logistics", "Training", "ledger"],
        })

        # ── 4. pandoc -> LaTeX PDF: table row inserted + bullet item added ──
        cid = "04-pandoc-table-row-added"
        d = case_dir(cid)
        md_tbl_prev = """# Service Inventory

Overview of currently deployed local processing modules.

| Module | Version | Latency | Status |
| :--- | :--- | ---: | :--- |
| Parser | v1.8 | 12ms | Active |
| Renderer | v2.1 | 28ms | Active |
| Archiver | v1.4 | 15ms | Active |
| Signer | v1.2 | 19ms | Active |

## Release Notes

- Reduced peak memory allocation during large batch jobs.
- Added automated regression checks for desktop packaging.
"""
        md_tbl_ref = md_tbl_prev.replace(
            "| Renderer | v2.1 | 28ms | Active |\n",
            "| Renderer | v2.1 | 28ms | Active |\n| Analytics | v2.4 | 18ms | Active |\n",
        ).replace(
            "- Added automated regression checks for desktop packaging.\n",
            "- Added automated regression checks for desktop packaging.\n- Improved cache invalidation after minor upgrades.\n",
        )
        build_pandoc_pdf(md_tbl_prev, d / "prev.pdf", wd, f"{cid}-prev")
        build_pandoc_pdf(md_tbl_ref, d / "ref.pdf", wd, f"{cid}-ref")
        manifest.append({
            "id": cid,
            "pathway": "pandoc",
            "category": "table-row-added",
            "expectStatus": "changed",
            "expectedStrategy": "hybrid",
            "maxChangePercent": 8.0,
            "expectedChangedTexts": ["Analytics", "v2.4", "18ms", "invalidation"],
            "unchangedAnchorTexts": ["Parser", "Renderer", "Archiver", "Signer", "memory"],
        })

        # ── 5. pandoc -> LaTeX PDF: fenced code line edited + subsection added ──
        cid = "05-pandoc-sections-code"
        d = case_dir(cid)
        md_code_prev = """# Worker Configuration Guide

This document defines default worker parameters for offline execution.

## Runtime Options

```python
def create_pool(size=4):
    return WorkerPool(
        workers=size,
        timeout=30,
        retries=2,
    )
```

## Error Handling

Transient decoding failures trigger a bounded retry before surfacing a structured error message
to the user interface.
"""
        md_code_ref = md_code_prev.replace(
            "timeout=30,", "timeout=60,"
        ).replace(
            "## Error Handling",
            "### Backpressure\n\nQueue depth is capped at sixteen pending jobs per worker.\n\n## Error Handling",
        )
        build_pandoc_pdf(md_code_prev, d / "prev.pdf", wd, f"{cid}-prev")
        build_pandoc_pdf(md_code_ref, d / "ref.pdf", wd, f"{cid}-ref")
        manifest.append({
            "id": cid,
            "pathway": "pandoc",
            "category": "code-and-subsection",
            "expectStatus": "changed",
            "expectedStrategy": "hybrid",
            "maxChangePercent": 8.0,
            "expectedChangedTexts": ["60", "Backpressure", "sixteen"],
            "unchangedAnchorTexts": ["create_pool", "retries=2", "Transient", "structured"],
        })

        # ── 6. pandoc -> DOCX -> LibreOffice PDF: contract edits + sentence inserted ──
        cid = "06-docx-libreoffice-contract"
        d = case_dir(cid)
        md_doc_prev = """# Consulting Services Agreement

## 1. Effective Date

This agreement commences on January 15, 2026 and remains valid for twelve consecutive months.

## 2. Compensation

Client agrees to pay a monthly retainer fee of $4,500 due on the fifth business day of each month.

## 3. Confidentiality

Both parties agree to keep all technical specifications and source code strictly confidential
during the term of the agreement.

## 4. Termination

Either party may terminate this agreement with thirty days of written notice delivered via email.
"""
        md_doc_ref = md_doc_prev.replace(
            "January 15, 2026", "February 1, 2026"
        ).replace(
            "$4,500", "$5,250"
        ).replace(
            "during the term of the agreement.",
            "during the term of the agreement. Obligations survive for three additional years.",
        )
        build_docx_libreoffice_pdf(md_doc_prev, d / "prev.pdf", wd, f"{cid}-prev")
        build_docx_libreoffice_pdf(md_doc_ref, d / "ref.pdf", wd, f"{cid}-ref")
        manifest.append({
            "id": cid,
            "pathway": "docx-libreoffice",
            "category": "contract-edits",
            "expectStatus": "changed",
            "expectedStrategy": "hybrid",
            "maxChangePercent": 6.0,
            "expectedChangedTexts": ["February", "$5,250", "survive"],
            "unchangedAnchorTexts": ["retainer", "Confidentiality", "Termination", "thirty"],
        })

        # ── 7. pandoc -> DOCX -> LibreOffice PDF: table row added + status updated ──
        cid = "07-docx-libreoffice-table-list"
        d = case_dir(cid)
        md_lo_tbl_prev = """# Project Schedule

| Phase | Owner | Target Date | Status |
| :--- | :--- | :--- | :--- |
| Discovery | Elena | 2026-02-10 | Complete |
| Prototype | Marcus | 2026-03-05 | Pending |
| Field Test | Priya | 2026-04-20 | Scheduled |

## Action Items

1. Finalize interface specifications.
2. Confirm offline storage budget.
3. Publish internal QA checklist.
"""
        md_lo_tbl_ref = md_lo_tbl_prev.replace(
            "| Prototype | Marcus | 2026-03-05 | Pending |",
            "| Prototype | Marcus | 2026-03-05 | Approved |",
        ).replace(
            "| Field Test | Priya | 2026-04-20 | Scheduled |\n",
            "| Field Test | Priya | 2026-04-20 | Scheduled |\n| Launch | Daniel | 2026-05-15 | Planned |\n",
        )
        build_docx_libreoffice_pdf(md_lo_tbl_prev, d / "prev.pdf", wd, f"{cid}-prev")
        build_docx_libreoffice_pdf(md_lo_tbl_ref, d / "ref.pdf", wd, f"{cid}-ref")
        manifest.append({
            "id": cid,
            "pathway": "docx-libreoffice",
            "category": "table-row-and-cell",
            "expectStatus": "changed",
            "expectedStrategy": "hybrid",
            "maxChangePercent": 8.0,
            "expectedChangedTexts": ["Approved", "Launch", "Daniel"],
            "unchangedAnchorTexts": ["Discovery", "Elena", "Priya", "storage", "checklist"],
        })

        # ── 8. Chrome HTML->PDF: banner inserted + KPI edited + table cell edited ──
        cid = "08-chrome-html-dashboard"
        d = case_dir(cid)
        def dashboard_html(is_ref: bool) -> str:
            banner = (
                '<div class="banner">Notice: Regional failover rehearsal scheduled for Friday.</div>'
                if is_ref else ""
            )
            kpi_val = "51.3%" if is_ref else "42.8%"
            region = "eu-west" if is_ref else "us-east"
            return f"""<!doctype html>
<html>
<head><meta charset="utf-8"><style>
  body {{ font-family: Arial, sans-serif; margin: 40px; color: #18181b; }}
  h1 {{ font-size: 22px; margin-bottom: 12px; }}
  .banner {{ background: #fef3c7; border: 1px solid #d97706; padding: 10px 14px; border-radius: 6px; margin-bottom: 16px; font-size: 13px; }}
  .cards {{ display: flex; gap: 14px; margin-bottom: 24px; }}
  .card {{ flex: 1; border: 1px solid #d4d4d8; border-radius: 8px; padding: 14px; background: #fafafa; }}
  .label {{ font-size: 11px; color: #71717a; text-transform: uppercase; }}
  .value {{ font-size: 24px; font-weight: bold; margin-top: 4px; }}
  table {{ width: 100%; border-collapse: collapse; font-size: 13px; }}
  th, td {{ border-bottom: 1px solid #e4e4e7; text-align: left; padding: 8px 10px; }}
  th {{ background: #f4f4f5; }}
</style></head>
<body>
  <h1>Weekly Operations Report</h1>
  {banner}
  <div class="cards">
    <div class="card"><div class="label">Uptime</div><div class="value">99.94%</div></div>
    <div class="card"><div class="label">Cache Hit</div><div class="value">{kpi_val}</div></div>
    <div class="card"><div class="label">Errors</div><div class="value">12</div></div>
  </div>
  <table>
    <thead><tr><th>Service</th><th>Region</th><th>P95</th><th>Owner</th></tr></thead>
    <tbody>
      <tr><td>Auth Gateway</td><td>us-west</td><td>34ms</td><td>Team A</td></tr>
      <tr><td>Document Core</td><td>{region}</td><td>61ms</td><td>Team B</td></tr>
      <tr><td>Search Index</td><td>ap-south</td><td>22ms</td><td>Team C</td></tr>
    </tbody>
  </table>
  <p style="margin-top:20px;font-size:12px;color:#52525b;">Generated automatically for internal review.</p>
</body></html>"""
        build_chrome_pdf(dashboard_html(False), d / "prev.pdf", wd, f"{cid}-prev")
        build_chrome_pdf(dashboard_html(True), d / "ref.pdf", wd, f"{cid}-ref")
        manifest.append({
            "id": cid,
            "pathway": "chrome-html",
            "category": "html-dashboard-shift",
            "expectStatus": "changed",
            "expectedStrategy": "hybrid",
            "maxChangePercent": 12.0,
            "expectedChangedTexts": ["failover", "51.3%", "eu-west"],
            "unchangedAnchorTexts": ["99.94%", "Auth", "Search", "internal"],
        })

        # ── 9. Chrome HTML->PDF + inline SVG chart: paragraph reflow shifts chart + 1 bar taller ──
        cid = "09-chrome-html-svg-chart"
        d = case_dir(cid)
        def chart_html(is_ref: bool) -> str:
            extra = (
                " Additional validation runs were added during the final sprint to confirm consistent latency across all regional nodes and mobile devices."
                if is_ref else ""
            )
            mar_h = 140 if is_ref else 70
            mar_y = 180 - mar_h
            return f"""<!doctype html>
<html>
<head><meta charset="utf-8"><style>
  body {{ font-family: Arial, sans-serif; margin: 44px; color: #18181b; }}
  h1 {{ font-size: 20px; }}
  p {{ font-size: 13px; line-height: 1.5; max-width: 620px; }}
  svg {{ margin-top: 20px; display: block; }}
</style></head>
<body>
  <h1>Monthly Throughput</h1>
  <p>The chart below tracks total offline document conversions processed each month across supported platforms.{extra}</p>
  <svg width="520" height="220" viewBox="0 0 520 220" xmlns="http://www.w3.org/2000/svg">
    <rect x="0" y="0" width="520" height="220" fill="#f8fafc" stroke="#cbd5e1" stroke-width="2"/>
    <rect x="45" y="100" width="60" height="80" fill="#3b82f6"/>
    <rect x="135" y="80" width="60" height="100" fill="#3b82f6"/>
    <rect x="225" y="{mar_y}" width="60" height="{mar_h}" fill="#3b82f6"/>
    <rect x="315" y="95" width="60" height="85" fill="#3b82f6"/>
    <rect x="405" y="115" width="60" height="65" fill="#3b82f6"/>
  </svg>
  <p style="margin-top:16px;font-size:12px;color:#52525b;">Figure 1: Completed local jobs per month (January through May).</p>
</body></html>"""
        build_chrome_pdf(chart_html(False), d / "prev.pdf", wd, f"{cid}-prev")
        build_chrome_pdf(chart_html(True), d / "ref.pdf", wd, f"{cid}-ref")
        manifest.append({
            "id": cid,
            "pathway": "chrome-html-svg",
            "category": "shifted-svg-chart-1-bar",
            "expectStatus": "changed",
            "expectedStrategy": "hybrid",
            "maxChangePercent": 10.0,
            "expectedChangedTexts": ["validation", "sprint"],
            "unchangedAnchorTexts": ["Throughput", "Figure", "January"],
        })

        # ── 10. fpdf2 + PIL: raster diagram with 1 corner badge edited + 1 caption word ──
        cid = "10-fpdf-image-badge-edit"
        d = case_dir(cid)
        diag_prev = wd / "diag-prev.png"
        diag_ref = wd / "diag-ref.png"
        make_diagram_png(diag_prev, "DRAFT", (217, 119, 6))
        make_diagram_png(diag_ref, "FINAL", (22, 163, 74))
        build_fpdf_image_pdf(
            "Pipeline Architecture",
            "Figure 1: Draft architecture diagram reviewed by platform engineering.",
            ["The diagram below depicts the offline processing flow used inside the application."],
            [(diag_prev, 160, 69)],
            d / "prev.pdf",
        )
        build_fpdf_image_pdf(
            "Pipeline Architecture",
            "Figure 1: Approved architecture diagram reviewed by platform engineering.",
            ["The diagram below depicts the offline processing flow used inside the application."],
            [(diag_ref, 160, 69)],
            d / "ref.pdf",
        )
        manifest.append({
            "id": cid,
            "pathway": "fpdf2-pil",
            "category": "raster-image-subregion",
            "expectStatus": "changed",
            "expectedStrategy": "hybrid",
            "maxChangePercent": 6.0,
            "expectedChangedTexts": ["Approved"],
            "unchangedAnchorTexts": ["Pipeline", "Architecture", "platform"],
        })

        # ── 11. fpdf2 + PIL: brand-new figure inserted above pushing unchanged diagram down ──
        cid = "11-fpdf-new-image-shift"
        d = case_dir(cid)
        banner_fig = wd / "banner-fig.png"
        make_secondary_figure_png(banner_fig)
        build_fpdf_image_pdf(
            "System Overview",
            "End of technical overview section.",
            ["Standard offline processing modules operate strictly inside the local device sandbox."],
            [(diag_prev, 160, 69)],
            d / "prev.pdf",
        )
        build_fpdf_image_pdf(
            "System Overview",
            "End of technical overview section.",
            ["Standard offline processing modules operate strictly inside the local device sandbox."],
            [(banner_fig, 160, 40), (diag_prev, 160, 69)],
            d / "ref.pdf",
        )
        manifest.append({
            "id": cid,
            "pathway": "fpdf2-pil",
            "category": "new-image-shifts-old",
            "expectStatus": "changed",
            "expectedStrategy": "hybrid",
            "maxChangePercent": 20.0,
            "expectedChangedTexts": [],
            "unchangedAnchorTexts": ["System", "Overview", "sandbox", "End"],
            # Old diagram shifted down ~44mm must NOT be highlighted!
            "checkBottomDiagramClean": True,
        })

        # ── 12. pycairo + PIL: scanned image-only PDF (zero text layer) + 2px scan drift ──
        cid = "12-cairo-scanned-no-text"
        d = case_dir(cid)
        make_scanned_pdf(d / "prev.pdf", False, wd, f"{cid}-prev")
        make_scanned_pdf(d / "ref.pdf", True, wd, f"{cid}-ref")
        manifest.append({
            "id": cid,
            "pathway": "cairo-scanned",
            "category": "scanned-no-text",
            "expectStatus": "changed",
            "expectedStrategy": "visual",
            "maxChangePercent": 6.0,
            "expectedChangedTexts": [],
            "unchangedAnchorTexts": [],
        })

        # ── 13. ogun doc convert: 100% identical pair ──
        cid = "13-ogun-doc-identical"
        d = case_dir(cid)
        md_ogun_base = """# Offline Release Notes

This document summarizes key updates delivered in the current local build.

- Improved worker startup latency across mobile platforms.
- Added automated validation checks for PDF exports.
- Preserved zero-network execution across all tools.
"""
        pw13 = build_ogun_pdf(md_ogun_base, d / "prev.pdf", wd, f"{cid}-prev")
        shutil.copy2(d / "prev.pdf", d / "ref.pdf")
        manifest.append({
            "id": cid,
            "pathway": pw13,
            "category": "identical",
            "expectStatus": "identical",
            "expectedStrategy": "hybrid",
            "maxChangePercent": 0.0,
            "expectedChangedTexts": [],
            "unchangedAnchorTexts": ["Offline", "Release", "validation"],
        })

        # ── 14. ogun doc convert: small edit + added bullet ──
        cid = "14-ogun-doc-small-edit"
        d = case_dir(cid)
        md_ogun_ref = md_ogun_base.replace(
            "current local build.", "verified release build."
        ) + "- Reduced peak memory overhead during diffing.\n"
        pw14 = build_ogun_pdf(md_ogun_base, d / "prev.pdf", wd, f"{cid}-prev")
        build_ogun_pdf(md_ogun_ref, d / "ref.pdf", wd, f"{cid}-ref")
        manifest.append({
            "id": cid,
            "pathway": pw14,
            "category": "small-edit",
            "expectStatus": "changed",
            "expectedStrategy": "hybrid",
            "maxChangePercent": 8.0,
            "expectedChangedTexts": ["verified", "memory"],
            "unchangedAnchorTexts": ["Improved", "latency", "Preserved"],
        })

    (FIXTURES_DIR / "manifest.json").write_text(
        json.dumps(manifest, indent=2) + "\n", encoding="utf-8"
    )

    total_bytes = sum(p.stat().st_size for p in FIXTURES_DIR.rglob("*.pdf"))
    print(f"Generated {len(manifest)} PDF diff pairs ({total_bytes / 1024:.1f} KiB total) in {FIXTURES_DIR}")
    for entry in manifest:
        p = (FIXTURES_DIR / entry["id"] / "prev.pdf").stat().st_size
        r = (FIXTURES_DIR / entry["id"] / "ref.pdf").stat().st_size
        print(f"  - {entry['id']:30s} ({entry['pathway']:16s}) prev={p:6d}B ref={r:6d}B")


if __name__ == "__main__":
    main()
