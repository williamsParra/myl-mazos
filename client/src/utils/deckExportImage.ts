import { getFormatLabel, type DeckCardEntry, type DeckFormatMode } from "../types/myl";

const TYPE_ORDER: Array<{ slug: string; label: string }> = [
  { slug: "aliado", label: "Aliados" },
  { slug: "talisman", label: "Talismanes" },
  { slug: "arma", label: "Armas" },
  { slug: "totem", label: "Tótems" },
  { slug: "oro", label: "Oros" },
];

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function loadImageWithCors(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    if (!url) {
      resolve(null);
      return;
    }
    const img = new Image();
    img.crossOrigin = "anonymous";
    const timer = window.setTimeout(() => resolve(null), 6000);
    img.onload = () => {
      window.clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      resolve(null);
    };
    img.src = url;
  });
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

/**
 * Genera y descarga una imagen PNG de alta resolución del mazo (respetando los artes
 * alternativos elegidos), lista para compartir en Discord/WhatsApp/torneos.
 */
export async function exportDeckVisualPng(params: {
  deckName: string;
  format: DeckFormatMode;
  entries: DeckCardEntry[];
}): Promise<void> {
  const { deckName, format, entries } = params;
  if (entries.length === 0) return;

  const sorted = [...entries].sort((a, b) => {
    const idxA = TYPE_ORDER.findIndex((t) => t.slug === a.card.typeSlug);
    const idxB = TYPE_ORDER.findIndex((t) => t.slug === b.card.typeSlug);
    if (idxA !== idxB) return (idxA === -1 ? 99 : idxA) - (idxB === -1 ? 99 : idxB);
    return (a.card.cost ?? -1) - (b.card.cost ?? -1) || a.card.name.localeCompare(b.card.name);
  });

  const totalCards = sorted.reduce((sum, e) => sum + e.quantity, 0);
  const cols = 8;
  const cardW = 172;
  const cardH = 240;
  const gap = 16;
  const padX = 36;
  const headerH = 112;
  const footerH = 44;
  const rows = Math.ceil(sorted.length / cols);

  const width = padX * 2 + cols * cardW + (cols - 1) * gap;
  const height = headerH + rows * cardH + Math.max(0, rows - 1) * gap + footerH + 24;

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  // Fondo carbón neutro (DESIGN.md)
  ctx.fillStyle = "#0B0B0D";
  ctx.fillRect(0, 0, width, height);

  // Header
  ctx.fillStyle = "#121215";
  ctx.fillRect(0, 0, width, headerH - 12);
  ctx.strokeStyle = "#23232A";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, headerH - 12);
  ctx.lineTo(width, headerH - 12);
  ctx.stroke();

  ctx.fillStyle = "#F4F4F6";
  ctx.font = "700 30px 'Plus Jakarta Sans', system-ui, sans-serif";
  ctx.fillText(deckName || "Mazo Primer Bloque", padX, 48);

  const summaryParts = TYPE_ORDER.map((t) => {
    const c = sorted
      .filter((e) => e.card.typeSlug === t.slug)
      .reduce((s, e) => s + e.quantity, 0);
    return c > 0 ? `${t.label}: ${c}` : null;
  }).filter(Boolean);

  ctx.fillStyle = "#A1A1AA";
  ctx.font = "500 15px 'JetBrains Mono', ui-monospace, monospace";
  ctx.fillText(
    `${getFormatLabel(format)} · ${totalCards}/50 cartas · ${summaryParts.join(" · ")}`,
    padX,
    78,
  );

  // Cargar imágenes en paralelo (si CORS falla en alguna, dibuja tarjeta tipográfica limpia)
  const loadedImages = await Promise.all(
    sorted.map((entry) => loadImageWithCors(entry.card.imageUrl)),
  );

  sorted.forEach((entry, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const x = padX + col * (cardW + gap);
    const y = headerH + row * (cardH + gap);

    drawRoundedRect(ctx, x, y, cardW, cardH, 8);
    ctx.fillStyle = "#19191E";
    ctx.fill();
    ctx.strokeStyle = "#23232A";
    ctx.lineWidth = 1.5;
    ctx.stroke();

    const img = loadedImages[idx];
    if (img) {
      ctx.save();
      drawRoundedRect(ctx, x + 1, y + 1, cardW - 2, cardH - 2, 7);
      ctx.clip();
      ctx.drawImage(img, x + 1, y + 1, cardW - 2, cardH - 2);
      ctx.restore();
    } else {
      // Fallback limpio cuando una imagen remota no envía CORS
      ctx.fillStyle = "#E5A93B";
      ctx.font = "700 12px 'JetBrains Mono', monospace";
      ctx.fillText(
        entry.card.typeSlug === "oro"
          ? "ORO"
          : `C:${entry.card.cost ?? 0}${entry.card.damage !== null ? ` · F:${entry.card.damage}` : ""}`,
        x + 12,
        y + 28,
      );
      ctx.fillStyle = "#F4F4F6";
      ctx.font = "700 14px 'Plus Jakarta Sans', system-ui, sans-serif";
      ctx.fillText(entry.card.name.slice(0, 20), x + 12, y + 54);
      ctx.fillStyle = "#71717A";
      ctx.font = "400 11px 'Plus Jakarta Sans', system-ui, sans-serif";
      ctx.fillText(entry.card.editionTitle.slice(0, 24), x + 12, y + 76);
    }

    // Franja inferior con nombre legible
    ctx.fillStyle = "rgba(11, 11, 13, 0.86)";
    ctx.fillRect(x + 1, y + cardH - 28, cardW - 2, 27);
    ctx.fillStyle = "#F4F4F6";
    ctx.font = "600 11px 'Plus Jakarta Sans', system-ui, sans-serif";
    const clippedName =
      entry.card.name.length > 21 ? `${entry.card.name.slice(0, 20)}…` : entry.card.name;
    ctx.fillText(clippedName, x + 8, y + cardH - 10);

    // Badge ×N en la esquina superior derecha
    const badgeW = 34;
    const badgeH = 22;
    const bx = x + cardW - badgeW - 6;
    const by = y + 6;
    drawRoundedRect(ctx, bx, by, badgeW, badgeH, 5);
    ctx.fillStyle = "rgba(11, 11, 13, 0.92)";
    ctx.fill();
    ctx.strokeStyle = "#E5A93B";
    ctx.lineWidth = 1.2;
    ctx.stroke();

    ctx.fillStyle = "#E5A93B";
    ctx.font = "700 13px 'JetBrains Mono', monospace";
    ctx.textAlign = "center";
    ctx.fillText(`×${entry.quantity}`, bx + badgeW / 2, by + 15);
    ctx.textAlign = "left";
  });

  // Footer
  ctx.fillStyle = "#71717A";
  ctx.font = "500 12px 'JetBrains Mono', monospace";
  ctx.fillText(
    `MyL Deckbuilder · Primer Bloque · ${new Date().toLocaleDateString("es-CL")}`,
    padX,
    height - 16,
  );

  const safeSlug = (deckName || "mazo-pb")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

  const link = document.createElement("a");
  link.download = `${safeSlug || "mazo-pb"}.png`;
  link.href = canvas.toDataURL("image/png");
  link.click();
}

