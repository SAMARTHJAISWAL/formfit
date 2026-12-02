import { EXAMS, GROUPS, CHECKED_ON } from "./presets.js";
import { checkFile, kindOf, wantsPdf } from "./plan.js";
import { loadImageFile, rotate, fitImage, fitPdf, findInk, fitAspect, cropAspect } from "./imaging.js";
import { pdfToCanvases } from "./pdfpages.js";
import { Cropper } from "./crop.js";
import { sampleFor } from "./samples.js";
import { icon, kindIcon } from "./icons.js";

const $ = (sel, root = document) => root.querySelector(sel);

// An icon as a DOM node, for el() children.
function ic(name, size = 20) {
  const t = document.createElement("template");
  t.innerHTML = icon(name, size);
  return t.content.firstChild;
}

function el(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === "class") e.className = v;
    else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v === true ? "" : v);
  }
  for (const k of kids.flat(Infinity)) {
    if (k == null || k === false) continue;
    e.append(k instanceof Node ? k : document.createTextNode(String(k)));
  }
  return e;
}

const store = {
  get(k) {
    try {
      return localStorage.getItem(`formfit:${k}`);
    } catch {
      return null;
    }
  },
  set(k, v) {
    try {
      localStorage.setItem(`formfit:${k}`, v);
    } catch {
      /* private mode: fine */
    }
  },
};

const fmtSize = (b) => (b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${(b / 1024).toFixed(1)} KB`);
const fmtDate = (iso) => (iso ? iso.split("-").reverse().join("/") : "");
const todayIso = () => {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};
const fmtChecked = (iso) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

const PAPER_KINDS = new Set(["signature", "thumb", "fingers", "declaration"]);
const KIND_WORD = {
  photo: "photo",
  postcard: "photo",
  signature: "signature",
  thumb: "thumb impression",
  fingers: "finger impressions",
  declaration: "declaration",
  document: "document",
};

const range = (a, b) => (a && b ? `${a}–${b}` : a ? `at least ${a}` : b ? `up to ${b}` : null);

function ruleChips(doc) {
  const chips = [];
  const formats = [...new Set((doc.formats || []).map((x) => (/^jpe?g$/i.test(x) ? "JPG" : x.toUpperCase())))];
  if (formats.length) chips.push(formats.join(" or "));
  const kb = range(doc.min_kb, doc.max_kb);
  if (kb) chips.push(`${kb} KB`);
  if (doc.width_px && doc.height_px) chips.push(`${doc.width_px} × ${doc.height_px} px`);
  else {
    const w = range(doc.min_width_px, doc.max_width_px);
    const h = range(doc.min_height_px, doc.max_height_px);
    if (w && w === h) chips.push(`${w} px each side`);
    else {
      if (w) chips.push(`width ${w} px`);
      if (h) chips.push(`height ${h} px`);
    }
  }
  if (doc.width_cm && doc.height_cm) chips.push(`${doc.width_cm} × ${doc.height_cm} cm`);
  if (doc.max_width_cm && doc.max_height_cm) chips.push(`within ${doc.max_width_cm} × ${doc.max_height_cm} cm`);
  if (doc.dpi) chips.push(`${doc.dpi} dpi`);
  const dpiRange = range(doc.min_dpi, doc.max_dpi);
  if (dpiRange) chips.push(`${dpiRange} dpi`);
  return chips;
}

// ---------- exam picker ----------

const haystack = (e) => [e.name, e.short, e.body, ...(e.exams_covered || []), ...(e.keywords || [])].join(" ").toLowerCase();

const GROUP_ICON = { central: "government", banking: "bank", entrance: "entrance", documents: "documents" };
const KIND_NAME = { photo: "photo", signature: "signature", thumb: "thumb or finger impressions", declaration: "handwritten declaration", document: "documents" };

const GROUP_TAG = { central: "Govt job", banking: "Bank exam", entrance: "Entrance", documents: "Document" };
// Cover colours in a fixed order, so each exam keeps its colour as the list is filtered.
const COLORS = ["teal", "maroon", "navy", "amber", "purple", "forest", "crimson", "slate"];
const colorOf = (exam) => `c-${COLORS[Math.max(0, EXAMS.indexOf(exam)) % COLORS.length]}`;

const kbText = (d) => (d.min_kb && d.max_kb ? `${d.min_kb}–${d.max_kb}` : d.max_kb ? `≤${d.max_kb}` : d.min_kb ? `≥${d.min_kb}` : null);

// The cover's bottom bar: photo and signature limits, the two uploads everyone needs.
// Kept short so it fits a phone-width tile: "Photo 20–50 · Sign 10–20 KB".
function specBar(e) {
  const photo = e.documents.find((d) => kindOf(d) === "photo");
  const sign = e.documents.find((d) => kindOf(d) === "signature");
  const pk = photo?.upload ? kbText(photo) : null;
  const sk = sign ? kbText(sign) : null;
  if (!pk && !sk && photo?.width_px && sign?.width_px) {
    return ["Photo ", el("b", {}, `${photo.width_px}×${photo.height_px}`), " · Sign ", el("b", {}, `${sign.width_px}×${sign.height_px}`), " px"];
  }
  const parts = [];
  if (photo) parts.push(photo.upload ? (pk ? ["Photo ", el("b", {}, pk)] : null) : ["Photo ", el("b", {}, "live")]);
  if (sk) parts.push(["Sign ", el("b", {}, sk)]);
  const kept = parts.filter(Boolean);
  if (kept.length && (pk || sk)) kept[kept.length - 1].push(" KB");
  // Each part stays on one line; a narrow tile wraps only between them.
  return kept.flatMap((p, i) => [...(i ? [" · "] : []), el("span", { class: "nw" }, p)]);
}

// One exam tile, drawn like a small cover: tag, name, cycle, upload icons, size bar.
function examChip(e) {
  const kinds = [...new Set(e.documents.filter((d) => d.upload).map((d) => kindIcon(kindOf(d))))];
  return el("a", { class: `exam-chip cover ${colorOf(e)}`, href: `#/${e.id}` },
    el("span", { class: "ptag", "aria-hidden": "true" }, GROUP_TAG[e.group] || "Form"),
    el("strong", { class: "ptitle" }, e.short),
    e.sub ? el("span", { class: "pacc" }, e.sub) : null,
    el("span", { class: "kinds", "aria-hidden": "true" }, kinds.map((k) => {
      const wrap = el("span", { title: KIND_NAME[k] });
      wrap.append(ic(k, 18));
      return wrap;
    })),
    el("span", { class: "bar" }, specBar(e)),
    el("span", { class: "sr-only" }, `. Uploads: ${kinds.map((k) => KIND_NAME[k]).join(", ")}`),
  );
}

