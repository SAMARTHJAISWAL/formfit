// Build src/presets.js from the researched rules in data/sources/*.json.
// The research files keep every number with its source URL and a verbatim quote;
// this script picks the documents worth showing, writes short plain-language notes,
// and resolves the few places where a notice contradicts itself.
//
//   node scripts/presets.mjs

import { readFile, writeFile } from "node:fs/promises";

const CHECKED_ON = "2026-12-03";

const GROUPS = [
  { id: "central", label: "Government jobs" },
  { id: "banking", label: "Banks and insurance" },
  { id: "entrance", label: "Entrance exams" },
  { id: "documents", label: "Documents" },
];

const NTA_PHOTO = [
  "White background",
  "Your face fills about 80% of the photo, both ears showing, no mask",
  "The form also takes a live photo with your webcam or phone. That one isn't a file upload.",
];
const NTA_NOT_OUT = (exam, year) => `The ${exam} ${year} bulletin wasn't out on 3 Dec 2026, so these are the latest published rules. Check again when the new bulletin releases.`;


// Banks and LIC share one set of rules: photo, live photo, signature, left thumb, declaration.
function bankFamily({ extra = [], declInk = "Black ink", ...c }) {
  return [{
    group: "banking",
    ...c,
    docs: [
      ["photo", {
        label: "Photograph", width_cm: null, height_cm: null,
        notes: ["Recent colour photo on a light background, preferably white", "Look straight at the camera; no cap or dark glasses", "The pixel size is marked 'preferred'; the KB range is what the form checks"],
      }],
      ["live_photo", { label: "Live photo", upload: false, notes: [], optional: true }],
      ["signature", { notes: ["Black ink on white paper", "Not in capital letters", "Must match the signature you give at the exam"] }],
      ["left_thumb", { label: "Left thumb impression", notes: ["Left thumb in black or blue ink on white paper, not smudged", "No left thumb? Use the right one"] }],
      ["declaration", { label: "Handwritten declaration", notes: [`In English, in your own handwriting. ${declInk} on white paper`, "Not in capital letters"] }],
      ...extra,
    ],
  }];
}

