# The numbered A5 flyer: one side, Icelandic first with English under it, and a QR code of its own on every copy.
# Copy n's code holds https://puffinride.is/?f=<nnn>: the front page, which the website counts before it shows it,
# so the operator console can show which flyers bring visitors (docs/specs/2026-12-01-numbered-flyers.md).
# The number is printed only small and pale in the footer's corner: the code is what counts, and an operator
# registers a flyer's place by scanning it; the small number is there for a code that no longer scans.
#
# python3 flyer.py <build dir> <first> <last> [light|dark|dark-day]
#   -> <build>/flyer/flyer-a5-bleed.html, one page per number (154 x 216 mm = A5 + 3 mm bleed)
# light: the day look of the site (spec 15 tokens); dark: the site's night look, with stars, the northern lights and the moon;
# dark-day: the app's dark colours around the land by day.
import base64, contextlib, io, os, random, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "..", "launch-ads", "src"))
import parts  # noqa: E402  (colours, logo, landscape, car, pins, icons, QR)
from parts import beetle_on_road, ico, landscape, lockup, map_pin, qr_svg  # noqa: E402

SITE = "https://puffinride.is"
# the stores' own badges, as the website shows them (spec 35): Apple's black SVG and Google Play's PNG, in English
BADGES = os.path.join(HERE, "..", "..", "..", "apps", "mobile", "assets", "app-promotion")
PX = 1080 / 154.0  # scene units per mm
L = 13  # text edge in mm: 3 mm bleed + 10 mm inside the trim

# The flyer's own colours in each look. Light is spec 15's light tokens; dark is its dark tokens
# (packages/ui/src/tokens.ts: colors.dark, icelandScene.dark, the banner's night sky and northern lights).
THEMES = {
    "light": dict(
        page="#EEF3F4", text="#1F2A30", muted="#56636B", primary="#2F6B4F", primary_soft="#E2EFE7",
        surface="#FFFFFF", edge="#D2DDE1", card_line="none", footer="#2F6B4F", footer_text="#FFFFFF",
        footer_soft="#E2EFE7", qr_edge="#1F4A36", number="#4C8A6C", on_primary="#FFFFFF",
        scene=None,
    ),
    "dark": dict(
        page="#0B1A26", text="#ECF2F4", muted="#A6B4BB", primary="#7CC49E", primary_soft="#203A2D",
        surface="#1B252B", edge="#0B1013", card_line="#2C3940", footer="#17291F", footer_text="#ECF2F4",
        footer_soft="#7CC49E", qr_edge="#0B1013", number="#2C4A3A", on_primary="#0C2117",
        sky_top="#091828", sky_low="#15304A", star="#E8F1F5", aurora="#6FE3B4", aurora2="#7FD0F0", moon="#F3EBCF",
        # what the shared landscape and pins draw with, at night
        scene=dict(COAST="#24323A", SURFACE="#3A4C55", MOSS_LIGHT="#203A2D", PRIMARY="#4E8E6C", ROAD="#3E525C",
                   LUPINE="#8F82D6", STEERING="#6E7D85", EDGE="#0B1013", TEXT="#ECF2F4"),
        pin_surface="#1B252B", road_line="#6E7D85", night=True,
    ),
}
# Dark, but day: the app's dark background (colors.dark.background) with no stars, northern lights or moon,
# and the land in its day colours with the sun (Martin: "a dark theme but not necessarily night").
THEMES["dark-day"] = dict(THEMES["dark"], page="#121A1E", night=False, scene=None)


def flyer_label(number):
    """How the number is written on the flyer and in its address: at least three digits, 001."""
    return f"{number:03d}"


def flyer_url(number):
    return f"{SITE}/?f={flyer_label(number)}"


@contextlib.contextmanager
def scene_colours(t):
    """Draws the shared landscape, pins and road in the look's colours, then puts the shared colours back."""
    changes = dict(t["scene"] or {})
    saved = {k: getattr(parts, k) for k in changes}
    for k, v in changes.items():
        setattr(parts, k, v)
    try:
        yield
    finally:
        for k, v in saved.items():
            setattr(parts, k, v)


