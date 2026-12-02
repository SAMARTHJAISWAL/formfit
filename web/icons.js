// Line icons (24 × 24, stroke = currentColor), returned as SVG markup.

const PATHS = {
  photo: '<rect x="4" y="3" width="16" height="18" rx="2.5"/><circle cx="12" cy="10" r="3"/><path d="M7 18a5 5 0 0 1 10 0"/>',
  signature: '<path d="M3 16c2.5-6 4.5-6.5 5.5-2.5S11 17 13 13s3-4.5 4-1.5 2 2.5 4 1"/><path d="M3 20.5h18"/>',
  thumb: '<path d="M7.5 18.5c.8-1.6 1.3-3.5 1.3-5.5a3.2 3.2 0 0 1 6.4 0c0 1.2-.1 2.4-.3 3.5"/><path d="M12 13c0 3-.7 5.6-2 8"/><path d="M5 15.5c.5-1.1.8-2.3.8-3.5a6.2 6.2 0 0 1 11.9-2.5"/><path d="M18.2 13.5c0 1.8-.3 3.6-.8 5.2"/><path d="M4.2 8.5A8.6 8.6 0 0 1 19 6"/>',
  declaration: '<path d="M3 7.5c1.6-2.6 2.6-2.6 3.4-.9s1.7 1.7 2.6 0 1.8-1.7 2.6 0 1.8 1.5 3.4-.4"/><path d="M3 13.5c1.6-2.6 2.6-2.6 3.4-.9s1.7 1.7 2.6 0 1.8-1.7 2.6 0 1.8 1.5 3.4-.4"/><path d="M3 19.5h9"/><path d="m16 21 1-3.5 4.5-4.5 2 2-4.5 4.5z"/>',
  document: '<path d="M6 3h8l5 5v13H6z"/><path d="M14 3v5h5"/><path d="M9 13h6M9 16.5h6"/>',
  camera: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
  government: '<path d="M3 10 12 4l9 6"/><path d="M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 21h18"/>',
  bank: '<rect x="3" y="6" width="18" height="13" rx="2"/><path d="M3 10.5h18M7 15h4"/>',
  entrance: '<path d="M2 9.5 12 4.5l10 5-10 5z"/><path d="M6 11.5v4.5c3.5 2.5 8.5 2.5 12 0v-4.5M22 9.5v5.5"/>',
  documents: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="11" r="2"/><path d="M6 16c.6-1.4 1.6-2 3-2s2.4.6 3 2M14.5 10h4M14.5 13.5h4"/>',
  custom: '<path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1"/><circle cx="15" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="18" r="2"/>',
  source: '<path d="M6 3h8l5 5v13H6z"/><path d="M14 3v5h5"/><path d="m9 15 2 2 4-4.5"/>',
  shield: '<path d="M12 2.5 4.5 5.5v6c0 4.8 3.2 8.9 7.5 10.5 4.3-1.6 7.5-5.7 7.5-10.5v-6z"/><path d="m8.8 12 2.3 2.3 4.2-4.6"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
};

/** SVG markup for a named icon. */
export function icon(name, size = 20) {
  const p = PATHS[name] || PATHS.document;
  return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
}

/** Icon for a document kind from plan.kindOf(). */
export function kindIcon(kind) {
  return { photo: "photo", postcard: "photo", signature: "signature", thumb: "thumb", fingers: "thumb", declaration: "declaration" }[kind] || "document";
}
