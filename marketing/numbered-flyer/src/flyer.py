# The numbered A5 flyer: one side, Icelandic first with English under it, and a QR code of its own on every copy.
# Copy n's code holds https://puffinride.is/?f=<nnn>: the front page, which the website counts before it shows it,
# so the operator console can show which flyers bring visitors (docs/specs/2026-12-01-numbered-flyers.md).
#
# python3 flyer.py <build dir> <first> <last>
#   -> <build>/flyer/flyer-a5-bleed.html, one page per number (154 x 216 mm = A5 + 3 mm bleed)
import os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "..", "launch-ads", "src"))
from parts import *  # noqa: E402,F403  (colours, logo, landscape, car, pins, icons, QR)

SITE = "https://puffinride.is"
PX = 1080 / 154.0  # scene units per mm
L = 13  # text edge in mm: 3 mm bleed + 10 mm inside the trim


def flyer_label(number):
    """How the number is written on the flyer and in its address: at least three digits, 001."""
    return f"{number:03d}"


def flyer_url(number):
    return f"{SITE}/?f={flyer_label(number)}"


FONTCSS = '''
@font-face{font-family:Fredoka;font-weight:500;src:url(../fonts/Fredoka_500Medium.ttf)}
@font-face{font-family:Fredoka;font-weight:600;src:url(../fonts/Fredoka_600SemiBold.ttf)}
@font-face{font-family:Nunito;font-weight:400;src:url(../fonts/Nunito_400Regular.ttf)}
@font-face{font-family:Nunito;font-weight:600;src:url(../fonts/Nunito_600SemiBold.ttf)}
@font-face{font-family:Nunito;font-weight:700;src:url(../fonts/Nunito_700Bold.ttf)}
*{box-sizing:border-box;margin:0;padding:0}
html,body{-webkit-print-color-adjust:exact;print-color-adjust:exact}
.page{position:relative;overflow:hidden;width:155mm;height:217mm;background:%s;font-family:Nunito;color:%s;break-after:page}
.abs{position:absolute}
.d{font-family:Fredoka;font-weight:600;letter-spacing:-0.01em}
.en{color:%s}
.bal{text-wrap:balance}
''' % (FROST, TEXT, MUTED)


def chip(text, fs):
    return (f'<span style="display:inline-flex;align-items:center;height:{fs*1.9:.2f}mm;padding:0 {fs*0.8:.2f}mm;border-radius:99mm;'
            f'background:{PRIMARY_SOFT};color:{PRIMARY};font:700 {fs}mm/1 Nunito;white-space:nowrap">{text}</span>')


def card(icon_name, h_is, h_en, p_is, p_en):
    """One of the two cards: for passengers and for drivers."""
    return (f'<div style="flex:1;background:{SURFACE};border-radius:3.2mm;box-shadow:0 0.8mm 0 {EDGE};padding:3.4mm 3.4mm 3.2mm">'
            f'<span style="display:flex;align-items:center;justify-content:center;width:8.4mm;height:8.4mm;border-radius:50%;background:{PRIMARY_SOFT}">'
            f'{ico(icon_name, 4.8, PRIMARY, unit="mm", sw=2.4)}</span>'
            f'<p class="d bal" style="margin-top:2.4mm;font-size:5.2mm;line-height:1.08;color:{TEXT}">{h_is}</p>'
            f'<p class="d en" style="margin-top:0.6mm;font-weight:500;font-size:3.9mm;line-height:1.1">{h_en}</p>'
            f'<p class="bal" style="margin-top:2mm;font:700 3.5mm/1.28 Nunito">{p_is}</p>'
            f'<p class="en bal" style="margin-top:0.6mm;font:600 3.1mm/1.28 Nunito">{p_en}</p></div>')


def scene():
    """Reykjavík to Akureyri: mountains, the road and the yellow car with two puffins, as on the site."""
    W, H = 1080, 216 * PX
    road_y = 159.5 * PX
    horizon = road_y - 100
    s = landscape(W, horizon=horizon, road_y=road_y, sun=(W * 0.935, horizon - 22 * 1.1 - 22, 48), vs=1.1)
    ground = road_y - 20
    s += map_pin(W * 0.14, ground, h=78, label="Reykjavík", label_size=26)
    s += map_pin(W * 0.86, ground, h=78, label="Akureyri", label_size=26)
    s += beetle_on_road(W * 0.5 - 215 + 16, road_y + 8, 430, kind="two")[0]
    return f'<svg class="abs" style="left:0;top:0;overflow:visible" width="154mm" height="216mm" viewBox="0 0 {W} {H:.1f}" aria-hidden="true">{s}</svg>'


