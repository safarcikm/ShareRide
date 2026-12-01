// node console-pictures.cjs <console build> <out dir>: the console's Flyers page in English and Icelandic,
// and on a phone putting flyers up, just after flyer 037 was scanned (spec 39, 3.6), with the API answered
// here (made-up places and figures, no people). Then turn the PNGs into WebP.
const { chromium } = require("playwright");
const http = require("http"),
  fs = require("fs"),
  path = require("path");
const [, , dist = "dist", out = "."] = process.argv;
const types = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".svg": "image/svg+xml",
  ".png": "image/png",
};
const root = path.resolve(dist);
const server = http.createServer((req, res) => {
  const wanted = decodeURIComponent(req.url.split("?")[0]).replace(/^\/admin\/?/, "");
  let f = path.resolve(root, wanted);
  // Only files inside the build; anything else gets the console's page.
  if (!f.startsWith(root + path.sep) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) {
    f = path.join(root, "index.html");
  }
  res.writeHead(200, { "content-type": types[path.extname(f)] || "application/octet-stream" });
  fs.createReadStream(f).pipe(res);
});
const flyers = [
  {
    number: 12,
    place: "Bónus Hella, notice board",
    scans: 23,
    recentScans: 9,
    lastScanOn: "2026-11-30",
  },
  {
    number: 37,
    place: "Selfoss swimming pool",
    scans: 17,
    recentScans: 6,
    lastScanOn: "2026-12-01",
  },
  {
    number: 3,
    place: "Háskóli Íslands, Háskólatorg",
    scans: 11,
    recentScans: 2,
    lastScanOn: "2026-11-28",
  },
  { number: 58, place: null, scans: 4, recentScans: 4, lastScanOn: "2026-11-29" },
  { number: 41, place: "Kjarval, Hella", scans: 0, recentScans: 0, lastScanOn: null },
];
server.listen(4177, "127.0.0.1", async () => {
  const browser = await chromium.launch();
  for (const [name, locale, w, h, scanned] of [
    ["2-console-flyers", "en", 1280, 1000, false],
    ["3-console-flyers-is", "is", 1280, 1000, false],
    ["4-console-flyer-scanned-phone", "en", 390, 844, true],
  ]) {
    const page = await browser.newPage({
      viewport: { width: w, height: h },
      deviceScaleFactor: 1,
      colorScheme: "light",
    });
    // A phone putting flyers up: placing mode is on, and the website sent the scan of flyer 037 here.
    if (scanned) {
      await page
        .context()
        .addCookies([{ name: "sr_placing_flyers", value: "1", url: "http://127.0.0.1:4177" }]);
    }
    await page.route("**/admin/v1/**", async (route) => {
      const url = route.request().url();
      const json = (body) =>
        route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
      if (url.endsWith("/admin/v1/me"))
        return json({
          userId: "0196f000-0000-7000-8000-000000000001",
          firstName: "Anna",
          locale,
          sessionEndsAt: "2026-12-01T23:00:00.000Z",
        });
      if (url.endsWith("/admin/v1/flyers"))
        return json({ scans: 55, recentScans: 21, recentFrom: "2026-11-25", flyers });
      if (url.includes("/admin/v1/home")) return json({});
      return route.fulfill({
        status: 404,
        contentType: "application/json",
        body: JSON.stringify({ error: { code: "not_found", message: "" } }),
      });
    });
    await page.goto(`http://127.0.0.1:4177/admin/flyers${scanned ? "?number=037" : ""}`);
    await page.getByRole("table").waitFor();
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: path.join(out, `${name}.png`), fullPage: !scanned });
    await page.close();
  }
  await browser.close();
  server.close();
});
