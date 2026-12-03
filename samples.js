// Drawn sample pictures so people can try every tool before using their own documents.

function canvas(w, h) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return [c, c.getContext("2d")];
}

// Grey-ish paper with an uneven shadow, like a phone photo of a sheet under a lamp.
function paper(ctx, w, h) {
  const g = ctx.createRadialGradient(w * 0.35, h * 0.3, w * 0.1, w * 0.5, h * 0.5, w * 0.8);
  g.addColorStop(0, "#e6e1d5");
  g.addColorStop(1, "#b9b2a3");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
}

function samplePhoto() {
  const [c, ctx] = canvas(900, 1200);
  const bg = ctx.createLinearGradient(0, 0, 0, 1200);
  bg.addColorStop(0, "#eef1f5");
  bg.addColorStop(1, "#d5dce6");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 900, 1200);
  ctx.fillStyle = "#2f3e5c"; // shirt
  ctx.beginPath();
  ctx.ellipse(450, 1230, 400, 300, 0, Math.PI, 0);
  ctx.fill();
  ctx.fillStyle = "#c68f6b"; // neck
  ctx.fillRect(390, 760, 120, 180);
  ctx.beginPath(); // face
  ctx.ellipse(450, 560, 210, 260, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#1f1a17"; // hair
  ctx.beginPath();
  ctx.ellipse(450, 410, 230, 150, 0, Math.PI, 0);
  ctx.fill();
  ctx.fillRect(220, 400, 40, 120);
  ctx.fillRect(640, 400, 40, 120);
  ctx.fillStyle = "#24201d"; // eyes
  for (const x of [372, 528]) {
    ctx.beginPath();
    ctx.ellipse(x, 560, 20, 13, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = "#7d4b3a";
  ctx.lineWidth = 9;
  ctx.lineCap = "round";
  ctx.beginPath(); // smile
  ctx.arc(450, 640, 70, 0.2 * Math.PI, 0.8 * Math.PI);
  ctx.stroke();
  return c;
}

function sampleSignature() {
  const [c, ctx] = canvas(1600, 1000);
  paper(ctx, 1600, 1000);
  ctx.strokeStyle = "#1c2f8f";
  ctx.lineWidth = 9;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(420, 560);
  ctx.bezierCurveTo(440, 360, 560, 360, 540, 520);
  ctx.bezierCurveTo(520, 640, 600, 600, 640, 500);
  ctx.bezierCurveTo(680, 420, 700, 600, 760, 540);
  ctx.bezierCurveTo(820, 470, 830, 620, 900, 520);
  ctx.bezierCurveTo(960, 430, 980, 640, 1060, 500);
  ctx.bezierCurveTo(1110, 420, 1140, 560, 1200, 470);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(400, 640);
  ctx.bezierCurveTo(700, 610, 1000, 640, 1230, 600);
  ctx.stroke();
  return c;
}

function sampleThumb() {
  const [c, ctx] = canvas(1000, 1000);
  paper(ctx, 1000, 1000);
  ctx.strokeStyle = "rgba(35,52,150,0.85)";
  ctx.lineWidth = 7;
  for (let r = 14; r < 230; r += 16) {
    ctx.beginPath();
    for (let a = 0; a <= Math.PI * 2 + 0.01; a += 0.05) {
      const wob = 1 + 0.04 * Math.sin(a * 5 + r);
      const x = 500 + Math.cos(a) * r * 0.78 * wob;
      const y = 520 + Math.sin(a) * r * wob;
      if (a === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  return c;
}

function sampleDeclaration() {
  const [c, ctx] = canvas(1600, 1000);
  paper(ctx, 1600, 1000);
  ctx.strokeStyle = "#1c2f8f";
  ctx.lineWidth = 6;
  ctx.lineCap = "round";
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let line = 0; line < 6; line++) {
    const y = 230 + line * 100;
    let x = 200;
    const end = line === 5 ? 900 : 1400;
    while (x < end) {
      const len = 50 + rnd() * 110;
      ctx.beginPath();
      ctx.moveTo(x, y);
      for (let t = 0; t <= len; t += 10) ctx.lineTo(x + t, y - 18 * Math.abs(Math.sin((t + x) / 13)) * (0.6 + rnd() * 0.5));
      ctx.stroke();
      x += len + 28;
    }
  }
  return c;
}

function sampleDocument() {
  const [c, ctx] = canvas(1240, 1754);
  paper(ctx, 1240, 1754);
  ctx.fillStyle = "#fbfaf6";
  ctx.fillRect(90, 90, 1060, 1574);
  ctx.strokeStyle = "#8a6d2b";
  ctx.lineWidth = 10;
  ctx.strokeRect(130, 130, 980, 1494);
  ctx.fillStyle = "#222";
  ctx.textAlign = "center";
  ctx.font = "700 64px Georgia, serif";
  ctx.fillText("SAMPLE CERTIFICATE", 620, 320);
  ctx.font = "34px Georgia, serif";
  ctx.fillText("This is a made-up page for trying formfit.", 620, 420);
  ctx.fillStyle = "#555";
  for (let i = 0; i < 14; i++) ctx.fillRect(220, 540 + i * 60, i % 4 === 3 ? 500 : 800, 14);
  ctx.strokeStyle = "#1c2f8f";
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(760, 1450);
  ctx.bezierCurveTo(800, 1380, 860, 1500, 900, 1420);
  ctx.bezierCurveTo(930, 1370, 960, 1480, 1010, 1430);
  ctx.stroke();
  return c;
}

const MAKERS = {
  photo: samplePhoto,
  postcard: samplePhoto,
  signature: sampleSignature,
  thumb: sampleThumb,
  fingers: sampleThumb,
  declaration: sampleDeclaration,
  document: sampleDocument,
};

/** A sample canvas for a kind of document. */
export function sampleFor(kind) {
  return (MAKERS[kind] || sampleDocument)();
}