function renderPicker(filter = "") {
  const box = $("#groups");
  box.replaceChildren();
  const q = filter.trim().toLowerCase();
  let shown = 0;
  for (const g of GROUPS) {
    const exams = EXAMS.filter((e) => e.group === g.id && (!q || haystack(e).includes(q)));
    if (!exams.length) continue;
    shown += exams.length;
    box.append(
      el("div", { class: "group" },
        el("h3", {}, ic(GROUP_ICON[g.id] || "custom", 18), g.label),
        el("div", { class: "chips" }, exams.map(examChip)),
      ),
    );
  }
  box.append(
    el("div", { class: "group" },
      el("h3", {}, ic("custom", 18), "Anything else"),
      el("div", { class: "chips" },
        el("a", { class: "exam-chip custom", href: "#/custom" }, ic("custom", 26), el("strong", { class: "ptitle" }, "Any other form"), el("span", { class: "pacc" }, "type in your sizes")),
      ),
    ),
  );
  $("#no-match").hidden = shown > 0 || !q;
}

// ---------- one document card ----------

const hasFiles = (e) => [...(e.dataTransfer?.types || [])].includes("Files");

const ICONS = {
  left: '<path d="M4 4v6h6"/><path d="M5.5 15a7.5 7.5 0 1 0 1.7-7.8L4 10"/>',
  right: '<path d="M20 4v6h-6"/><path d="M18.5 15a7.5 7.5 0 1 1-1.7-7.8L20 10"/>',
};

function iconButton(label, symbol, onclick) {
  const b = el("button", { type: "button", class: "btn icon", title: label, "aria-label": label, onclick });
  if (ICONS[symbol]) {
    b.innerHTML = `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[symbol]}</svg>`;
  } else {
    b.textContent = symbol;
  }
  return b;
}

