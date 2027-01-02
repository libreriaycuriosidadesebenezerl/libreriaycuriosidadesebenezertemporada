// cloudflare-build.js — sirve para tiendas, administrador y vendedor (Cloudflare Workers)
// Build command:  node cloudflare-build.js
// Workers -> Deploy command: npx wrangler deploy
// Pages   -> Build output directory: dist
const fs = require("fs");
const path = require("path");
const here = (...p) => path.join(__dirname, ...p);

const SHIM = "// _worker.js \u2014 versi\u00f3n para Cloudflare Pages (generado a partir de las funciones de /api)\nlet TEMPLATE = null;\nconst PROCESS = { env: {}, cwd: () => \"\" };\nconst Buffer = { from: (b64) => Uint8Array.from(atob(b64), c => c.charCodeAt(0)) };\nfunction require(name) {\n  if (name === \"fs\") return { readFileSync: () => TEMPLATE };\n  if (name === \"path\") return { join: (...a) => a.join(\"/\") };\n  if (name === \"crypto\") return { createHash: () => { let t = \"\"; return {\n    update(x) { t += x; return this; },\n    // huella corta (solo sirve para saber si cambi\u00f3 el logo)\n    digest() { let h = 2166136261; for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 16777619); return (h >>> 0).toString(16).padStart(8, \"0\") + t.length.toString(16).padStart(8, \"0\"); }\n  }; } };\n  throw new Error(\"M\u00f3dulo no disponible: \" + name);\n}\n";
const ROUTER = "\nasync function run(handler, request, env, extra) {\n  const url = new URL(request.url);\n  Object.assign(PROCESS.env, env);\n  const headers = new Headers();\n  let status = 200, body = null;\n  const res = {\n    setHeader(k, v) { headers.set(k, v); },\n    status(s) { status = s; return this; },\n    send(b) { body = b; },\n    end(b) { body = b == null ? null : b; },\n    json(o) { headers.set(\"Content-Type\", \"application/json; charset=utf-8\"); body = JSON.stringify(o); }\n  };\n  const req = { method: request.method, headers: { host: url.host }, query: { ...Object.fromEntries(url.searchParams), ...extra } };\n  await handler(req, res);\n  return new Response(body, { status, headers });\n}\n\nasync function loadTemplate(request, env) {\n  if (TEMPLATE) return;\n  let r = await env.ASSETS.fetch(new URL(\"/template\", request.url));\n  if (r.status !== 200) r = await env.ASSETS.fetch(new URL(\"/template.html\", request.url));\n  if (r.status !== 200) throw new Error(\"No se encontr\u00f3 template.html\");\n  TEMPLATE = await r.text();\n}\n\nexport default {\n  async fetch(request, env) {\n    const url = new URL(request.url);\n    const p = url.pathname;\n    const page = async (name, extra) => { await loadTemplate(request, env); return run(API[name], request, env, extra); };\n\n    if (p === \"/sitemap.xml\") return run(API.sitemap, request, env);\n    if (p === \"/robots.txt\") return run(API.sitemap, request, env, { robots: \"1\" });\n    if (p.startsWith(\"/api/\")) {\n      const name = p.slice(5);\n      if (!Object.prototype.hasOwnProperty.call(API, name)) return new Response(\"No existe\", { status: 404 });\n      return (name === \"home\" || name === \"og\") ? page(name) : run(API[name], request, env);\n    }\n    if (p === \"/\" || p === \"/index.html\" || p === \"/template\" || p === \"/template.html\") return page(\"home\");\n\n    // Archivos reales (iconos, sw.js, privacidad, verificaci\u00f3n de Google...)\n    let asset = await env.ASSETS.fetch(request);\n    // Cloudflare quita \".html\" con una redirecci\u00f3n; Google necesita la direcci\u00f3n exacta\n    if (p.endsWith(\".html\") && asset.status >= 300 && asset.status < 400) {\n      asset = await env.ASSETS.fetch(new URL(p.slice(0, -5), request.url));\n    }\n    if (asset.status !== 404) return asset;\n\n    const slug = p.slice(1);\n    return /^[a-z0-9][a-z0-9-]*$/.test(slug) ? page(\"og\", { slug }) : page(\"home\");\n  }\n};\n";

const esTienda = fs.existsSync(here("template.html"));
const esPages = !!process.env.CF_PAGES; // Cloudflare Pages define esta variable
fs.rmSync(here("dist"), { recursive: true, force: true });

const config = {
  name: process.env.WRANGLER_CI_OVERRIDE_NAME || "tienda",
  compatibility_date: "2026-09-01",
  assets: { directory: "./dist" }
};

if (esTienda) {
  fs.cpSync(here("public"), here("dist"), { recursive: true });
  fs.copyFileSync(here("template.html"), here("dist", "template.html"));
  let code = SHIM + "const API = {};\n";
  for (const f of fs.readdirSync(here("api")).filter(f => f.endsWith(".js")).sort()) {
    const n = f.slice(0, -3);
    code += `\nAPI["${n}"] = (function (module, process) {\n` +
      fs.readFileSync(here("api", f), "utf8").replace(/\r\n/g, "\n") +
      "\nreturn module.exports;\n})({ exports: {} }, PROCESS);\n";
  }
  fs.mkdirSync(here(".cf"), { recursive: true });
  fs.writeFileSync(here(".cf", "worker.js"), code + ROUTER);
  config.main = "./.cf/worker.js";
  config.keep_vars = true;
  config.assets.binding = "ASSETS";
  config.assets.run_worker_first = ["/*", "!/*.png", "!/manifest.json", "!/sw.js"];
} else {
  // Administrador y vendedor: solo archivos
  const omitir = ["dist", "node_modules", "cloudflare-build.js", "wrangler.jsonc", "vercel.json", "package.json", "package-lock.json"];
  fs.mkdirSync(here("dist"));
  for (const f of fs.readdirSync(__dirname)) {
    if (f.startsWith(".") || omitir.includes(f)) continue;
    fs.cpSync(here(f), here("dist", f), { recursive: true });
  }
}
if (!esPages) {
  fs.writeFileSync(here("wrangler.jsonc"), JSON.stringify(config, null, 2));
} else if (esTienda) {
  fs.copyFileSync(here(".cf", "worker.js"), here("dist", "_worker.js"));
  fs.writeFileSync(here("dist", "404.html"), '<!doctype html><meta charset="utf-8"><title>No encontrado</title><p>Página no encontrada</p>');
  fs.writeFileSync(here("dist", "_routes.json"), JSON.stringify({ version: 1, include: ["/*"], exclude: ["/*.png", "/manifest.json", "/sw.js"] }));
}
console.log("Listo:", esTienda ? "tienda" : "aplicación");
