# python check_print.py <print-cmyk.pdf> <first> <last>
# Checks a print PDF before it goes to the print shop: every page's QR code reads back (OpenCV) as its own
# https://puffinride.is/?f=<nnn>, and on the first page the code is on the black plate alone and the total ink
# stays under 300 %. Needs opencv-python-headless, numpy and Pillow, Poppler (pdftoppm) and Ghostscript.
import sys, subprocess, tempfile, os, glob
import cv2
import numpy as np
from PIL import Image

pdf, first, last = sys.argv[1], int(sys.argv[2]), int(sys.argv[3])
want = [f"https://puffinride.is/?f={n:03d}" for n in range(first, last + 1)]
d = tempfile.mkdtemp()
# the code's corner of each page (154 x 216 mm with bleed): 8..58 mm across, 160..214 mm down, at 300 dpi
subprocess.run(["pdftoppm", "-r", "300", "-gray", "-png", "-x", "94", "-y", "1890", "-W", "590", "-H", "640", pdf,
                os.path.join(d, "p")], check=True)
pages = sorted(glob.glob(os.path.join(d, "p-*.png")))
detectors = [cv2.QRCodeDetector(), cv2.QRCodeDetectorAruco()]
bad = []
for i, f in enumerate(pages):
    img = cv2.imread(f, cv2.IMREAD_GRAYSCALE)
    text = ""
    for det in detectors:
        for scale in (1.0, 0.5, 0.35):  # some sizes read where others do not
            text, _, _ = det.detectAndDecode(cv2.resize(img, None, fx=scale, fy=scale, interpolation=cv2.INTER_AREA))
            if text:
                break
        if text:
            break
    if i >= len(want) or text != want[i]:
        bad.append(i + first)
print(f"{len(pages)} pages (wanted {len(want)}); codes not read or wrong: {bad or 'none'}")

subprocess.run(["gs", "-q", "-dNOPAUSE", "-dBATCH", "-sDEVICE=tiffsep", "-r150", "-dFirstPage=1", "-dLastPage=1",
                "-sOutputFile=" + os.path.join(d, "s.tif"), pdf], check=True)
C, M, Y, K = [np.array(Image.open(os.path.join(d, f"s({c}).tif"))).astype(int) for c in ("Cyan", "Magenta", "Yellow", "Black")]
px = 150 / 25.4
full_k = (K == 0) & (C == 255) & (M == 255) & (Y == 255)  # 255 is no ink, 0 is full ink
ys, xs = np.where(full_k[int(160 * px):, :int(60 * px)])
if len(xs):
    qr = (slice(ys.min() + int(160 * px), ys.max() + int(160 * px) + 1), slice(xs.min(), xs.max() + 1))
    colour = int(((C[qr] < 255) | (M[qr] < 255) | (Y[qr] < 255)).sum())
else:
    colour = -1  # no black-only code at all
tac = ((1020 - C - M - Y - K) / 255 * 100).max()
code = f"{colour} px of colour ink inside the code (want 0)" if colour >= 0 else "the code is not in black ink alone"
print(f"page 1: {code}; most ink in all {tac:.0f} % (want under 300)")
ok = not bad and len(pages) == len(want) and colour == 0 and tac < 300
print("ready for the print shop" if ok else "NOT ready")
sys.exit(0 if ok else 1)