function toggle(label, checked, onchange) {
  const input = el("input", { type: "checkbox", checked: checked || null, onchange: (e) => onchange(e.target.checked) });
  return el("label", { class: "toggle" }, input, el("span", {}, label));
}

class DocCard {
  constructor(exam, doc) {
    this.exam = exam;
    this.doc = doc;
    this.kind = kindOf(doc);
    const formats = (doc.formats || []).map((s) => s.toLowerCase());
    this.pdfMode = wantsPdf(doc) || (this.kind === "document" && formats.includes("pdf"));
    this.paper = PAPER_KINDS.has(this.kind);
    this.src = null;
    this.pages = [];
    this.before = null;
    this.token = 0;
    this.timer = 0;
    this.url = null;
    this.opts = {
      clean: this.paper,
      gray: false,
      strip: !!doc.name_and_date_on_photo,
      name: store.get("name") || "",
      date: todayIso(),
    };
    this.root = this.#build();
  }

  destroy() {
    clearTimeout(this.timer);
    this.token++;
    if (this.url) URL.revokeObjectURL(this.url);
  }

  #build() {
    const d = this.doc;
    const live = d.upload === false;
    const root = el("article", { class: `doc kind-${this.kind}${live ? " live-only" : ""}`, id: `doc-${d.id}` });
    root.append(
      el("header", { class: "doc-head" },
        el("span", { class: "doc-icon", "aria-hidden": "true" }, ic(live ? "camera" : this.pdfMode ? "document" : kindIcon(this.kind), 22)),
        el("h3", {}, d.label),
        d.required === false ? el("span", { class: "tag" }, "if it applies to you") : null,
      ),
      el("ul", { class: "rules", "aria-label": "Upload rules" }, ruleChips(d).map((c) => el("li", {}, c))),
    );
    const notes = [...(d.notes || [])];
    if (d.name_and_date_on_photo) notes.unshift("Your name and the date the photo was taken must be printed on it. formfit adds them in a white band at the bottom.");
    if (notes.length) root.append(el("ul", { class: "notes" }, notes.map((n) => el("li", {}, n))));
    if (d.quote) {
      root.append(el("details", { class: "quote" }, el("summary", {}, "What the notice says"), el("blockquote", {}, `“${d.quote}”`)));
    }
    if (this.kind === "declaration" && this.exam.declaration_text) {
      const text = this.exam.declaration_text;
      const copy = el("button", {
        type: "button",
        class: "btn link",
        onclick: async (e) => {
          try {
            await navigator.clipboard.writeText(text);
            e.target.textContent = "Copied";
          } catch {
            e.target.textContent = "Select and copy the text";
          }
        },
      }, "Copy text");
      root.append(
        el("div", { class: "decl" },
          el("p", { class: "decl-h" }, "Write this by hand, in English, then photograph it:"),
          el("blockquote", {}, text),
          copy,
        ),
      );
    }
    if (d.upload === false) {
      root.append(
        el("p", { class: "live" },
          d.live_note ||
            "Nothing to upload here: the form takes this photo live through your webcam or phone camera. Face a plain, light wall in good light, with no cap or dark glasses.",
        ),
      );
      return root;
    }
    this.input = el("input", {
      type: "file",
      accept: this.pdfMode ? "image/*,application/pdf,.pdf" : "image/*",
      multiple: this.pdfMode || null,
      hidden: true,
      onchange: (e) => this.#files([...e.target.files]),
    });
    this.pickBtn = el("button", { type: "button", class: "btn primary", onclick: () => this.input.click() },
      this.pdfMode ? "Choose pages or a PDF" : `Choose ${KIND_WORD[this.kind]}`);
    this.drop = el("div", { class: "drop" },
      this.pickBtn,
      el("span", { class: "muted drop-hint" }, "or drop it here ·"),
      el("button", { type: "button", class: "btn link", onclick: () => this.#sample() }, "try a sample"),
      this.input,
    );
    root.append(this.drop);
    root.addEventListener("dragover", (e) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      root.classList.add("over");
    });
    root.addEventListener("dragleave", (e) => {
      if (!root.contains(e.relatedTarget)) root.classList.remove("over");
    });
    root.addEventListener("drop", (e) => {
      root.classList.remove("over");
      if (!hasFiles(e)) return;
      e.preventDefault();
      this.#files([...e.dataTransfer.files]);
    });
    this.status = el("p", { class: "status", role: "status" });
    this.err = el("p", { class: "error", role: "alert", hidden: true });
    this.editor = el("div", { class: "editor", hidden: true });
    root.append(this.status, this.err, this.editor);
    return root;
  }

