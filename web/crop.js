// Crop box over a picture: drag to move, drag a corner to resize, optional locked aspect.
// Works with mouse, touch and keyboard. Coordinates are kept in source pixels.

const MIN = 24;

export class Cropper {
  /**
   * @param {HTMLElement} root empty container
   * @param {{onChange?: (crop: {x:number,y:number,w:number,h:number}) => void, label?: string}} opts
   */
  constructor(root, opts = {}) {
    this.root = root;
    this.onChange = opts.onChange || (() => {});
    this.aspect = null;
    this.src = null;
    this.crop = { x: 0, y: 0, w: 1, h: 1 };
    root.classList.add("crop");
    root.innerHTML = `
      <canvas class="crop-img" aria-hidden="true"></canvas>
      <div class="crop-box" tabindex="0" role="group" aria-label="${opts.label || "Crop area"}. Arrow keys move it, plus and minus resize it.">
        <svg class="crop-guide" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <ellipse cx="50" cy="44" rx="29" ry="33" />
        </svg>
        <span class="h nw" data-h="nw"></span><span class="h ne" data-h="ne"></span>
        <span class="h sw" data-h="sw"></span><span class="h se" data-h="se"></span>
      </div>`;
    this.view = root.querySelector(".crop-img");
    this.box = root.querySelector(".crop-box");
    this.guide = root.querySelector(".crop-guide");
    this.box.addEventListener("pointerdown", (e) => this.#down(e));
    this.box.addEventListener("keydown", (e) => this.#key(e));
  }

  /** Show a new picture. `initial` is an optional crop in source pixels. */
  setImage(src, initial = null) {
    this.src = src;
    const k = Math.min(1, 1000 / Math.max(src.width, src.height));
    this.view.width = Math.round(src.width * k);
    this.view.height = Math.round(src.height * k);
    const ctx = this.view.getContext("2d");
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(src, 0, 0, this.view.width, this.view.height);
    this.root.style.aspectRatio = `${src.width} / ${src.height}`;
    this.root.style.maxWidth = `calc(62vh * ${src.width / src.height})`;
    this.crop = initial ? this.#clamp(initial) : this.#centred();
    this.#paint();
    this.onChange(this.get());
  }

  setAspect(aspect, keepCentre = true) {
    this.aspect = aspect || null;
    if (!this.src) return;
    const c = this.crop;
    if (this.aspect) {
      let w = c.w;
      let h = w / this.aspect;
      if (h > this.src.height) {
        h = this.src.height;
        w = h * this.aspect;
      }
      if (w > this.src.width) {
        w = this.src.width;
        h = w / this.aspect;
      }
      const cx = keepCentre ? c.x + c.w / 2 : w / 2;
      const cy = keepCentre ? c.y + c.h / 2 : h / 2;
      this.crop = this.#clamp({ x: cx - w / 2, y: cy - h / 2, w, h });
    }
    this.#paint();
    this.onChange(this.get());
  }

  showFaceGuide(on) {
    this.guide.style.display = on ? "" : "none";
  }

  get() {
    const c = this.crop;
    return { x: Math.round(c.x), y: Math.round(c.y), w: Math.round(c.w), h: Math.round(c.h) };
  }

  // Largest box with the aspect, centred, nudged up a little for portraits (faces sit high).
  #centred() {
    const W = this.src.width;
    const H = this.src.height;
    if (!this.aspect) return { x: 0, y: 0, w: W, h: H };
    let w = W;
    let h = w / this.aspect;
    if (h > H) {
      h = H;
      w = h * this.aspect;
    }
    w *= 0.9;
    h *= 0.9;
    return this.#clamp({ x: (W - w) / 2, y: (H - h) / 2 - (H - h) * 0.15, w, h });
  }

  #clamp(c) {
    const W = this.src.width;
    const H = this.src.height;
    let { w, h } = c;
    w = Math.max(MIN, Math.min(w, W));
    h = Math.max(MIN, Math.min(h, H));
    if (this.aspect) {
      if (w / h > this.aspect) w = h * this.aspect;
      else h = w / this.aspect;
    }
    const x = Math.min(Math.max(0, c.x), W - w);
    const y = Math.min(Math.max(0, c.y), H - h);
    return { x, y, w, h };
  }

