// api/home.js — Sirve la portada con meta tags Open Graph actualizados
// automaticamente desde Firebase (nombre, descripcion y logo).
// Lee el HTML base desde template.html (en la raiz del proyecto).

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const STORE_NAME_DEFAULT = "Libreria Y Curiosidades Eben-Ezer Temporada";
const DESC_DEFAULT = "Tu libreria de confianza";
// Logo de respaldo (archivo en /public), se usa si Firebase no responde o no tiene logo.
const LOGO_RESPALDO = "/logo.png";
const FIREBASE_URL =
  "https://libreriaebenezertemporada-default-rtdb.firebaseio.com/settings.json";

let templateCache = null;
function loadTemplate() {
  if (templateCache) return templateCache;
  templateCache = fs.readFileSync(path.join(process.cwd(), "template.html"), "utf8");
  return templateCache;
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

module.exports = async (req, res) => {
  const baseUrl = "https://" + req.headers.host;
  const html = loadTemplate();

  let ogTitle = STORE_NAME_DEFAULT;
  let ogDesc = DESC_DEFAULT;
  let logo = LOGO_RESPALDO;

  try {
    const fbRes = await fetch(FIREBASE_URL);
    if (fbRes.ok) {
      const settings = await fbRes.json();
      if (settings) {
        if (settings.name) ogTitle = settings.name;
        if (settings.desc) ogDesc = settings.desc;
        if (settings.logo) logo = settings.logo;
      }
    }
  } catch (err) {
    console.error("Error consultando Firebase (home):", err);
  }

  // Facebook/WhatsApp no aceptan imagenes "data:" (base64) en og:image.
  // Si el logo esta guardado asi, se sirve desde /api/logo con una URL
  // que cambia cada vez que cambia el logo (v = huella del contenido).
  let ogImage = "";
  if (logo.startsWith("data:")) {
    const v = crypto.createHash("md5").update(logo).digest("hex").slice(0, 10);
    ogImage = baseUrl + "/api/logo?v=" + v;
  } else if (logo.startsWith("/")) {
    ogImage = baseUrl + logo;
  } else if (logo) {
    ogImage = logo;
  }

  const safeTitle = escapeHtml(ogTitle);
  const safeDesc = escapeHtml(ogDesc);
  const safeImage = escapeHtml(ogImage);

  const ogBlock = `<!-- OG_META_START -->
  <meta property="og:title" content="${safeTitle}">
  <meta property="og:description" content="${safeDesc}">
  ${ogImage ? `<meta property="og:image" content="${safeImage}">` : ""}
  <meta property="og:url" content="${baseUrl}/">
  <meta property="og:type" content="website">
  <meta name="twitter:card" content="${ogImage ? "summary_large_image" : "summary"}">
  <meta name="twitter:title" content="${safeTitle}">
  <meta name="twitter:description" content="${safeDesc}">
  ${ogImage ? `<meta name="twitter:image" content="${safeImage}">` : ""}
  <!-- OG_META_END -->`;

  // Se usa funcion como reemplazo para que "$" en textos no rompa el HTML.
  let finalHtml = html.replace(/__BASE__/g, baseUrl).replace(
    /<!-- OG_META_START -->[\s\S]*?<!-- OG_META_END -->/,
    () => ogBlock
  );

  finalHtml = finalHtml.replace(/<title>[^<]*<\/title>/, () => `<title>${safeTitle}</title>`);

  // Favicon: usa el mismo logo (reemplaza el marcador TU-URL-DEL-LOGO.png).
  if (ogImage) {
    finalHtml = finalHtml.split("https://TU-URL-DEL-LOGO.png").join(safeImage);
  } else {
    finalHtml = finalHtml.replace(/<link[^>]*TU-URL-DEL-LOGO\.png[^>]*>\s*/g, "");
  }

  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.status(200).send(finalHtml);
};