def fontcss(t):
    return f'''
@font-face{{font-family:Fredoka;font-weight:500;src:url(../fonts/Fredoka_500Medium.ttf)}}
@font-face{{font-family:Fredoka;font-weight:600;src:url(../fonts/Fredoka_600SemiBold.ttf)}}
@font-face{{font-family:Nunito;font-weight:400;src:url(../fonts/Nunito_400Regular.ttf)}}
@font-face{{font-family:Nunito;font-weight:600;src:url(../fonts/Nunito_600SemiBold.ttf)}}
@font-face{{font-family:Nunito;font-weight:700;src:url(../fonts/Nunito_700Bold.ttf)}}
*{{box-sizing:border-box;margin:0;padding:0}}
html,body{{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
.page{{position:relative;overflow:hidden;width:155mm;height:217mm;background:{t["page"]};font-family:Nunito;color:{t["text"]};break-after:page}}
.abs{{position:absolute}}
.d{{font-family:Fredoka;font-weight:600;letter-spacing:-0.01em}}
.en{{color:{t["muted"]}}}
.bal{{text-wrap:balance}}
'''


def store_badges(h=10):
    """The App Store badge first, then Google Play's (Apple's rule), both h mm high: 10 mm is Apple's least in print,
    with a quarter of the height between them (Apple's clear space). Martin: Google Play too, before the app is there."""
    from PIL import Image
    apple = open(os.path.join(BADGES, "app-store-badge-en.svg"), encoding="utf-8").read()
    # its black is drawn with no fill (so pure black): a hair off it keeps it rich black like Google's badge,
    # instead of the black plate alone that finish_pdf.py --black-k gives the QR code's pure black
    apple = apple.replace("<svg ", '<svg fill="#010101" ', 1)
    play = Image.open(os.path.join(BADGES, "google-play-badge-en.png")).convert("RGBA")
    play = play.crop(play.getbbox())  # the badge without the file's transparent margin
    buf = io.BytesIO()
    play.save(buf, "PNG")
    uri_a = "data:image/svg+xml;base64," + base64.b64encode(apple.encode()).decode()
    uri_p = "data:image/png;base64," + base64.b64encode(buf.getvalue()).decode()
    img = f'style="display:block;height:{h}mm;width:auto"'
    return (f'<div style="display:flex;align-items:center;gap:{h / 4:.2f}mm;flex:none">'
            f'<img src="{uri_a}" alt="Download on the App Store" {img}><img src="{uri_p}" alt="Get it on Google Play" {img}></div>')


def tag(t, text_is, text_en):
    """What PuffinRide is, as a filled label: the second thing one reads, and solid so the northern lights cannot dim it."""
    return (f'<div style="display:inline-block;margin-top:2.8mm;padding:1.9mm 4.2mm 2.1mm;border-radius:3.2mm;background:{t["primary"]};color:{t["on_primary"]}">'
            f'<p class="d" style="font-size:6.4mm;line-height:1.1;white-space:nowrap">{text_is}</p>'
            f'<p class="d" style="margin-top:0.3mm;font-weight:500;font-size:4.7mm;line-height:1.1;white-space:nowrap">{text_en}</p></div>')


def card(t, icon_name, h_is, h_en, p_is, p_en):
    """One of the two cards: for passengers and for drivers. The icon stands beside the question, and the
    question's block is two lines high in both, so the answers under them start on one line."""
    line = "" if t["card_line"] == "none" else f'border:0.3mm solid {t["card_line"]};'
    return (f'<div style="flex:1;background:{t["surface"]};{line}border-radius:3.2mm;box-shadow:0 0.8mm 0 {t["edge"]};padding:3mm 3.4mm 3.2mm">'
            f'<div style="display:flex;align-items:center;gap:2.6mm;min-height:16.2mm">'
            f'<span style="display:flex;align-items:center;justify-content:center;width:9mm;height:9mm;border-radius:50%;background:{t["primary_soft"]};flex:none">'
            f'{ico(icon_name, 5.2, t["primary"], unit="mm", sw=2.4)}</span>'
            f'<div><p class="d bal" style="font-size:5.2mm;line-height:1.08;color:{t["text"]}">{h_is}</p>'
            f'<p class="d en" style="margin-top:0.6mm;font-weight:500;font-size:3.9mm;line-height:1.1">{h_en}</p></div></div>'
            f'<p class="bal" style="margin-top:2.4mm;font:700 3.7mm/1.28 Nunito">{p_is}</p>'
            f'<p class="en bal" style="margin-top:0.6mm;font:600 3.3mm/1.28 Nunito">{p_en}</p></div>')


