# End-to-end check of the built formfit site in headless Chrome.
# Serves _site/ on a throwaway port for the duration of the run only.
import functools, http.server, json, os, sys, threading, io
from playwright.sync_api import sync_playwright

SITE = sys.argv[1]
HERE = os.path.dirname(os.path.abspath(__file__))
SHOTS = os.path.join(HERE, "shots")
os.makedirs(SHOTS, exist_ok=True)

class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, ".mjs": "text/javascript", ".js": "text/javascript", ".wasm": "application/wasm", ".webmanifest": "application/manifest+json"}

# Pass a built _site/ folder (served on a throwaway port) or a live URL.
if SITE.startswith("http"):
    srv = None
    BASE = SITE.rstrip("/") + "/"
else:
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Quiet, directory=SITE))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    BASE = f"http://127.0.0.1:{srv.server_port}/"

report = {"console": [], "errors": [], "foreign_requests": [], "cases": []}

def jpeg_info(b):
    from PIL import Image
    im = Image.open(io.BytesIO(b)); im.load()
    return {"w": im.size[0], "h": im.size[1], "dpi": im.info.get("dpi")}

def pdf_info(b):
    from pypdf import PdfReader
    r = PdfReader(io.BytesIO(b), strict=True)
    return {"pages": len(r.pages)}

def card_result(page, card_sel, name, timeout=30000):
    card = page.locator(card_sel)
    try:
        card.locator(".verdict-h").wait_for(timeout=timeout)
    except Exception as e:
        card.screenshot(path=f"{SHOTS}/fail-{len(report['cases'])}.png")
        report["cases"].append({"name": name, "FAILED": card.inner_text()[:1500]})
        return None
    page.wait_for_timeout(400)
    card.locator(".result:not(.busy)").wait_for(timeout=timeout)
    verdict = card.locator(".verdict-h").inner_text()
    checks = card.locator(".checks li").all_inner_texts()
    facts = card.locator(".facts").inner_text()
    with page.expect_download() as dl:
        card.locator("a.download").click()
    path = dl.value.path()
    data = open(path, "rb").read()
    info = pdf_info(data) if dl.value.suggested_filename.endswith(".pdf") else jpeg_info(data)
    case = {"name": name, "verdict": verdict, "checks": checks, "facts": facts, "file": dl.value.suggested_filename, "bytes": len(data), **info}
    report["cases"].append(case)
    return case

