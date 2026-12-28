// api/sitemap.js — Lista los enlaces de todos los productos para Google (y sirve robots.txt)
const DB = "https://libreriaebenezertemporada-default-rtdb.firebaseio.com";

// Debe ser IGUAL a toSlug() de template.html
function toSlug(str) {
  return (str || "")
    .toLowerCase()
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/\./g, "-")
    .replace(/[^a-z0-9\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-");
}

module.exports = async (req, res) => {
  const base = "https://" + req.headers.host;
  if (req.query.robots) {
    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    res.status(200).send("User-agent: *\nAllow: /\n\nSitemap: " + base + "/sitemap.xml\n");
    return;
  }
  let data;
  try {
    const r = await fetch(DB + "/products.json");
    if (!r.ok) throw new Error("Firebase " + r.status);
    data = await r.json();
  } catch (err) {
    console.error("Error en /api/sitemap:", err);
    res.setHeader("Cache-Control", "no-store");
    res.status(503).end("No disponible");
    return;
  }
  const slugs = new Set();
  Object.values(data || {}).filter(Boolean).forEach(p => {
    const s = toSlug(p.name);
    if (/^[a-z0-9][a-z0-9-]*$/.test(s)) slugs.add(s);
  });
  const urls = [base + "/", ...[...slugs].map(s => base + "/" + s)];
  res.setHeader("Content-Type", "application/xml; charset=utf-8");
  res.setHeader("Cache-Control", "public, s-maxage=3600, stale-while-revalidate=600");
  res.status(200).send('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    urls.map(u => "  <url><loc>" + u + "</loc></url>").join("\n") + "\n</urlset>\n");
};