/**
 * Abre una hoja oficial imprimible de torneo (lista para imprimir o guardar como PDF).
 */
export function printTournamentDeckSheet(params: {
  deckName: string;
  format: DeckFormatMode;
  entries: DeckCardEntry[];
}): void {
  const { deckName, format, entries } = params;
  const totalCards = entries.reduce((sum, e) => sum + e.quantity, 0);
  const sectionsHtml = TYPE_ORDER.map((sec) => {
    const items = entries
      .filter((e) => e.card.typeSlug === sec.slug)
      .sort((a, b) => (a.card.cost ?? -1) - (b.card.cost ?? -1) || a.card.name.localeCompare(b.card.name));
    if (items.length === 0) return "";
    const count = items.reduce((s, e) => s + e.quantity, 0);
    const rows = items
      .map(
        (e) => `
          <tr>
            <td class="qty">${e.quantity}</td>
            <td>${escapeHtml(e.card.name)}</td>
            <td class="meta">${escapeHtml(e.card.editionTitle)}</td>
            <td class="qty">${e.card.cost !== null ? e.card.cost : "—"}</td>
          </tr>`,
      )
      .join("");
    return `
      <section class="group">
        <h2>${sec.label} <span>(${count})</span></h2>
        <table>
          <thead><tr><th>Cant.</th><th>Carta</th><th>Edición</th><th>Coste</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </section>`;
  }).join("");

  const html = `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <title>Hoja de Torneo — ${escapeHtml(deckName || "Mazo Primer Bloque")}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; color: #111; margin: 24px; }
    header { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 2px solid #111; padding-bottom: 10px; margin-bottom: 16px; }
    h1 { font-size: 20px; margin: 0 0 4px; }
    .sub { font-size: 12px; color: #444; }
    .fields { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; margin-bottom: 18px; font-size: 12px; }
    .field { border-bottom: 1px solid #888; padding-bottom: 4px; }
    .grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 16px; }
    .group h2 { font-size: 13px; text-transform: uppercase; letter-spacing: 0.04em; margin: 0 0 6px; border-bottom: 1px solid #ccc; padding-bottom: 3px; }
    table { width: 100%; border-collapse: collapse; font-size: 11px; }
    th, td { border-bottom: 1px solid #e5e5e5; padding: 3px 5px; text-align: left; }
    th { font-size: 10px; text-transform: uppercase; color: #555; }
    .qty { width: 38px; text-align: center; font-family: ui-monospace, monospace; font-weight: 700; }
    .meta { color: #555; font-size: 10px; }
    @media print { body { margin: 10mm; } }
  </style>
</head>
<body>
  <header>
    <div>
      <h1>${escapeHtml(deckName || "Mazo Primer Bloque")}</h1>
      <div class="sub">Formato: ${escapeHtml(getFormatLabel(format))} · Total Mazo Castillo: <strong>${totalCards}/50</strong></div>
    </div>
    <div class="sub">MyL Deckbuilder · ${escapeHtml(new Date().toLocaleDateString("es-CL"))}</div>
  </header>
  <div class="fields">
    <div class="field"><strong>Jugador:</strong></div>
    <div class="field"><strong>TOR / ID:</strong></div>
    <div class="field"><strong>Torneo / Tienda:</strong></div>
  </div>
  <div class="grid">${sectionsHtml}</div>
  <script>window.onload = () => window.print();</script>
</body>
</html>`;

  const win = window.open("", "_blank", "width=920,height=760");
  if (!win) return;
  win.document.open();
  win.document.write(html);
  win.document.close();
}