  #error(msg) {
    this.err.textContent = msg || "";
    this.err.hidden = !msg;
  }

  async #files(files) {
    if (!files.length) return;
    this.#error(null);
    try {
      if (this.pdfMode) {
        await this.#addPages(files);
      } else {
        const f = files[0];
        this.status.textContent = "Opening…";
        const src = await loadImageFile(f);
        this.before = { bytes: f.size, width: src.width, height: src.height };
        this.useSource(src);
      }
    } catch (e) {
      this.#error(e.message);
    } finally {
      this.status.textContent = "";
      this.input.value = "";
    }
  }

  #sample() {
    this.#error(null);
    this.before = null;
    if (this.pdfMode) {
      this.pages = [{ canvas: sampleFor("document"), name: "Sample page" }];
      this.#showPdfEditor();
    } else {
      this.useSource(sampleFor(this.kind));
    }
  }

  // ----- image mode -----

  useSource(src) {
    this.src = src;
    if (!this.cropper) this.#buildImageEditor();
    this.editor.hidden = false;
    this.pickBtn.textContent = `Choose another ${KIND_WORD[this.kind]}`;
    this.cropper.aspect = cropAspect(this.doc, this.opts.strip);
    this.cropper.setImage(src, this.#inkCrop());
  }

  #inkCrop() {
    if (!this.paper) return null;
    const ink = findInk(this.src);
    return ink ? fitAspect(ink, this.cropper.aspect, this.src.width, this.src.height) : null;
  }

  #buildImageEditor() {
    const cropRoot = el("div");
    this.cropper = new Cropper(cropRoot, { onChange: () => this.#schedule(), label: `Crop area for ${this.doc.label}` });
    this.cropper.showFaceGuide(this.kind === "photo" || this.kind === "postcard");
    const tools = el("div", { class: "tools" },
      iconButton("Rotate left", "left", () => this.#rotate(-1)),
      iconButton("Rotate right", "right", () => this.#rotate(1)),
      iconButton("Crop tighter", "+", () => this.cropper.zoom(1 / 1.1)),
      iconButton("Crop wider", "−", () => this.cropper.zoom(1.1)),
      this.paper
        ? el("button", { type: "button", class: "btn", onclick: () => this.#trim() }, "Fit to ink")
        : null,
    );
    const left = el("div", { class: "edit-left" },
      el("p", { class: "edit-h" }, "Adjust"),
      el("p", { class: "hint" }, this.kind === "photo" || this.kind === "postcard"
        ? "Drag the box so your face fills the oval. Drag a corner to resize."
        : "Drag the box around the ink. Drag a corner to resize."),
      cropRoot,
      tools,
    );
    if (this.paper) {
      left.append(el("div", { class: "toggles" },
        toggle("Whiten the paper (removes shadows)", this.opts.clean, (v) => {
          this.opts.clean = v;
          this.#schedule();
        }),
      ));
    }
    if (this.opts.strip) left.append(this.#stripFields());
    this.out = el("div", { class: "result" });
    this.editor.append(left, this.out);
  }

  #stripFields() {
    const name = el("input", {
      type: "text",
      value: this.opts.name,
      placeholder: "As written in the form",
      autocomplete: "name",
      oninput: (e) => {
        this.opts.name = e.target.value;
        store.set("name", e.target.value);
        this.#schedule();
      },
    });
    const date = el("input", {
      type: "date",
      value: this.opts.date,
      max: todayIso(),
      oninput: (e) => {
        this.opts.date = e.target.value;
        this.#schedule();
      },
    });
    return el("div", { class: "strip-fields" },
      el("label", {}, el("span", {}, "Your name"), name),
      el("label", {}, el("span", {}, "Date the photo was taken"), date),
    );
  }

  #rotate(dir) {
    this.src = rotate(this.src, dir);
    this.before = this.before && { ...this.before, width: this.src.width, height: this.src.height };
    this.cropper.setImage(this.src, this.#inkCrop());
  }

  #trim() {
    const box = this.#inkCrop();
    if (!box) {
      this.#error("Couldn't find any ink on the paper. Drag the box by hand.");
      return;
    }
    this.#error(null);
    this.cropper.setImage(this.src, box);
  }

  // ----- PDF mode -----

  async #addPages(files) {
    let bytes = this.before?.bytes || 0;
    for (const f of files) {
      if (f.type === "application/pdf" || /\.pdf$/i.test(f.name)) {
        this.status.textContent = `Reading ${f.name}…`;
        const canvases = await pdfToCanvases(f);
        canvases.forEach((canvas, i) => this.pages.push({ canvas, name: `${f.name} · page ${i + 1}` }));
      } else {
        this.status.textContent = `Opening ${f.name}…`;
        this.pages.push({ canvas: await loadImageFile(f), name: f.name });
      }
      bytes += f.size;
    }
    this.before = { bytes };
    this.#showPdfEditor();
  }

  #showPdfEditor() {
    if (!this.pageList) {
      this.pageList = el("ol", { class: "pages" });
      const left = el("div", { class: "edit-left" },
        el("p", { class: "edit-h" }, "Pages"),
        el("p", { class: "hint" }, "Pages go into one PDF in this order. Add more pages with the button above."),
        this.pageList,
        el("div", { class: "toggles" },
          toggle("Whiten the paper (phone photos of documents)", this.opts.clean, (v) => {
            this.opts.clean = v;
            this.#schedule();
          }),
          toggle("Black and white (smaller file)", this.opts.gray, (v) => {
            this.opts.gray = v;
            this.#schedule();
          }),
        ),
      );
      this.out = el("div", { class: "result" });
      this.editor.append(left, this.out);
    }
    this.editor.hidden = false;
    this.pickBtn.textContent = "Add more pages";
    this.#renderPages();
    this.#schedule();
  }

  #renderPages() {
    const n = this.pages.length;
    this.pageList.replaceChildren(
      ...this.pages.map((p, i) => {
        const thumb = document.createElement("canvas");
        const k = 72 / Math.max(p.canvas.width, p.canvas.height);
        thumb.width = Math.max(1, Math.round(p.canvas.width * k));
        thumb.height = Math.max(1, Math.round(p.canvas.height * k));
        thumb.getContext("2d").drawImage(p.canvas, 0, 0, thumb.width, thumb.height);
        const act = (fn) => () => {
          fn();
          this.#renderPages();
          this.#schedule();
        };
        return el("li", {},
          thumb,
          el("span", { class: "pname" }, p.name),
          el("span", { class: "pact" },
            iconButton("Move up", "↑", act(() => i > 0 && this.pages.splice(i - 1, 0, ...this.pages.splice(i, 1)))),
            iconButton("Move down", "↓", act(() => i < n - 1 && this.pages.splice(i + 1, 0, ...this.pages.splice(i, 1)))),
            iconButton("Rotate", "right", act(() => (p.canvas = rotate(p.canvas, 1)))),
            iconButton("Remove", "✕", act(() => this.pages.splice(i, 1))),
          ),
        );
      }),
    );
    if (!n) {
      this.editor.hidden = true;
      this.pickBtn.textContent = "Choose pages or a PDF";
      this.before = null;
    }
  }

  // ----- output -----

  #schedule() {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.#process(), 180);
  }

  async #process() {
    const t = ++this.token;
    if (this.pdfMode ? !this.pages.length : !this.src) return;
    this.out.classList.add("busy");
    try {
      const r = this.pdfMode
        ? await fitPdf(this.pages, this.doc, { clean: this.opts.clean, gray: this.opts.gray, title: this.doc.label })
        : await fitImage(this.src, this.cropper.get(), this.doc, {
            clean: this.paper && this.opts.clean,
            strip: this.opts.strip ? { name: this.opts.name, date: fmtDate(this.opts.date) } : null,
          });
      if (t !== this.token) return;
      this.#error(null);
      this.#show(r);
    } catch (e) {
      if (t !== this.token) return;
      this.out.replaceChildren();
      this.#error(
        e.code === "too-big"
          ? `Even at the lowest quality this comes to ${fmtSize(e.detail.smallestBytes)}, over the limit. ${this.pdfMode ? "Turn on black and white, or remove a page." : "Crop tighter or use a plainer background."}`
          : e.message,
      );
    } finally {
      if (t === this.token) this.out.classList.remove("busy");
    }
  }

  #show(r) {
    const type = this.pdfMode ? "application/pdf" : "image/jpeg";
    const ext = this.pdfMode ? "pdf" : "jpg";
    if (this.url) URL.revokeObjectURL(this.url);
    this.url = URL.createObjectURL(new Blob([r.bytes], { type }));
    // Some portals (UPSC) insist on exact file names.
    const fileName = this.doc.file_name ? `${this.doc.file_name}.${ext}` : `${this.exam.id}-${this.doc.id}.${ext}`.replace(/_/g, "-");
    const checks = checkFile(this.doc, { bytes: r.bytes.length, type, width: this.pdfMode ? 0 : r.width, height: this.pdfMode ? 0 : r.height, dpi: r.dpi });
    if (this.opts.strip && !this.pdfMode) {
      const ok = Boolean(this.opts.name.trim() && this.opts.date);
      checks.push({ id: "strip", label: "Name and date", ok, detail: ok ? `${this.opts.name.trim().toUpperCase()}, ${fmtDate(this.opts.date)}` : "type your name and the photo date on the left" });
    }
    const facts = [`quality ${Math.round(r.quality * 100)}%`];
    if (this.pdfMode) facts.unshift(`${r.pages} page${r.pages === 1 ? "" : "s"}`);
    else facts.unshift(`${r.width} × ${r.height} px`);
    if (r.padded) facts.push("blank padding added to reach the minimum size");
    let preview;
    if (this.pdfMode) {
      preview = r.preview;
      preview.setAttribute("aria-label", "First page of your PDF");
    } else {
      preview = el("img", { src: this.url, alt: `Your ${KIND_WORD[this.kind]}, ready to upload`, width: r.width, height: r.height });
    }
    const allOk = checks.every((c) => c.ok);
    this.out.replaceChildren(
      el("p", { class: "edit-h" }, "Your file"),
      el("div", { class: `preview kind-${this.kind}` }, preview),
      el("div", { class: "verdict" },
        el("p", { class: `verdict-h ${allOk ? "ok" : "bad"}` }, allOk ? "Ready to upload" : "Not ready yet"),
        kbMeter(this.doc, r.bytes.length),
        el("ul", { class: "checks" },
          checks.map((c) =>
            el("li", { class: c.ok ? "ok" : "bad" },
              el("span", { class: "mark", "aria-hidden": "true" }, c.ok ? "✓" : "✗"),
              el("span", {}, el("strong", {}, `${c.label}: `), c.detail),
            ),
          ),
        ),
        el("p", { class: "facts" }, facts.join(" · ")),
        this.before
          ? el("p", { class: "before" }, `Your original: ${fmtSize(this.before.bytes)}${this.before.width ? ` · ${this.before.width} × ${this.before.height} px` : ""}`)
          : null,
        el("a", { class: `btn primary download${allOk ? "" : " muted-btn"}`, href: this.url, download: fileName }, `Download ${ext.toUpperCase()} · ${fmtSize(r.bytes.length)}`),
      ),
    );
  }
}