def fact(t, icon_name, text_is, text_en):
    """A short fact under the cards, in the cards' columns."""
    return (f'<div style="flex:1;display:flex;align-items:center;gap:2.4mm;white-space:nowrap">'
            f'<span style="display:flex;align-items:center;justify-content:center;width:7.4mm;height:7.4mm;border-radius:50%;background:{t["primary_soft"]};flex:none">'
            f'{ico(icon_name, 4.2, t["primary"], unit="mm", sw=2.4)}</span>'
            f'<span><span style="display:block;font:700 3.6mm/1.2 Nunito">{text_is}</span>'
            f'<span class="en" style="display:block;font:600 3.2mm/1.25 Nunito">{text_en}</span></span></div>')


def night_sky(t, W, horizon):
    """The night look's sky: darker at the top, stars, two ribbons of northern lights and a moon over the glacier."""
    s = (f'<defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">'
         f'<stop offset="0" stop-color="{t["sky_top"]}"/><stop offset="1" stop-color="{t["sky_low"]}"/></linearGradient>'
         f'<linearGradient id="aurora" x1="0" y1="0" x2="0" y2="1">'
         f'<stop offset="0" stop-color="{t["aurora"]}" stop-opacity="0"/>'
         f'<stop offset="0.65" stop-color="{t["aurora"]}" stop-opacity="0.55"/>'
         f'<stop offset="1" stop-color="{t["aurora2"]}" stop-opacity="0.18"/></linearGradient></defs>')
    s += f'<rect x="-10" y="-10" width="{W + 20}" height="{horizon + 200:.1f}" fill="url(#sky)"/>'
    rnd = random.Random(7)
    for _ in range(46):
        x, y = rnd.uniform(10, W - 10), rnd.uniform(14, horizon - 40)
        s += f'<circle cx="{x:.1f}" cy="{y:.1f}" r="{rnd.uniform(1.2, 2.6):.1f}" fill="{t["star"]}" opacity="{rnd.uniform(0.35, 0.85):.2f}"/>'

    def ribbon(mid, rise, swing, thick, phase):
        import math
        top, bottom = [], []
        for i in range(0, 91):
            k = i / 90
            x = -20 + k * (W + 40)
            y = mid - rise * k + swing * math.sin(k * math.pi * 2.2 + phase)
            taper = math.sin(math.pi * k) ** 0.6
            top.append(f"{x:.1f} {y - thick * taper:.1f}")
            bottom.insert(0, f"{x:.1f} {y:.1f}")
        return "M" + " L".join(top) + " L" + " L".join(bottom) + "Z"

    # one high over the title, and two behind the cards that show between them and the mountains
    s += f'<path d="{ribbon(330, 150, 30, 150, 2.6)}" fill="url(#aurora)" opacity="0.55"/>'
    s += f'<path d="{ribbon(horizon - 150, 260, 34, 120, 0.3)}" fill="url(#aurora)"/>'
    s += f'<path d="{ribbon(horizon - 110, 230, 26, 80, 1.9)}" fill="url(#aurora)" opacity="0.6"/>'
    # a crescent moon in the top right corner, across from the logo, clear of the words
    mx, my, mr = W * 0.86, 18.5 * PX, 34
    s += (f'<defs><radialGradient id="glow"><stop offset="0.45" stop-color="{t["moon"]}" stop-opacity="0.16"/>'
          f'<stop offset="1" stop-color="{t["moon"]}" stop-opacity="0"/></radialGradient></defs>'
          f'<circle cx="{mx:.1f}" cy="{my:.1f}" r="{mr * 2.6:.1f}" fill="url(#glow)"/>')
    s += (f'<mask id="moon"><rect x="{mx - mr - 2:.1f}" y="{my - mr - 2:.1f}" width="{2 * mr + 4}" height="{2 * mr + 4}" fill="#fff"/>'
          f'<circle cx="{mx - mr * 0.45:.1f}" cy="{my - mr * 0.25:.1f}" r="{mr * 0.92:.1f}" fill="#000"/></mask>')
    s += f'<circle cx="{mx:.1f}" cy="{my:.1f}" r="{mr}" fill="{t["moon"]}" mask="url(#moon)"/>'
    return s