  #paint() {
    const { x, y, w, h } = this.crop;
    const W = this.src.width;
    const H = this.src.height;
    const s = this.box.style;
    s.left = `${(x / W) * 100}%`;
    s.top = `${(y / H) * 100}%`;
    s.width = `${(w / W) * 100}%`;
    s.height = `${(h / H) * 100}%`;
  }

  #down(e) {
    if (!this.src || e.button > 0) return;
    e.preventDefault();
    this.box.focus({ preventScroll: true });
    const rect = this.root.getBoundingClientRect();
    const k = this.src.width / rect.width;
    const handle = e.target.dataset?.h || null;
    const start = { ...this.crop };
    const px = e.clientX;
    const py = e.clientY;
    this.box.setPointerCapture(e.pointerId);
    this.root.classList.add("dragging");
    const move = (ev) => {
      const dx = (ev.clientX - px) * k;
      const dy = (ev.clientY - py) * k;
      if (!handle) {
        this.crop = this.#clamp({ ...start, x: start.x + dx, y: start.y + dy });
      } else {
        this.crop = this.#resize(start, handle, dx, dy);
      }
      this.#paint();
    };
    const up = () => {
      this.box.removeEventListener("pointermove", move);
      this.box.removeEventListener("pointerup", up);
      this.box.removeEventListener("pointercancel", up);
      this.root.classList.remove("dragging");
      this.onChange(this.get());
    };
    this.box.addEventListener("pointermove", move);
    this.box.addEventListener("pointerup", up);
    this.box.addEventListener("pointercancel", up);
  }

  // Resize from a corner with the opposite corner pinned.
  #resize(start, handle, dx, dy) {
    const W = this.src.width;
    const H = this.src.height;
    const east = handle.includes("e");
    const south = handle.includes("s");
    const ax = east ? start.x : start.x + start.w; // anchor
    const ay = south ? start.y : start.y + start.h;
    let w = start.w + (east ? dx : -dx);
    let h = start.h + (south ? dy : -dy);
    const maxW = east ? W - ax : ax;
    const maxH = south ? H - ay : ay;
    if (this.aspect) {
      w = Math.max(w, h * this.aspect);
      w = Math.min(w, maxW, maxH * this.aspect);
      w = Math.max(w, MIN);
      h = w / this.aspect;
    } else {
      w = Math.max(MIN, Math.min(w, maxW));
      h = Math.max(MIN, Math.min(h, maxH));
    }
    return { x: east ? ax : ax - w, y: south ? ay : ay - h, w, h };
  }

  #key(e) {
    if (!this.src) return;
    const step = (e.shiftKey ? 0.05 : 0.01) * Math.max(this.src.width, this.src.height);
    const c = { ...this.crop };
    const grow = (f) => {
      const w = c.w * f;
      const h = this.aspect ? w / this.aspect : c.h * f;
      return { x: c.x - (w - c.w) / 2, y: c.y - (h - c.h) / 2, w, h };
    };
    let next = null;
    if (e.key === "ArrowLeft") next = { ...c, x: c.x - step };
    else if (e.key === "ArrowRight") next = { ...c, x: c.x + step };
    else if (e.key === "ArrowUp") next = { ...c, y: c.y - step };
    else if (e.key === "ArrowDown") next = { ...c, y: c.y + step };
    else if (e.key === "+" || e.key === "=") next = grow(1.05);
    else if (e.key === "-" || e.key === "_") next = grow(1 / 1.05);
    if (!next) return;
    e.preventDefault();
    if (next.w > this.src.width || next.h > this.src.height) return;
    this.crop = this.#clamp(next);
    this.#paint();
    this.onChange(this.get());
  }

  /** Zoom the box around its centre: f < 1 tighter, f > 1 wider. */
  zoom(f) {
    if (!this.src) return;
    const c = this.crop;
    let w = c.w * f;
    let h = this.aspect ? w / this.aspect : c.h * f;
    if (w > this.src.width || h > this.src.height) {
      const k = Math.min(this.src.width / w, this.src.height / h);
      w *= k;
      h *= k;
    }
    this.crop = this.#clamp({ x: c.x + c.w / 2 - w / 2, y: c.y + c.h / 2 - h / 2, w, h });
    this.#paint();
    this.onChange(this.get());
  }
}