with sync_playwright() as p:
    b = p.chromium.launch(channel="chrome", headless=True)
    ctx = b.new_context(viewport={"width": 1280, "height": 900}, accept_downloads=True)
    page = ctx.new_page()
    page.on("console", lambda m: report["console"].append(f"{m.type}: {m.text}") if m.type in ("error", "warning") else None)
    page.on("pageerror", lambda e: report["errors"].append(str(e)))
    page.on("request", lambda r: report["foreign_requests"].append(r.url) if not r.url.startswith((BASE, "blob:", "data:")) else None)

    page.goto(BASE)
    page.screenshot(path=f"{SHOTS}/1-home.png", full_page=True)
    page.fill("#q", "neet")
    report["search_neet"] = page.locator("#groups .exam-chip strong").all_inner_texts()
    page.fill("#q", "")

    # JEE Main: real camera photo + sample signature + 2-page PDF certificate
    page.click("text=JEE Main")
    page.locator("#doc-photo").wait_for()
    page.screenshot(path=f"{SHOTS}/2-jee.png", full_page=True)
    page.set_input_files("#doc-photo input[type=file]", f"{HERE}/photo.jpg")
    card_result(page, "#doc-photo", "jee photo (3000x4000 camera jpg)")
    page.set_input_files("#doc-signature input[type=file]", f"{HERE}/sign.jpg")
    card_result(page, "#doc-signature", "jee signature (phone photo)")
    page.locator("#doc-signature").screenshot(path=f"{SHOTS}/3-jee-signature.png")
    page.set_input_files("#doc-class10_certificate input[type=file]", f"{HERE}/cert.pdf")
    card_result(page, "#doc-class10_certificate", "jee class 10 pdf (2 pages, 1.8 MB)", timeout=60000)
    page.locator("#doc-class10_certificate").screenshot(path=f"{SHOTS}/4-jee-pdf.png")
    page.locator("#doc-photo").screenshot(path=f"{SHOTS}/5-jee-photo.png")

    # NEET fingers sample
    page.goto(BASE + "#/neet-ug")
    page.locator("#doc-fingers_and_thumbs").wait_for()
    page.click("#doc-fingers_and_thumbs >> text=try a sample")
    card_result(page, "#doc-fingers_and_thumbs", "neet fingers sample (50-200 KB)")

    # GATE: pixel ranges + cm
    page.goto(BASE + "#/gate")
    page.locator("#doc-photo").wait_for()
    page.set_input_files("#doc-photo input[type=file]", f"{HERE}/photo.jpg")
    card_result(page, "#doc-photo", "gate photo (px range + 3.5x4.5 cm)")
    page.click("#doc-signature >> text=try a sample")
    card_result(page, "#doc-signature", "gate signature (px range)")

    # CAT signature: within 8 x 3.5 cm
    page.goto(BASE + "#/cat")
    page.click("#doc-signature >> text=try a sample")
    card_result(page, "#doc-signature", "cat signature (max cm, min dpi)")

    # CLAT exact sizes, no KB
    page.goto(BASE + "#/clat")
    page.click("#doc-signature >> text=try a sample")
    card_result(page, "#doc-signature", "clat signature 140x60")

    # IBPS: the full bank set
    page.goto(BASE + "#/ibps")
    page.locator("#doc-photo").wait_for()
    page.set_input_files("#doc-photo input[type=file]", f"{HERE}/photo.jpg")
    card_result(page, "#doc-photo", "ibps photo 200x230 20-50 KB")
    page.set_input_files("#doc-signature input[type=file]", f"{HERE}/sign.jpg")
    card_result(page, "#doc-signature", "ibps signature 140x60 10-20 KB")
    page.click("#doc-left_thumb >> text=try a sample")
    card_result(page, "#doc-left_thumb", "ibps left thumb 240x240 20-50 KB")
    page.click("#doc-declaration >> text=try a sample")
    card_result(page, "#doc-declaration", "ibps declaration 800x400 50-100 KB")
    page.locator("#doc-declaration").screenshot(path=f"{SHOTS}/10-ibps-declaration.png")
    page.set_input_files("#doc-ssc_certificate input[type=file]", f"{HERE}/cert.pdf")
    card_result(page, "#doc-ssc_certificate", "ibps class 10 pdf <=500 KB", timeout=60000)
    report["ibps_live_note"] = page.locator("#doc-live_photo .live").inner_text()

    # PAN (Protean): cm-based photo at 200 dpi
    page.goto(BASE + "#/pan-protean")
    page.locator("#doc-photo").wait_for()
    page.set_input_files("#doc-photo input[type=file]", f"{HERE}/photo.jpg")
    card_result(page, "#doc-photo", "pan photo 2.5x3.5 cm @200dpi <=50 KB")

    # Government jobs
    page.goto(BASE + "#/upsc")
    page.locator("#doc-photo").wait_for()
    page.set_input_files("#doc-photo input[type=file]", f"{HERE}/photo.jpg")
    card_result(page, "#doc-photo", "upsc photo 20-200 KB (photo.jpg)")
    page.click("#doc-signature >> text=try a sample")
    card_result(page, "#doc-signature", "upsc triple signature 350-500 px")
    page.set_input_files("#doc-board_certificate input[type=file]", f"{HERE}/cert.pdf")
    card_result(page, "#doc-board_certificate", "upsc board certificate pdf 50-300", timeout=60000)
    report["upsc_live"] = page.locator("#doc-live_photo .live").inner_text()[:60]
    page.goto(BASE + "#/ssc")
    page.locator("#doc-signature").wait_for()
    page.set_input_files("#doc-signature input[type=file]", f"{HERE}/sign.jpg")
    card_result(page, "#doc-signature", "ssc signature 6x2 cm 10-20 KB")
    report["ssc_photo_live"] = page.locator("#doc-photo .live").inner_text()[:50]
    page.goto(BASE + "#/ssc-gd")
    page.locator("#doc-signature").wait_for()
    page.set_input_files("#doc-signature input[type=file]", f"{HERE}/sign.jpg")
    card_result(page, "#doc-signature", "ssc gd signature 6x2 cm @300dpi 10-20 KB")
    page.goto(BASE + "#/rrb")
    page.locator("#doc-signature").wait_for()
    page.set_input_files("#doc-signature input[type=file]", f"{HERE}/sign.jpg")
    card_result(page, "#doc-signature", "rrb signature 30-49 KB >=140x60 >=100dpi")
    page.goto(BASE + "#/gds")
    page.locator("#doc-photo").wait_for()
    page.set_input_files("#doc-photo input[type=file]", f"{HERE}/photo.jpg")
    card_result(page, "#doc-photo", "gds photo 320x400 30-100 KB 72-150 dpi")
    page.click("#doc-signature >> text=try a sample")
    card_result(page, "#doc-signature", "gds signature 300x120 20-50 KB")
    page.goto(BASE)
    page.screenshot(path=f"{SHOTS}/1-home.png", full_page=True)

    # Custom: IBPS-like fixed 140x60 signature at 10-20 KB (needs padding)
    page.goto(BASE + "#/custom")
    page.select_option(".custom-form select", "signature")
    page.fill(".custom-form input[placeholder='e.g. 20']", "10")
    page.fill(".custom-form input[placeholder='e.g. 50']", "20")
    inputs = page.locator(".custom-form input[placeholder=optional]")
    inputs.nth(0).fill("140")
    inputs.nth(1).fill("60")
    page.click(".custom-form button[type=submit]")
    page.set_input_files("#doc-signature input[type=file]", f"{HERE}/sign.jpg")
    card_result(page, "#doc-signature", "custom signature 140x60 @ 10-20 KB")
    page.screenshot(path=f"{SHOTS}/6-custom.png", full_page=True)

    # Custom photo with name/date band, 200x230, 20-50 KB
    page.select_option(".custom-form select", "photo")
    page.fill(".custom-form input[placeholder='e.g. 20']", "20")
    page.fill(".custom-form input[placeholder='e.g. 50']", "50")
    inputs.nth(0).fill("200")
    inputs.nth(1).fill("230")
    page.check(".custom-form .toggle input")
    page.click(".custom-form button[type=submit]")
    page.set_input_files("#doc-photo input[type=file]", f"{HERE}/photo.jpg")
    page.fill("#doc-photo .strip-fields input[type=text]", "Asha Kumari")
    page.wait_for_timeout(600)
    card_result(page, "#doc-photo", "custom photo 200x230 with name/date")
    page.locator("#doc-photo").screenshot(path=f"{SHOTS}/7-strip.png")

    # Mobile layout
    m = b.new_context(viewport={"width": 375, "height": 812}, device_scale_factor=2, is_mobile=True, has_touch=True)
    mp = m.new_page()
    mp.on("pageerror", lambda e: report["errors"].append("mobile: " + str(e)))
    mp.goto(BASE)
    mp.screenshot(path=f"{SHOTS}/8-mobile-home.png")
    mp.goto(BASE + "#/jee-main")
    mp.locator("#doc-signature").wait_for()
    mp.click("#doc-signature >> text=try a sample")
    mp.locator("#doc-signature .verdict-h").wait_for(timeout=30000)
    mp.wait_for_timeout(500)
    mp.locator("#doc-signature").screenshot(path=f"{SHOTS}/9-mobile-signature.png")
    report["mobile_overflow"] = mp.evaluate("document.documentElement.scrollWidth > window.innerWidth")
    b.close()

if srv:
    srv.shutdown()
print(json.dumps(report, indent=1))