def scene(t):
    """Reykjavík to Akureyri: mountains, the road and the yellow car with two puffins, as on the site."""
    W, H = 1080, 216 * PX
    road_y = 158.5 * PX  # the footer below it holds the code, the address and the stores' badges
    horizon = road_y - 80
    dark = t["scene"] is not None
    s = night_sky(t, W, horizon) if t.get("night") else ''
    with scene_colours(t):
        sun = None if dark else (W * 0.935, horizon - 22 * 0.6 - 22, 48)
        # low mountains, so the glacier stays clear of the words above; the lupines between the pins and the car
        s += landscape(W, horizon=horizon, road_y=road_y, sun=sun, vs=0.6, ground_colour=t["footer"], lupine_xs=(262, 818))
        if dark:  # the road's dashes in the night's road line, not white
            s = s.replace('fill="#3A4C55" opacity="0.85"', f'fill="{t["road_line"]}" opacity="0.9"')
        ground = road_y - 20
        s += pin(t, W * 0.14, ground, "Reykjavík")
        s += pin(t, W * 0.86, ground, "Akureyri")
        car, k, top = beetle_on_road(W * 0.5 - 175 + 16, road_y + 8, 350, kind="two")
        if t.get("night"):  # the headlight's beam on the road ahead
            hx, hy = W * 0.5 - 175 + 16 + 350 * 0.955, top + 76 * k
            s += (f'<defs><linearGradient id="beam" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#FFF6D8" stop-opacity="0.45"/>'
                  f'<stop offset="1" stop-color="#FFF6D8" stop-opacity="0"/></linearGradient></defs>'
                  f'<path d="M{hx:.1f} {hy - 6:.1f} L{hx + 230:.1f} {road_y - 34:.1f} L{hx + 230:.1f} {road_y + 30:.1f} L{hx:.1f} {hy + 8:.1f}Z" fill="url(#beam)"/>')
        s += car
    return f'<svg class="abs" style="left:0;top:0;overflow:visible" width="154mm" height="216mm" viewBox="0 0 {W} {H:.1f}" aria-hidden="true">{s}</svg>'


def pin(t, cx, ground, label):
    """A meeting point pin; at night its name stands on a dark chip, its head in the night's green."""
    if t["scene"] is None:
        return map_pin(cx, ground, h=78, label=label, label_size=26)
    s = map_pin(cx, ground, h=78, label=label, label_size=26, colour=t["primary"])
    # map_pin draws the dot and the chip in SURFACE (the glacier colour at night): give them the card colour
    return s.replace(f'fill="{t["scene"]["SURFACE"]}"', f'fill="{t["pin_surface"]}"')


