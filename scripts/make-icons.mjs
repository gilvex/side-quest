// Draws the app icons from one SVG: run `node scripts/make-icons.mjs` after changing the design.
// Outputs are committed; nothing runs this at build time.
import { mkdirSync, writeFileSync } from "node:fs";
import sharp from "sharp";

const NAVY = "#1b2038";
const PINK = "#f472b6";
// The map pin from the quest markers (components/QuestMap.tsx), 44×56 units.
const DROP = "M22 54C22 54 41 33.5 41 21A19 19 0 0 0 3 21C3 33.5 22 54 22 54Z";

/** The pin over a ring on navy. `scale` shrinks it toward the center (maskable icons need a safe margin). */
function icon({ scale = 1, background = true } = {}) {
  const pin = `<g transform="translate(124 70) scale(6)">
      <path d="${DROP}" fill="${PINK}"/>
      <circle cx="22" cy="21" r="8" fill="${NAVY}"/>
    </g>`;
  const ring = `<ellipse cx="256" cy="398" rx="96" ry="24" fill="none" stroke="${PINK}" stroke-width="12" opacity="0.45"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  ${background ? `<rect width="512" height="512" fill="${NAVY}"/>` : ""}
  <g transform="translate(256 256) scale(${scale}) translate(-256 -256)">${ring}${pin}</g>
</svg>`;
}

/** Android's status-bar badge: only the alpha channel is used, so a plain white pin with a hole. */
const badge = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 44 56" width="44" height="56">
  <path d="${DROP} M22 13a8 8 0 1 0 0 16a8 8 0 1 0 0-16Z" fill="#fff" fill-rule="evenodd"/>
</svg>`;

const png = (svg, size) => sharp(Buffer.from(svg), { density: 300 }).resize(size, size).png().toBuffer();

mkdirSync("public/icons", { recursive: true });
const any = icon();
const outputs = {
  "public/icons/icon-192.png": png(any, 192),
  "public/icons/icon-512.png": png(any, 512),
  // Maskable: the platform crops to a circle or squircle; keep the pin inside the middle 80%.
  "public/icons/icon-maskable-512.png": png(icon({ scale: 0.74 }), 512),
  "public/icons/badge-96.png": sharp(Buffer.from(badge), { density: 600 })
    .resize(96, 96, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png()
    .toBuffer(),
  // Next serves these from app/ as the apple-touch-icon and the favicon.
  "app/apple-icon.png": png(icon({ scale: 0.86 }), 180),
};
for (const [path, buf] of Object.entries(outputs)) writeFileSync(path, await buf);
writeFileSync("app/icon.svg", icon());
console.log("icons written:", [...Object.keys(outputs), "app/icon.svg"].join(", "));