// The allowed KB window as a band, with a dot where the file landed.
// Returns null when the rule sets no KB limit.
function kbMeter(doc, bytes) {
  const min = doc.min_kb || 0;
  const max = doc.max_kb;
  if (!max && !min) return null;
  const kb = bytes / 1024;
  const top = Math.max(max ? max * 1.25 : min * 2, kb * 1.05);
  const pct = (v) => `${Math.min(100, Math.max(0, (v / top) * 100)).toFixed(2)}%`;
  const inside = kb >= min && (!max || bytes <= max * 1000);
  const band = el("span", { class: "meter-ok" });
  band.style.left = pct(min);
  band.style.width = `calc(${pct(max || top)} - ${pct(min)})`;
  const dot = el("span", { class: "meter-dot", title: `${kb.toFixed(1)} KB` });
  dot.style.left = pct(kb);
  const lo = el("span", {}, `${min} KB`);
  lo.style.left = pct(min);
  const hi = max ? el("span", {}, `${max} KB`) : null;
  if (hi) hi.style.left = pct(max);
  const range = max ? (min ? `${min}–${max} KB` : `up to ${max} KB`) : `at least ${min} KB`;
  return el("div", {
    class: `meter${inside ? "" : " bad"}`,
    role: "img",
    "aria-label": `${kb.toFixed(1)} KB, ${inside ? "inside" : "outside"} the allowed ${range}`,
  },
    el("div", { class: "meter-track" }, band, dot),
    el("div", { class: "meter-scale" }, lo, hi),
  );
}

