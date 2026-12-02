# Service worker + offline check, and a dark-mode screenshot.
import functools, http.server, os, sys, threading
from playwright.sync_api import sync_playwright
SITE = sys.argv[1]
HERE = os.path.dirname(os.path.abspath(__file__))
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, ".mjs": "text/javascript", ".js": "text/javascript", ".webmanifest": "application/manifest+json"}
# Pass a built _site/ folder (served as http://formfit.test on a throwaway port) or a live https URL.
if SITE.startswith("http"):
    srv = None
    origin = SITE.rstrip("/")
    ARGS = []
else:
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Q, directory=SITE))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    origin = f"http://formfit.test:{srv.server_port}"
    ARGS = ["--host-resolver-rules=MAP formfit.test 127.0.0.1", f"--unsafely-treat-insecure-origin-as-secure={origin}"]
with sync_playwright() as p:
    b = p.chromium.launch(channel="chrome", headless=True, args=ARGS)
    ctx = b.new_context(color_scheme="dark", viewport={"width": 1100, "height": 900})
    page = ctx.new_page()
    errs = []
    page.on("pageerror", lambda e: errs.append(str(e)))
    page.goto(origin + "/")
    page.wait_for_timeout(2500)
    print("secure:", page.evaluate("window.isSecureContext"), "reg:", page.evaluate("navigator.serviceWorker.getRegistration().then(r => r ? (r.active ? 'active' : r.installing ? 'installing' : 'waiting') : 'none')"))
    for _ in range(30):
        if page.evaluate("navigator.serviceWorker.controller !== null"): break
        page.wait_for_timeout(500)
    print("controlled before offline:", page.evaluate("navigator.serviceWorker.controller !== null"))
    page.screenshot(path=f"{HERE}/shots/11-dark-home.png")
    ctx.set_offline(True)
    page2 = ctx.new_page()
    page2.on("pageerror", lambda e: errs.append(str(e)))
    page2.goto(origin + "/?fresh=1#/ibps", timeout=15000)
    page = page2
    page.locator("#doc-signature").wait_for(timeout=10000)
    page.click("#doc-signature >> text=try a sample")
    page.locator("#doc-signature .verdict-h").wait_for(timeout=20000)
    print("offline verdict:", page.locator("#doc-signature .verdict-h").inner_text())
    page.locator("#doc-signature").screenshot(path=f"{HERE}/shots/12-dark-offline-signature.png")
    print("controller:", page.evaluate("Boolean(navigator.serviceWorker.controller)"))
    print("errors:", errs)
    b.close()
if srv:
    srv.shutdown()