// Each entry: research id, display fields, and the documents to show in order
// as [researchDocId, overrides]. Overrides may replace any field.
const CURATION = [
  // ---------- government jobs ----------
  {
    from: "upsc-otr", id: "upsc", short: "UPSC", sub: "Civil Services, NDA, CDS, ESE and more", group: "central",
    keywords: ["upsc", "ias", "cse", "civil services", "nda", "cds", "capf", "ese", "ifos", "otr"],
    source_label: "UPSC portal's photo and signature instructions",
    note: "The ESE 2027 notice still says 20–300 KB. formfit uses the portal's tighter limits below, which pass both.",
    docs: [
      ["photo", {
        label: "Photograph", file_name: "photo",
        notes: ["Recent colour photo on a plain white background", "Your face covers at least 75% of the photo, both ears showing", "Don't sign on the photo", "The file must be named photo.jpg (formfit names it for you)"],
      }],
      ["live_photo", { label: "Live photo", upload: false, live_note: "Taken on the form with your webcam or phone, then matched against the photo you upload. Use good light and keep your face clearly visible.", notes: [] }],
      ["signature", {
        label: "Signature (three times)", file_name: "signature", aspect: 1, prefer_width_px: 500,
        min_width_px: 350, max_width_px: 500, min_height_px: 350, max_height_px: 500,
        notes: [
          "Sign three times, one below the other, in black ink on plain white paper",
          "All three signatures go in one picture",
          "The portal says '350–500 pixels' without saying which side, so formfit makes a 500 × 500 picture, which fits either way",
          "The file must be named signature.jpg (formfit names it for you)",
        ],
      }],
      ["photo_id", { label: "Photo ID card (Aadhaar or other)", file_name: "id_card", notes: ["The file must be named id_card.jpg"] }],
      ["board_certificate", { label: "Class 10 board certificate", file_name: "board_certificate", notes: ["No password-protected PDFs"] }],
      ["caste_certificate", { label: "Caste certificate", file_name: "caste_certificate", notes: ["Only if you claim a reserved category"] }],
      ["disability_certificate", { label: "Disability certificate", file_name: "disability_certificate", notes: ["Only for candidates with a disability"] }],
    ],
  },
  {
    from: "ssc", short: "SSC", sub: "CGL, CHSL, MTS, Selection Post, JE", group: "central",
    keywords: ["ssc", "cgl", "chsl", "mts", "selection post", "je", "staff selection"],
    source_label: "SSC CGL 2026 notice (CHSL, MTS, Selection Post and JE use the same rules)",
    docs: [
      ["photo", {
        label: "Photograph", upload: false,
        live_note: "Not uploaded. SSC takes your photo live on the form, with your webcam or its Android app. Hold the camera at eye level against a plain background; no cap, mask or glasses. A photo of an old photo gets the form rejected.",
        notes: [],
      }],
      ["signature", { notes: ["The notice says 'about' 6.0 × 2.0 cm (some annexures say 4.0 × 2.0 cm); the form checks the KB range", "A blurred, tiny or unreadable signature is rejected outright"] }],
    ],
  },
  {
    from: "ssc-gd", short: "SSC GD", sub: "Constable · 2026", group: "central", keywords: ["ssc", "gd", "constable", "capf", "assam rifles"],
    source_label: "SSC GD Constable 2026 notice",
    docs: [
      ["photo", {
        label: "Photograph", upload: false,
        live_note: "Not uploaded. SSC takes your photo live on the form. Keep your face inside the red box, look straight ahead, no cap, mask, glasses or earphones.",
        notes: [],
      }],
      ["signature", { notes: ["Keep the signature horizontal", "A blurred, tiny or unreadable signature is rejected"] }],
    ],
  },
  {
    from: "rrb", short: "RRB", sub: "NTPC, Group D, ALP, JE", group: "central", keywords: ["rrb", "railway", "ntpc", "group d", "alp", "level 1", "rrc"],
    source_label: "RRB ALP CEN 01/2026 (same rules in the Level 1, JE and NTPC notices)",
    docs: [
      ["photo", {
        label: "Photograph", upload: false,
        live_note: "Not uploaded. RRB takes your photo live with your webcam or phone camera. Wear dark, non-white clothes, look straight at the camera, no cap, mask or glasses.",
        notes: [],
      }],
      ["signature", {
        dpi: null, min_dpi: 100,
        notes: ["Black ink on white paper, in running (joined) handwriting, not capital letters", "Must match your signature at the exam, document check and joining"],
      }],
      ["caste_certificate", { label: "SC/ST certificate (free rail pass)", notes: ["Only if you're SC/ST and want the free travel pass", "Must be under 400 KB"] }],
    ],
  },
  {
    from: "india-post-gds", id: "gds", short: "India Post GDS", sub: "Gramin Dak Sevak · 2026", group: "central",
    keywords: ["gds", "india post", "gramin dak sevak", "post office", "bpm", "abpm"],
    source_label: "GDS Schedule-II July 2026 notification",
    docs: [
      ["photo", {
        label: "Photograph", min_dpi: 72, max_dpi: 150,
        notes: ["White or light background; your face fills 70–80% of the photo", "Not a selfie or a scan of a printed photo", "320 × 400 px is 'recommended'"],
      }],
      ["signature", {
        max_kb: 50, min_dpi: 72, max_dpi: 150,
        notes: ["Black or blue pen on white paper", "The notice says 20–100 KB but the portal says 20–50 KB. formfit aims for 20–50 KB, which passes both."],
      }],
    ],
  },

  // ---------- entrance ----------
  {
    from: "jee-main", source_label: "JEE Main 2027 information bulletin (NTA)", short: "JEE Main", sub: "NTA · 2027 session", group: "entrance", keywords: ["jee", "iit", "engineering"],
    docs: [
      ["photo", { label: "Photograph", notes: ["Colour photo", ...NTA_PHOTO] }],
      ["signature", { notes: ["Must be clear and legible"] }],
      ["class10_certificate", { label: "Class 10 certificate or marksheet", notes: ["Your name and date of birth in the form must match this document"] }],
      ["pwd_certificate", { label: "Disability (UDID) certificate", notes: ["Only for candidates with a disability"] }],
    ],
  },
  {
    from: "neet-ug", source_label: "NEET UG 2026 information bulletin (NTA)", short: "NEET UG", sub: "NTA · 2026 bulletin", group: "entrance", keywords: ["neet", "medical", "mbbs"],
    note: NTA_NOT_OUT("NEET UG", 2027),
    docs: [
      ["photo", { label: "Photograph", notes: ["Taken on or after 1 January 2026", "Colour or black and white", ...NTA_PHOTO, "Keep 6–8 prints of the same photo for the exam centre and counselling"] }],
      ["signature", { notes: [] }],
      ["fingers_and_thumbs", {
        label: "Finger and thumb impressions (both hands, one picture)",
        min_kb: 50, max_kb: 200,
        notes: [
          "All fingers and thumbs of both hands on one sheet, in one picture",
          "The bulletin gives 10–200 KB in one place and 50–300 KB in another. formfit aims for 50–200 KB, which passes either way.",
        ],
      }],
      ["identity_proof", {
        label: "Identity proof",
        min_kb: 50, max_kb: 200,
        notes: [
          "Only if you don't verify through Aadhaar or DigiLocker",
          "The bulletin gives 10–200 KB in one place and 50–300 KB in another. formfit aims for 50–200 KB, which passes either way.",
        ],
      }],
      ["class10_certificate", { label: "Class 10 passing certificate", notes: [] }],
      ["class10_marksheet", { label: "Class 10 marksheet", notes: [] }],
      ["address_proof", { label: "Address proof (present and permanent)", notes: ["Both proofs together in one PDF"] }],
      ["category_certificate", { label: "Category certificate", notes: ["Only for EWS, SC, ST and OBC-NCL candidates"] }],
      ["pwd_certificate", { label: "Disability (UDID) certificate", notes: ["Only for candidates with a disability"] }],
      ["postcard_photo", {
        label: "Postcard-size photo (4 × 6 inch)",
        upload: false,
        live_note: "Not uploaded in the 2026 form. Print 4 × 6 inch colour copies with a white background and take them to the exam centre.",
        notes: [],
      }],
    ],
  },
  {
    from: "cuet-ug", source_label: "CUET UG 2026 information bulletin (NTA)", short: "CUET UG", sub: "NTA · 2026 bulletin", group: "entrance", keywords: ["cuet", "du", "central university"],
    note: NTA_NOT_OUT("CUET UG", 2027),
    docs: [
      ["photo", { label: "Photograph", notes: ["Colour photo", ...NTA_PHOTO] }],
      ["signature", { notes: ["Must be clear and legible"] }],
      ["identity_proof", { label: "Identity proof", notes: ["Only if you don't verify through Aadhaar or DigiLocker"] }],
      ["pwd_certificate", { label: "Disability (UDID) certificate", notes: ["Only for candidates with a disability"] }],
    ],
  },
  {
    from: "cuet-pg", source_label: "CUET PG 2026 information bulletin (NTA)", short: "CUET PG", sub: "NTA · 2026 bulletin", group: "entrance", keywords: ["cuet", "pg", "masters"],
    note: NTA_NOT_OUT("CUET PG", 2027),
    docs: [
      ["photo", { label: "Photograph", notes: ["Colour or black and white", ...NTA_PHOTO] }],
      ["signature", { notes: ["A blurred signature gets the form rejected, with no chance to correct it"] }],
      ["pwd_certificate", { label: "Disability (UDID) certificate", notes: ["Only for candidates with a disability"] }],
    ],
  },
  {
    from: "ugc-net", source_label: "UGC NET December 2026 information bulletin (NTA)", short: "UGC NET", sub: "NTA · December 2026", group: "entrance", keywords: ["net", "jrf", "ugc"],
    docs: [
      ["photo", { label: "Photograph", notes: ["Colour or black and white", ...NTA_PHOTO] }],
      ["signature", { notes: [] }],
      ["pwd_certificate", { label: "Disability (UDID) certificate", notes: ["Only for candidates with a disability"] }],
    ],
  },
  {
    from: "gate", source_label: "GATE 2027 information brochure (IIT Madras)", short: "GATE", sub: "IIT Madras · 2027", group: "entrance", keywords: ["gate", "mtech", "psu"],
    docs: [
      ["photo", {
        label: "Photograph",
        prefer_width_px: 413,
        notes: [
          "Colour photo on a plain white background, taken in the last 3 months",
          "Your face fills 60–70% of the photo, looking straight at the camera",
          "Normal glasses are fine if there's no glare; no caps or dark glasses",
        ],
      }],
      ["signature", {
        notes: [
          "Black or dark blue ink, your full signature (not initials or capital letters)",
          "The signature fills 70–80% of the picture",
        ],
      }],
      ["category_certificate", { label: "SC/ST certificate", notes: ["Only for SC and ST candidates", "GATE 2027 asks you to keep it in DigiLocker, in a folder named GATE2027, as CATEGORY.pdf"] }],
      ["pwd_certificate", { label: "Disability (UDID or PwD) certificate", notes: ["Only for candidates with a disability", "Merge any Appendix B1/B2 or dyslexia certificate into the same PDF"] }],
    ],
  },
  {
    from: "cat", source_label: "CAT 2026 registration guide", short: "CAT", sub: "IIMs · 2026", group: "entrance", keywords: ["cat", "iim", "mba"],
    docs: [
      ["photo", { label: "Photograph", dpi: null, min_dpi: 150, notes: ["White background, taken in the last 6 months", "Take printed copies of the same photo on test day"] }],
      ["signature", { width_cm: null, height_cm: null, max_width_cm: 8, max_height_cm: 3.5, dpi: null, min_dpi: 150, notes: [] }],
      ["category_certificate", { label: "Category certificate (EWS, NC-OBC, SC, ST)", notes: ["NC-OBC certificate issued on or after 1 April 2026"] }],
      ["pwd_certificate", { label: "PwBD certificate", notes: [] }],
    ],
  },
  {
    from: "clat", source_label: "CLAT 2027 instructions and application portal", short: "CLAT", sub: "NLUs · 2027", group: "entrance", keywords: ["clat", "law", "nlu"],
    note: "CLAT's own form crops your photo to 200 × 230 px and your signature to 140 × 60 px, and lists no KB limit. formfit makes files at exactly those sizes, so nothing gets cut off.",
    docs: [
      ["photo", { label: "Photograph", formats: ["jpg", "jpeg", "png"], notes: ["Front-facing, recent, plain background"] }],
      ["signature", { formats: ["jpg", "jpeg", "png"], notes: [] }],
      ["category_certificate", { label: "Category certificate (SC, ST, OBC)", notes: [] }],
    ],
  },
  // ---------- banking ----------
  ...bankFamily({
    from: "ibps", short: "IBPS PO / Clerk / SO", sub: "CRP XVI · 2026", keywords: ["ibps", "po", "clerk", "so", "bank"],
    source_label: "IBPS CRP PO/MT-XVI notification (1 Jul 2026); Clerk and SO notices use the same rules",
    covers: ["IBPS PO/MT", "IBPS Clerk (CSA)", "IBPS Specialist Officers"],
    extra: [["ssc_certificate", { label: "Class 10 certificate", notes: ["One A4 page, clear and readable"] }]],
  }),
  ...bankFamily({
    from: "ibps-rrb", short: "IBPS RRB", sub: "Officer Scale I–III, Office Assistant", keywords: ["rrb po", "office assistant", "gramin bank", "bank"],
    source_label: "IBPS CRP RRBs-XV notification (1 Sep 2026)",
    extra: [
      ["ssc_certificate", { label: "Class 10 certificate", notes: ["One A4 page, clear and readable"] }],
      ["disability_certificate", { label: "Disability certificate or UDID card", notes: ["Only for candidates with a disability"] }],
    ],
  }),
  ...bankFamily({ from: "sbi-po", short: "SBI PO", sub: "2026–27", keywords: ["sbi", "state bank", "bank"], source_label: "SBI PO 2026-27 advertisement (18 Jun 2026)" }),
  ...bankFamily({ from: "sbi-clerk", short: "SBI Clerk", sub: "Junior Associate · 2026", keywords: ["sbi", "junior associate", "bank"], source_label: "SBI Junior Associates 2026 advertisement" }),
  ...bankFamily({ from: "rbi-assistant", short: "RBI Assistant", sub: "Panel year 2025", keywords: ["rbi", "reserve bank"], source_label: "RBI Assistant notice (16 Feb 2026)" }),
  ...bankFamily({
    from: "rbi-grade-b", short: "RBI Grade B", sub: "2026", keywords: ["rbi", "reserve bank", "officer"],
    source: { url: "https://www.rbi.org.in/Scripts/BS_ViewContent.aspx?Id=4997", title: "RBI Grade B 2026 notice" },
    source_label: "RBI Grade B 2026 notice (29 Apr 2026)",
    note: "The Grade B notice keeps its upload sizes in an appendix that we couldn't open. These match RBI's Assistant notice, which uses the same rules. Check the appendix before you upload.",
  }),
  ...bankFamily({ from: "lic-aao", short: "LIC AAO", sub: "2025 notification", keywords: ["lic", "insurance", "aao"], source_label: "LIC AAO 2025 notification (16 Aug 2025)", declInk: "Black or blue ink" }),

  // ---------- documents ----------
  {
    from: "pan-protean-esign", id: "pan-protean", short: "PAN card", sub: "Protean (NSDL) online form", group: "documents",
    keywords: ["pan", "nsdl", "protean", "form 49a", "form 93", "income tax"],
    source_label: "Protean's PAN scanning and upload guide",
    note: "For the scanned-upload (e-Sign) route. If you apply through Aadhaar e-KYC, your Aadhaar photo is used and you don't upload one.",
    docs: [
      ["photo", { label: "Photograph", notes: ["Recent colour photo"] }],
      ["signature", { notes: [] }],
      ["supporting_documents", { label: "Proof of identity, address and date of birth", notes: ["Each PDF up to 300 KB"] }],
    ],
  },
  {
    from: "pan-utiitsl", id: "pan-utiitsl", short: "PAN card", sub: "UTIITSL online form", group: "documents",
    keywords: ["pan", "utiitsl", "uti", "form 49a", "form 93", "income tax"],
    source_label: "UTIITSL's PAN form upload checks",
    note: "UTIITSL publishes no pixel or cm size, only these file-size limits from its form.",
    docs: [
      ["photo", { label: "Photograph", formats: ["jpg", "jpeg"], notes: [] }],
      ["signature", { formats: ["jpg", "jpeg"], notes: [] }],
      ["supporting_documents", { label: "Proof of identity, address and date of birth", notes: [] }],
    ],
  },
];

