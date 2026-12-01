# python finish_pdf.py <chromium.pdf> <out.pdf> [--cmyk [--black-k]] [--size WxH_mm --bleed mm]
# Crops each page from its top-left corner to the exact size, converts to CMYK with Ghostscript if asked,
# and sets BleedBox/TrimBox so the printer knows where to cut. --black-k prints pure black (#000000, such as
# a QR code) with black ink alone, so the four plates cannot blur it: Chromium writes it as RGB 0 0 0, which
# becomes DeviceGray 0 here, and Ghostscript maps DeviceGray to the black plate alone (DeviceGrayToK).
import argparse, subprocess, tempfile, os
import pikepdf
MM = 72 / 25.4
ap = argparse.ArgumentParser()
ap.add_argument("inp"); ap.add_argument("out")
ap.add_argument("--cmyk", action="store_true")
ap.add_argument("--black-k", action="store_true")
ap.add_argument("--size", default="154x216", help="final page size in mm, bleed included")
ap.add_argument("--bleed", type=float, default=3.0)
a = ap.parse_args()
w, h = (float(x) * MM for x in a.size.split("x"))
b = a.bleed * MM
src = a.inp


def gray_black(owner, resources, seen):
    # rewrite "0 0 0 rg" (fill) and "0 0 0 RG" (stroke) as gray 0, in a page and the forms it draws
    out = []
    for operands, op in pikepdf.parse_content_stream(owner):
        if str(op) in ("rg", "RG") and all(float(v) == 0 for v in operands):
            op = pikepdf.Operator("g" if str(op) == "rg" else "G")
            operands = [0]
        out.append((operands, op))
    data = pikepdf.unparse_content_stream(out)
    for xo in (resources.get("/XObject", {}) if resources is not None else {}).values():
        if xo.get("/Subtype") == "/Form" and xo.objgen not in seen:
            seen.add(xo.objgen)
            xo.write(gray_black(xo, xo.get("/Resources"), seen))
    return data


if a.cmyk and a.black_k:
    gray = pikepdf.open(src)
    seen = set()
    for page in gray.pages:
        page.obj.Contents = gray.make_stream(gray_black(page, page.obj.get("/Resources"), seen))
    src = tempfile.mktemp(suffix=".pdf")
    gray.save(src)
if a.cmyk:
    tmp = tempfile.mktemp(suffix=".pdf")
    subprocess.run(["gs", "-q", "-dNOPAUSE", "-dBATCH", "-dSAFER", "-sDEVICE=pdfwrite", "-dCompatibilityLevel=1.6",
                    "-dPDFSETTINGS=/prepress", "-sColorConversionStrategy=CMYK", "-sProcessColorModel=DeviceCMYK",
                    "-dEmbedAllFonts=true", "-dSubsetFonts=true", "-dAutoRotatePages=/None",
                    "-sOutputFile=" + tmp, src], check=True)
    src = tmp
pdf = pikepdf.open(src)
for page in pdf.pages:
    mb = [float(v) for v in page.mediabox]
    top = mb[3]
    box = pikepdf.Array([mb[0], top - h, mb[0] + w, top])
    page.mediabox = box
    page.obj["/CropBox"] = box
    page.obj["/BleedBox"] = box
    if b > 0:
        page.obj["/TrimBox"] = pikepdf.Array([mb[0] + b, top - h + b, mb[0] + w - b, top - b])
    else:
        page.obj["/TrimBox"] = box
pdf.docinfo["/Title"] = "PuffinRide flyer"
pdf.docinfo["/Author"] = "PuffinRide"
pdf.save(a.out)