// ---------- exam page ----------

let cards = [];

function sourceLine(exam) {
  const s = exam.source || {};
  const label = exam.source_label || s.title || "the official notice";
  return [
    "Rules from ",
    s.url ? el("a", { href: s.url, rel: "noopener noreferrer", target: "_blank" }, label) : label,
    `, checked ${fmtChecked(exam.checked_on || CHECKED_ON)}. `,
    el("strong", {}, "Always confirm with your official notification."),
  ];
}

// The exam page: a cover banner (tag, title, accent, kicker, bar), then the content.
function showExam(head, ...content) {
  for (const c of cards) c.destroy();
  cards = [];
  const sec = $("#exam");
  const banner = el("header", { class: `exam-banner cover ${head.color || "c-navy"}` },
    el("div", { class: "in" },
      el("span", { class: "ptag" }, head.tag),
      el("h2", { tabindex: "-1" }, el("span", { class: "ptitle" }, head.title)),
      head.sub ? el("p", { class: "pacc" }, head.sub) : null,
      head.kicker ? el("p", { class: "kicker" }, head.kicker) : null,
    ),
    head.bar ? el("p", { class: "bar" }, head.bar) : null,
  );
  sec.replaceChildren(
    ...[
      el("a", { class: "back", href: "#pick", onclick: (e) => {
        e.preventDefault();
        history.pushState("", "", location.pathname + location.search);
        closeExam();
      } }, "← All exams"),
      banner,
      el("p", { class: "exam-trust" }, ic("shield", 18), "Your files stay on this device. Nothing is uploaded."),
      ...content,
    ].filter(Boolean),
  );
  sec.hidden = false;
  $("#pick").hidden = true;
  $(".hero").classList.add("small");
  $(".steps").hidden = true;
  window.scrollTo({ top: sec.offsetTop - 12, behavior: "instant" });
  $("h2", sec).focus?.();
}

