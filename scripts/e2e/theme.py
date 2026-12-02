# Light/dark toggle: follows the system, flips on click, survives a reload, no CSP errors.
# Pass a built _site/ folder or a live URL.
import functools, http.server, os, sys, threading
from playwright.sync_api import sync_playwright

SITE = sys.argv[1]
HERE = os.path.dirname(os.path.abspath(__file__))
os.makedirs(f"{HERE}/shots", exist_ok=True)

class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, ".js": "text/javascript", ".mjs": "text/javascript"}

if SITE.startswith("http"):
    srv, BASE = None, SITE.rstrip("/") + "/"
else:
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Q, directory=SITE))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    BASE = f"http://127.0.0.1:{srv.server_port}/"

LIGHT, DARK = "rgb(243, 238, 227)", "rgb(14, 26, 46)"
fails = []
def check(cond, msg):
    print(("ok   " if cond else "FAIL ") + msg)
    if not cond: fails.append(msg)

with sync_playwright() as p:
    b = p.chromium.launch(channel="chrome", headless=True)
    for system in ("light", "dark"):
        ctx = b.new_context(color_scheme=system, viewport={"width": 1100, "height": 800})
        page = ctx.new_page()
        errs = []
        page.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)
        page.on("pageerror", lambda e: errs.append(str(e)))
        page.goto(BASE)
        bg = lambda: page.evaluate("getComputedStyle(document.body).backgroundColor")
        start = LIGHT if system == "light" else DARK
        flipped = DARK if system == "light" else LIGHT
        check(bg() == start, f"[{system} system] starts {system}")
        label = page.get_attribute("#theme", "aria-label")
        check(label == ("Switch to dark mode" if system == "light" else "Switch to light mode"), f"[{system} system] button says: {label}")
        page.click("#theme")
        check(bg() == flipped, f"[{system} system] click flips the page")
        page.reload()
        check(bg() == flipped, f"[{system} system] choice survives a reload")
        page.goto(BASE + "#/ibps")
        page.click("#doc-signature >> text=try a sample")
        page.locator("#doc-signature .verdict-h").wait_for(timeout=20000)
        page.screenshot(path=f"{HERE}/shots/theme-{system}-system-flipped.png")
        page.click("#theme")
        check(bg() == start, f"[{system} system] second click flips back")
        check(not errs, f"[{system} system] no console errors {errs[:2]}")
        ctx.close()
    b.close()
if srv:
    srv.shutdown()
sys.exit(1 if fails else 0)