const NUMERIC = [
  "aspect", "max_dpi",
  "min_kb", "max_kb", "width_px", "height_px", "min_width_px", "max_width_px", "min_height_px", "max_height_px",
  "width_cm", "height_cm", "max_width_cm", "max_height_cm", "dpi", "min_dpi", "prefer_width_px",
];

async function loadGroup(name) {
  try {
    return JSON.parse(await readFile(new URL(`../data/sources/${name}.json`, import.meta.url), "utf8"));
  } catch (e) {
    if (e.code === "ENOENT") return [];
    throw e;
  }
}

const research = new Map();
for (const g of ["central", "banking", "entrance"]) for (const e of await loadGroup(g)) research.set(e.id, e);

const pick = (over, d, k) => (k in over ? over[k] : d[k] ?? null);

const exams = [];
for (const c of CURATION) {
  const r = research.get(c.from);
  if (!r) {
    console.warn(`skip ${c.from}: no research yet`);
    continue;
  }
  const documents = c.docs.map(([id, over]) => {
    const d = r.documents.find((x) => x.id === id);
    if (!d && over.optional) return null;
    if (!d) throw new Error(`${c.from}: no document ${id}`);
    const doc = {
      id,
      label: over.label ?? d.label,
      required: d.required === true,
      upload: over.upload ?? d.upload !== false,
      formats: over.formats ?? d.formats ?? [],
    };
    for (const k of NUMERIC) {
      const v = pick(over, d, k);
      if (v != null) doc[k] = v;
    }
    if (pick(over, d, "name_and_date_on_photo")) doc.name_and_date_on_photo = true;
    doc.notes = over.notes ?? [];
    if (over.live_note) doc.live_note = over.live_note;
    if (over.file_name) doc.file_name = over.file_name;
    if ("aspect" in over) doc.aspect = over.aspect;
    if (d.quote) doc.quote = d.quote;
    return doc;
  }).filter(Boolean);
  exams.push({
    id: c.id ?? c.from,
    short: c.short,
    sub: c.sub,
    name: c.name ?? r.name,
    group: c.group,
    keywords: c.keywords ?? [],
    exams_covered: r.exams_covered ?? [],
    body: r.body,
    cycle: r.cycle,
    source: c.source ?? r.source,
    source_label: c.source_label ?? null,
    covers: c.covers ?? [],
    checked_on: r.checked_on ?? CHECKED_ON,
    confidence: r.confidence,
    note: c.note ?? null,
    declaration_text: c.declaration_text ?? r.declaration_text ?? null,
    documents,
  });
}

const body = `// Generated by scripts/presets.mjs from data/sources/*.json. Edit those, not this file.

export const CHECKED_ON = ${JSON.stringify(CHECKED_ON)};

export const GROUPS = ${JSON.stringify(GROUPS, null, 2)};

export const EXAMS = ${JSON.stringify(exams, null, 2)};
`;
await writeFile(new URL("../src/presets.js", import.meta.url), body);
console.log(`wrote src/presets.js: ${exams.length} exams, ${exams.reduce((n, e) => n + e.documents.length, 0)} documents`);
