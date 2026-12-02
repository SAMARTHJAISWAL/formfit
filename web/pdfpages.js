// Read PDFs into page canvases with a self-hosted pdf.js, loaded only when a PDF is dropped.

let lib = null;
const base = new URL("./vendor/", import.meta.url).href;

async function pdfjs() {
  if (!lib) {
    lib = await import("./vendor/pdf.min.mjs");
    lib.GlobalWorkerOptions.workerSrc = `${base}pdf.worker.min.mjs`;
  }
  return lib;
}

export const MAX_PAGES = 40;

/**
 * Render every page of a PDF file to a canvas at `dpi`.
 * @returns {Promise<HTMLCanvasElement[]>}
 */
export async function pdfToCanvases(file, { dpi = 150 } = {}) {
  const { getDocument } = await pdfjs();
  const data = new Uint8Array(await file.arrayBuffer());
  let task;
  let doc;
  try {
    task = getDocument({
      data,
      isEvalSupported: false,
      enableXfa: false,
      wasmUrl: `${base}wasm/`,
      standardFontDataUrl: `${base}standard_fonts/`,
      iccUrl: `${base}iccs/`,
    });
    doc = await task.promise;
  } catch (e) {
    task?.destroy();
    if (e?.name === "PasswordException") {
      throw new Error(`"${file.name}" is password-protected. Open it, print to PDF without a password, and try again.`);
    }
    throw new Error(`Couldn't read "${file.name}" as a PDF.`);
  }
  if (doc.numPages > MAX_PAGES) {
    task.destroy();
    throw new Error(`"${file.name}" has ${doc.numPages} pages; the limit is ${MAX_PAGES}.`);
  }
  const pages = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n);
    let viewport = page.getViewport({ scale: dpi / 72 });
    const long = Math.max(viewport.width, viewport.height);
    if (long > 2600) viewport = page.getViewport({ scale: (dpi / 72) * (2600 / long) });
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    await page.render({ canvas, viewport, background: "#ffffff" }).promise;
    page.cleanup();
    pages.push(canvas);
  }
  await task.destroy();
  return pages;
}