function closeExam() {
  for (const c of cards) c.destroy();
  cards = [];
  $("#exam").hidden = true;
  $("#exam").replaceChildren();
  $("#pick").hidden = false;
  $(".hero").classList.remove("small");
  $(".steps").hidden = false;
  document.title = "formfit — exam form photo, signature and PDF resizer";
}

function openExam(exam) {
  const list = el("div", { class: "docs" });
  for (const doc of exam.documents) {
    const card = new DocCard(exam, doc);
    cards.push(card);
    list.append(card.root);
  }
  showExam(
    {
      tag: `Upload rules · ${GROUP_TAG[exam.group] || "Form"}`,
      title: exam.short,
      sub: exam.sub,
      kicker: exam.covers?.length ? `Covers ${exam.covers.join(", ")}` : null,
      bar: sourceLine(exam),
      color: colorOf(exam),
    },
    exam.confidence === "low"
      ? el("p", { class: "caveat" }, "We couldn't confirm every number from the official notice. Check it before you upload.")
      : null,
    exam.note ? el("p", { class: "caveat" }, exam.note) : null,
    list,
  );
  document.title = `${exam.short} photo and signature size · formfit`;
}

// ---------- "any other form" ----------

const CUSTOM_KINDS = [
  { id: "photo", label: "Photo", formats: ["jpg"] },
  { id: "signature", label: "Signature", formats: ["jpg"] },
  { id: "left_thumb", label: "Thumb impression", formats: ["jpg"] },
  { id: "declaration", label: "Handwritten declaration", formats: ["jpg"] },
  { id: "document_jpg", label: "Document as JPG", formats: ["jpg"], kind: "document" },
  { id: "document", label: "Document as PDF", formats: ["pdf"] },
];