def words():
    t = f'<div class="abs" style="left:{L}mm;right:{L}mm;top:13mm">'
    t += f'<div style="display:flex;align-items:center;justify-content:space-between">{lockup(11, "mm")}{chip("Opið öllum · Open to everyone", 3.1)}</div>'
    t += '<h1 class="d" style="margin-top:8mm;font-size:15mm;line-height:1;color:#1F2A30">Verum samferða</h1>'
    t += '<p class="d en" style="margin-top:1.6mm;font-weight:500;font-size:7mm;line-height:1.1">Share your ride</p>'
    t += '<div style="margin-top:6mm;display:flex;gap:4mm">'
    t += card("search", "Vantar þig far?", "Need a ride?",
              "Finndu laust sæti í bíl sem fer þína leið.", "Find a free seat in a car that's going your way.")
    t += card("car", "Ertu að keyra hvort sem er?", "Driving anyway?",
              "Bjóddu lausu sætin í bílnum þínum.", "Offer the free seats in your car.")
    t += '</div>'
    t += (f'<div style="margin-top:4.4mm;display:flex;align-items:center;gap:2.8mm">'
          f'<span style="display:flex;align-items:center;justify-content:center;width:7.4mm;height:7.4mm;border-radius:50%;background:{PRIMARY_SOFT};flex:none">'
          f'{ico("pin", 4.2, PRIMARY, unit="mm", sw=2.4)}</span>'
          f'<span><span style="display:block;font:700 3.7mm/1.2 Nunito">Yfir 100 mótsstaðir um allt land</span>'
          f'<span class="en" style="display:block;font:600 3.2mm/1.25 Nunito">100+ meeting points around Iceland</span></span></div>')
    t += '</div>'
    return t


def footer(number):
    svg, ver = qr_svg(flyer_url(number), 33, "mm", border=4)
    qr = (f'<div style="background:#FFFFFF;border-radius:3.2mm;padding:0.6mm 0.6mm 1.6mm;box-shadow:0 1.1mm 0 {PRIMARY_EDGE};flex:none">{svg}'
          f'<p style="text-align:center;font:700 2.7mm/1 Nunito;color:{MUTED};letter-spacing:0.04em">Nr. {flyer_label(number)}</p></div>')
    return (f'<div class="abs" style="left:{L}mm;right:{L}mm;bottom:10mm;display:flex;align-items:flex-end;gap:6mm">{qr}'
            f'<div style="padding-bottom:1.4mm;color:#FFFFFF">'
            f'<p class="d" style="font-size:6.2mm;line-height:1.1">Skannaðu og finndu far</p>'
            f'<p style="margin-top:0.8mm;font:600 4mm/1.2 Nunito;color:{PRIMARY_SOFT}">Scan to find a ride</p>'
            f'<p class="d" style="margin-top:3.6mm;font-size:9.4mm;line-height:1">puffinride.is</p></div></div>'), ver


def page(number, art, text):
    foot, ver = footer(number)
    return f'<section class="page">{art}{text}{foot}</section>', ver


def doc(pages):
    return (f'<!doctype html><html lang="is"><head><meta charset="utf-8"><style>{FONTCSS}@page{{size:155mm 217mm;margin:0}}</style></head>'
            f'<body>{pages}</body></html>')


if __name__ == "__main__":
    build, first, last = sys.argv[1], int(sys.argv[2]), int(sys.argv[3])
    if not 1 <= first <= last <= 9999:
        sys.exit("numbers run from 1 to 9999")
    d = os.path.join(build, "flyer")
    os.makedirs(d, exist_ok=True)
    art, text = scene(), words()  # the same on every copy; only the code and its number change
    pages, versions = [], set()
    for n in range(first, last + 1):
        p, v = page(n, art, text)
        pages.append(p)
        versions.add(v)
    open(os.path.join(d, "flyer-a5-bleed.html"), "w").write(doc("".join(pages)))
    print(f"flyers {flyer_label(first)} to {flyer_label(last)}, QR versions {sorted(versions)}")