def words(t):
    s = f'<div class="abs" style="left:{L}mm;right:{L}mm;top:12mm">'
    s += lockup(11, "mm", colour=t["text"])
    s += f'<h1 class="d" style="margin-top:4mm;font-size:17mm;line-height:1;white-space:nowrap;color:{t["text"]}">Verum samferða</h1>'
    s += '<p class="d en" style="margin-top:1.2mm;font-weight:500;font-size:6.2mm;line-height:1.1">Share your ride</p>'
    # what PuffinRide is, in the words people search for (the site's home.intro and search texts)
    s += tag(t, "Samakstur um allt Ísland", "Carpooling across Iceland")
    s += '<div style="margin-top:3mm;display:flex;gap:4mm">'
    s += card(t, "search", "Vantar þig far?", "Need a ride?",
              "Finndu laust sæti í bíl sem fer þína leið.", "Find a free seat in a car that's going your way.")
    s += card(t, "car", "Ertu að keyra hvort sem er?", "Driving anyway?",
              "Bjóddu lausu sætin í bílnum þínum.", "Offer the free seats in your car.")
    s += '</div>'
    s += '<div style="margin-top:3mm;display:flex;gap:4mm">'
    s += fact(t, "pin", "Yfir 100 mótsstaðir um allt land", "100+ meeting points around Iceland")
    s += fact(t, "users", "Opið öllum", "Open to everyone")
    s += '</div></div>'
    return s


def footer(t, number):
    # the code stays dark on white in both looks: some phones do not read a light code on dark. Pure black,
    # which the print PDF puts on the black plate alone (finish_pdf.py --black-k), so the plates cannot blur it.
    svg, ver = qr_svg(flyer_url(number), 37, "mm", border=4, dark="#000000")
    # the padding keeps the code's square corners inside the card's round ones (at least 3.2 x (1 - 1/sqrt 2) = 0.94 mm)
    qr = (f'<div style="background:#FFFFFF;border-radius:3.2mm;padding:1.2mm;overflow:hidden;box-shadow:0 1.1mm 0 {t["qr_edge"]};flex:none">{svg}</div>')
    # beside it: what to do, the address, and the stores' badges at the bottom, level with the code's card
    foot = (f'<div class="abs" style="left:{L}mm;right:{L}mm;bottom:9mm;display:flex;align-items:stretch;gap:6mm">{qr}'
            f'<div style="display:flex;flex-direction:column;align-items:flex-start;padding-top:0.6mm;color:{t["footer_text"]}">'
            f'<p class="d" style="font-size:6.4mm;line-height:1.1">Skannaðu og finndu far</p>'
            f'<p style="margin-top:0.6mm;font:600 4.2mm/1.2 Nunito;color:{t["footer_soft"]}">Scan to find a ride</p>'
            f'<p class="d" style="margin-top:1.6mm;font-size:11.5mm;line-height:1;white-space:nowrap">puffinride.is</p>'
            f'<div style="margin-top:auto">{store_badges()}</div></div></div>')
    # the number: small and only a little lighter than the footer, 4 mm inside the trim's bottom right corner
    foot += (f'<p class="abs" style="right:{L}mm;bottom:7mm;font:700 2mm/1 Nunito;letter-spacing:0.06em;color:{t["number"]}">'
             f'{flyer_label(number)}</p>')
    return foot, ver


def page(t, number, art, text):
    foot, ver = footer(t, number)
    return f'<section class="page">{art}{text}{foot}</section>', ver


def doc(t, pages):
    return (f'<!doctype html><html lang="is"><head><meta charset="utf-8"><style>{fontcss(t)}@page{{size:155mm 217mm;margin:0}}</style></head>'
            f'<body>{pages}</body></html>')


if __name__ == "__main__":
    build, first, last = sys.argv[1], int(sys.argv[2]), int(sys.argv[3])
    look = sys.argv[4] if len(sys.argv) > 4 else "light"
    if not 1 <= first <= last <= 9999:
        sys.exit("numbers run from 1 to 9999")
    if look not in THEMES:
        sys.exit("the look is " + ", ".join(THEMES))
    t = THEMES[look]
    d = os.path.join(build, "flyer")
    os.makedirs(d, exist_ok=True)
    art, text = scene(t), words(t)  # the same on every copy; only the code and its number change
    pages, versions = [], set()
    for n in range(first, last + 1):
        p, v = page(t, n, art, text)
        pages.append(p)
        versions.add(v)
    open(os.path.join(d, "flyer-a5-bleed.html"), "w").write(doc(t, "".join(pages)))
    print(f"{look} flyers {flyer_label(first)} to {flyer_label(last)}, QR versions {sorted(versions)}")
