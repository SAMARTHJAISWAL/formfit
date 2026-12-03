// Apply the saved light/dark choice before the first paint. A separate file because
// the page's security policy forbids inline scripts. The toggle itself lives in app.js.
try {
  const t = localStorage.getItem("formfit:theme");
  if (t === "light" || t === "dark") document.documentElement.dataset.theme = t;
} catch {
  /* storage blocked: follow the system theme */
}
