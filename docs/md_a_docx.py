import re, sys
from docx import Document
from docx.shared import Pt, Cm
from docx.enum.text import WD_ALIGN_PARAGRAPH

src, dst = sys.argv[1], sys.argv[2]
lines = open(src, encoding="utf8").read().splitlines()
doc = Document()
for s in doc.sections:
    s.left_margin = s.right_margin = Cm(2); s.top_margin = s.bottom_margin = Cm(1.8)
st = doc.styles["Normal"]; st.font.name = "Calibri"; st.font.size = Pt(10)

def runs(par, text, size=None):
    for i, part in enumerate(re.split(r"(\*\*[^*]+\*\*|`[^`]+`)", text)):
        if not part: continue
        if part.startswith("**"): r = par.add_run(part[2:-2]); r.bold = True
        elif part.startswith("`"): r = par.add_run(part[1:-1]); r.font.name = "Consolas"
        else: r = par.add_run(part.replace("_completar_", "[completar]").replace("_Agregar", "[Agregar").replace("equipo._", "equipo.]"))
        if size: r.font.size = Pt(size)

i = 0
while i < len(lines):
    l = lines[i]
    if l.startswith("```"):
        i += 1; code = []
        while not lines[i].startswith("```"): code.append(lines[i]); i += 1
        p = doc.add_paragraph(); r = p.add_run("\n".join(code)); r.font.name = "Consolas"; r.font.size = Pt(7.5)
    elif l.startswith("|"):
        rows = []
        while i < len(lines) and lines[i].startswith("|"):
            if not re.match(r"^\|[\s\-|:]+\|$", lines[i]):
                rows.append([c.strip() for c in lines[i].strip().strip("|").split("|")])
            i += 1
        t = doc.add_table(rows=len(rows), cols=len(rows[0])); t.style = "Light Grid Accent 1"
        for ri, row in enumerate(rows):
            for ci, cell in enumerate(row):
                c = t.cell(ri, ci); c.text = ""; runs(c.paragraphs[0], cell, 8)
                if ri == 0: [setattr(r, "bold", True) for r in c.paragraphs[0].runs]
        continue
    elif l.startswith("!["):
        import os
        img = os.path.join(os.path.dirname(src), re.search(r"\(([^)]+)\)", l).group(1))
        doc.add_picture(img, width=Cm(17)); doc.paragraphs[-1].alignment = WD_ALIGN_PARAGRAPH.CENTER
    elif l.startswith("# "):
        h = doc.add_heading(l[2:], 0); h.alignment = WD_ALIGN_PARAGRAPH.CENTER
    elif l.startswith("### "): doc.add_heading(l[4:], 3)
    elif l.startswith("## "): doc.add_heading(l[3:], 1)
    elif l.startswith("- "):
        text = l[2:]
        while i + 1 < len(lines) and lines[i + 1].startswith("  ") and lines[i + 1].strip():
            i += 1; text += " " + lines[i].strip()
        runs(doc.add_paragraph(style="List Bullet"), text)
    elif l.strip() in ("", "---"): pass
    else:
        text = l
        while i + 1 < len(lines) and lines[i + 1].strip() and not re.match(r"^(#|- |\||```|---)", lines[i + 1]):
            i += 1; text += " " + lines[i].strip()
        p = doc.add_paragraph(); runs(p, text)
        if text.startswith("**Proyecto final") or text.startswith("Integrantes"): p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    i += 1
doc.save(dst); print("ok", dst)