function openCustom() {
  const exam = { id: "custom", name: "Any other form", short: "Custom" };
  const val = {
    kind: store.get("c.kind") || "photo",
    min_kb: store.get("c.min") || "",
    max_kb: store.get("c.max") || "",
    width_px: store.get("c.w") || "",
    height_px: store.get("c.h") || "",
    strip: false,
  };
  const slot = el("div", { class: "docs" });
  let card = null;
  const n = (v) => (v === "" || v == null ? null : Number(v));
  const apply = () => {
    const k = CUSTOM_KINDS.find((x) => x.id === val.kind) || CUSTOM_KINDS[0];
    const doc = {
      id: k.id,
      kind: k.kind,
      label: k.label,
      formats: k.formats,
      min_kb: n(val.min_kb),
      max_kb: n(val.max_kb),
      width_px: k.formats[0] === "pdf" ? null : n(val.width_px),
      height_px: k.formats[0] === "pdf" ? null : n(val.height_px),
      name_and_date_on_photo: k.id === "photo" && val.strip,
    };
    const old = card;
    old?.destroy();
    card = new DocCard(exam, doc);
    cards = [card];
    slot.replaceChildren(card.root);
    if (old?.src && !card.pdfMode && kindOf(doc) === old.kind) card.useSource(old.src);
  };
  const field = (label, key, attrs = {}) =>
    el("label", {}, el("span", {}, label),
      el("input", { type: "number", min: "1", step: "any", inputmode: "decimal", value: val[key], ...attrs, oninput: (e) => {
        val[key] = e.target.value;
        store.set(`c.${{ min_kb: "min", max_kb: "max", width_px: "w", height_px: "h" }[key]}`, e.target.value);
      } }));
  const form = el("form", { class: "custom-form", onsubmit: (e) => {
    e.preventDefault();
    apply();
  } },
    el("label", {}, el("span", {}, "What is it?"),
      el("select", { onchange: (e) => {
        val.kind = e.target.value;
        store.set("c.kind", val.kind);
      } }, CUSTOM_KINDS.map((k) => el("option", { value: k.id, selected: k.id === val.kind || null }, k.label)))),
    field("Min KB", "min_kb", { placeholder: "e.g. 20" }),
    field("Max KB", "max_kb", { placeholder: "e.g. 50" }),
    field("Width px", "width_px", { placeholder: "optional" }),
    field("Height px", "height_px", { placeholder: "optional" }),
    el("label", { class: "toggle" }, el("input", { type: "checkbox", onchange: (e) => (val.strip = e.target.checked) }), el("span", {}, "Print name and date on the photo")),
    el("button", { class: "btn primary", type: "submit" }, "Use these rules"),
  );
  showExam(
    {
      tag: "Upload rules · your notice",
      title: "Any other form",
      sub: "type in the sizes yourself",
      bar: "Use the numbers from your form's notice. Leave a box empty if it doesn't say.",
      color: "c-slate",
    },
    form,
    slot,
  );
  apply();
  document.title = "Custom size · formfit";
}

// ---------- routing ----------

function route() {
  if (!location.hash.startsWith("#/")) {
    if (!location.hash) closeExam();
    return;
  }
  const id = decodeURIComponent(location.hash.slice(2));
  if (id === "custom") return openCustom();
  const exam = EXAMS.find((e) => e.id === id || (e.aliases || []).includes(id));
  if (exam) openExam(exam);
  else closeExam();
}

$("#q").addEventListener("input", (e) => renderPicker(e.target.value));
$("#q").addEventListener("keydown", (e) => {
  if (e.key !== "Enter") return;
  const first = $("#groups .exam-chip");
  if (first) location.hash = first.getAttribute("href");
});
window.addEventListener("hashchange", route);
window.addEventListener("popstate", route);
// ---------- light / dark ----------

const THEME_ICONS = {
  // Shown while dark: switch to light.
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  // Shown while light: switch to dark.
  moon: '<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z"/>',
};
const darkQuery = matchMedia("(prefers-color-scheme: dark)");
const themeNow = () => document.documentElement.dataset.theme || (darkQuery.matches ? "dark" : "light");

function paintTheme() {
  const dark = themeNow() === "dark";
  const label = dark ? "Switch to light mode" : "Switch to dark mode";
  const btn = $("#theme");
  btn.setAttribute("aria-label", label);
  btn.title = label;
  btn.innerHTML = `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${dark ? THEME_ICONS.sun : THEME_ICONS.moon}</svg>`;
  $('meta[name="theme-color"]').content = dark ? "#0e1a2e" : "#f3eee3";
}

$("#theme").addEventListener("click", () => {
  const next = themeNow() === "dark" ? "light" : "dark";
  document.documentElement.dataset.theme = next;
  store.set("theme", next);
  paintTheme();
});
darkQuery.addEventListener("change", paintTheme);
paintTheme();

renderPicker();
route();

if ("serviceWorker" in navigator && !/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname)) {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}
