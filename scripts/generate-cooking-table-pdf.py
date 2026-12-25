#!/usr/bin/env python3
"""Régénère public/tableau-temps-cuisson-air-fryer.pdf à partir des recettes publiées.

Source unique de vérité : les fichiers de src/content/recipes/ dont la
`pubDate` est arrivée (même règle que `getPublishedRecipes()` dans
src/lib/site.ts). Le nom affiché suit la même dérivation que la page
/tableau-temps-cuisson-air-fryer/ (titre coupé à « au air fryer », « à l… », « : »).

Usage : python3 scripts/generate-cooking-table-pdf.py
Dépendance : reportlab (pip install reportlab).
"""
import re
import sys
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RECIPES_DIR = ROOT / "src" / "content" / "recipes"
OUTPUT = ROOT / "public" / "tableau-temps-cuisson-air-fryer.pdf"

# Libellés affichés, alignés sur CATEGORIES dans src/lib/site.ts.
CATEGORY_LABELS = {
    "Apéro": "Apéro",
    "Volaille": "Volailles",
    "Charcuterie": "Charcuterie",
    "Legume": "Légumes",
    "Viande": "Viandes",
    "Dessert": "Desserts",
    "Surgelé": "Surgelés",
    "Poisson": "Poissons",
    "Plat": "Plats",
    "Accompagnement": "Accompagnements",
    "Œufs": "Œufs",
}
# Ordre des catégories dans le PDF.
CATEGORY_ORDER = [
    "Volailles", "Viandes", "Poissons", "Charcuterie", "Œufs", "Plats",
    "Accompagnements", "Légumes", "Surgelés", "Apéro", "Desserts",
]


def frontmatter(text: str) -> dict:
    block = text.split("---", 2)[1]
    data = {}
    for key in ("title", "category", "temp", "cookTime", "pubDate"):
        m = re.search(rf"^{key}:\s*\"?([^\"\n]+)\"?\s*$", block, re.M)
        if m:
            data[key] = m.group(1).strip()
    return data


def display_name(title: str) -> str:
    return title.split(" au air fryer")[0].split(" à l")[0].split(" :")[0]


def collect_rows(now: datetime) -> list[dict]:
    rows = []
    for path in sorted(RECIPES_DIR.glob("*.md")):
        data = frontmatter(path.read_text(encoding="utf-8"))
        pub = datetime.fromisoformat(data["pubDate"]).replace(tzinfo=timezone.utc)
        if pub > now:
            continue  # backlog (pubDate future, ex. 2099-01-01)
        rows.append({
            "nom": display_name(data["title"]),
            "cat": CATEGORY_LABELS.get(data["category"], data["category"]),
            "temp": data["temp"],
            "cook": int(data["cookTime"]),
        })
    return rows


def build_pdf(rows: list[dict]) -> None:
    from reportlab.lib.pagesizes import A4
    from reportlab.lib.units import mm
    from reportlab.lib import colors
    from reportlab.platypus import (BaseDocTemplate, Frame, PageTemplate,
                                    Paragraph, Spacer, Table, TableStyle,
                                    KeepTogether)
    from reportlab.lib.styles import ParagraphStyle
    from reportlab.lib.enums import TA_CENTER

    by_cat: dict[str, list[dict]] = {}
    for r in rows:
        by_cat.setdefault(r["cat"], []).append(r)
    for cat_rows in by_cat.values():
        cat_rows.sort(key=lambda r: r["nom"].lower())

    title_style = ParagraphStyle("titre", fontName="Helvetica-Bold", fontSize=15,
                                 leading=18, alignment=TA_CENTER,
                                 textColor=colors.HexColor("#173e32"))
    sub_style = ParagraphStyle("sous-titre", fontName="Helvetica", fontSize=9.5,
                               leading=12, alignment=TA_CENTER,
                               textColor=colors.HexColor("#555555"))
    cat_style = ParagraphStyle("cat", fontName="Helvetica-Bold", fontSize=10.5,
                               leading=13, textColor=colors.HexColor("#173e32"),
                               spaceBefore=7, spaceAfter=2)
    cell = ParagraphStyle("cell", fontName="Helvetica", fontSize=8.4, leading=10.5)
    cell_r = ParagraphStyle("cellr", parent=cell, alignment=2)

    story = [
        Paragraph("TABLEAU DES TEMPS DE CUISSON — AIR FRYER", title_style),
        Paragraph("airfryergourmand.fr · toutes les cuissons testées, en un coup d'œil",
                  sub_style),
        Spacer(1, 4),
    ]
    for cat in CATEGORY_ORDER:
        cat_rows = by_cat.get(cat)
        if not cat_rows:
            continue
        data = [[Paragraph("<b>Aliment</b>", cell), Paragraph("<b>Temp.</b>", cell_r),
                 Paragraph("<b>Temps</b>", cell_r)]]
        for r in cat_rows:
            data.append([Paragraph(r["nom"], cell),
                         Paragraph(r["temp"], cell_r),
                         Paragraph(f"{r['cook']} min", cell_r)])
        table = Table(data, colWidths=[52 * mm, 16 * mm, 16 * mm])
        table.setStyle(TableStyle([
            ("LINEBELOW", (0, 0), (-1, 0), 0.6, colors.HexColor("#173e32")),
            ("LINEBELOW", (0, 1), (-1, -1), 0.25, colors.HexColor("#dddddd")),
            ("TOPPADDING", (0, 0), (-1, -1), 1.6),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 1.6),
            ("LEFTPADDING", (0, 0), (-1, -1), 2),
            ("RIGHTPADDING", (0, 0), (-1, -1), 2),
        ]))
        story.append(KeepTogether([
            Paragraph(f"{cat} ({len(cat_rows)})", cat_style), table]))

    def footer(canvas, doc):
        canvas.saveState()
        canvas.setFont("Helvetica", 7.5)
        canvas.setFillColor(colors.HexColor("#777777"))
        canvas.drawCentredString(
            A4[0] / 2, 10 * mm,
            "Repères indicatifs : ajuster selon la taille des morceaux et le modèle. "
            "Secouer/retourner à mi-cuisson. © airfryergourmand.fr")
        canvas.drawRightString(A4[0] - 12 * mm, 10 * mm, f"Page {doc.page}")
        canvas.restoreState()

    doc = BaseDocTemplate(str(OUTPUT), pagesize=A4,
                          leftMargin=12 * mm, rightMargin=12 * mm,
                          topMargin=12 * mm, bottomMargin=14 * mm,
                          title="Tableau des temps de cuisson air fryer — airfryergourmand.fr",
                          author="Airfryer Gourmand")
    col_w = (A4[0] - 24 * mm - 8 * mm) / 2
    frames = [
        Frame(12 * mm, 14 * mm, col_w, A4[1] - 26 * mm, id="gauche"),
        Frame(12 * mm + col_w + 8 * mm, 14 * mm, col_w, A4[1] - 26 * mm, id="droite"),
    ]
    doc.addPageTemplates([PageTemplate(id="page", frames=frames, onPage=footer)])
    doc.build(story)


def main() -> int:
    rows = collect_rows(datetime.now(timezone.utc))
    build_pdf(rows)
    print(f"{len(rows)} recettes publiées -> {OUTPUT}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
