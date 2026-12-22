#!/usr/bin/env node
/*
 * Builds the After Hours blog from blog-src/*.html. No dependencies: `node tools/build-blog.mjs`.
 *   --og       also render a share image for any post that doesn't have one yet (needs Google Chrome)
 *   --og=all   re-render every share image
 * Writes after-hours/blog/index.html, after-hours/blog/<slug>/index.html, sitemap.xml and robots.txt,
 * and refuses to build (exit 1) if a post breaks the house rules. See README.md > Blog.
 */
import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync, mkdtempSync, rmSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SITE = "https://vibeappsllc.com";
const APP = `${SITE}/after-hours/`;
const BLOG = `${APP}blog/`;
const SRC = join(ROOT, "blog-src");
const OUT = join(ROOT, "after-hours", "blog");

/* When the app goes live, put the store links here and rebuild: every post's call to action updates. */
const STORES = { appStore: "https://apps.apple.com/app/id6839489513", googlePlay: "https://play.google.com/store/apps/details?id=com.afterhourscouples.app" };

const HEATS = { flirty: "Flirty", steamy: "Steamy", fiery: "Fiery" };
const ALLOWED = {
  p: ["lede"], h2: [], h3: [], ul: [], ol: [], li: [], strong: [], em: [], a: [], blockquote: [],
  div: ["tip", "app"], span: ["heat flirty", "heat steamy", "heat fiery"],
};
const BANNED = [/[\u2013\u2014]/, /fuck/i, /cunt/i, /\bcocks?\b/i, /\b(Taylor|Bryant)\b/];

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const text = (html) => html.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/\s+/g, " ").trim();
const slugify = (s) => s.toLowerCase().replace(/&/g, " and ").replace(/['"]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const longDate = (d) => new Date(d + "T12:00:00Z").toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
const chip = (h) => `<span class="heat ${h}">${HEATS[h]}</span>`;

/* ---------- read and check the posts ---------- */
const errors = [];
const posts = readdirSync(SRC).filter((f) => f.endsWith(".html")).map((file) => {
  const raw = readFileSync(join(SRC, file), "utf8");
  const m = raw.match(/^\s*<!--([\s\S]*?)-->\s*([\s\S]*)$/);
  if (!m) { errors.push(`${file}: missing the header comment`); return null; }
  const meta = Object.fromEntries(m[1].split("\n").map((l) => l.match(/^\s*([a-z_]+):\s*(.*?)\s*$/)).filter(Boolean).map((x) => [x[1], x[2]]));
  const body = m[2].trim();
  const bad = (msg) => errors.push(`${file}: ${msg}`);
  for (const k of ["title", "description", "slug", "date", "heat", "related"]) if (!meta[k]) bad(`header is missing "${k}"`);
  if (meta.slug && `${meta.slug}.html` !== file) bad(`slug "${meta.slug}" doesn't match the file name`);
  if (meta.heat && !HEATS[meta.heat]) bad(`heat must be flirty, steamy or fiery`);
  if (meta.date && !/^\d{4}-\d{2}-\d{2}$/.test(meta.date)) bad(`date must be YYYY-MM-DD`);
  const seo = meta.seo_title || meta.title || "";
  if (seo.length > 65) bad(`seo_title is ${seo.length} characters (keep it to about 60)`);
  if (meta.description && (meta.description.length < 110 || meta.description.length > 165)) bad(`description is ${meta.description.length} characters (aim for 140 to 155)`);
  for (const [i, line] of raw.split("\n").entries()) for (const re of BANNED) if (re.test(line)) bad(`line ${i + 1} breaks a house rule (${re}): ${line.trim().slice(0, 90)}`);
  for (const t of body.matchAll(/<(\/?)([a-zA-Z0-9]+)([^>]*)>/g)) {
    const [, close, tag, attrs] = t;
    if (!(tag in ALLOWED)) { bad(`<${tag}> isn't allowed`); continue; }
    if (close) continue;
    const cls = attrs.match(/class="([^"]*)"/)?.[1];
    if (cls && !ALLOWED[tag].includes(cls)) bad(`<${tag} class="${cls}"> isn't allowed`);
    const rest = attrs.replace(/class="[^"]*"/, "").replace(/href="[^"]*"/, "").replace(tag === "ol" ? /start="\d+"/ : /^$/, "").trim();
    if (rest) bad(`<${tag}${attrs}> has attributes that aren't allowed`);
    if (tag === "a") {
      const href = attrs.match(/href="([^"]*)"/)?.[1] ?? "";
      const post = href.match(/^\.\.\/([a-z0-9-]+)\/$/);
      if (href !== "../../" && !post) bad(`link "${href}" must be ../<slug>/ or ../../`);
      if (post && !existsSync(join(SRC, `${post[1]}.html`))) bad(`link to "${post[1]}", which isn't a post`);
    }
  }
  if (!/^<p class="lede">/.test(body)) bad(`the body must start with <p class="lede">`);
  return { file, meta, body, title: meta.title, seo, related: (meta.related || "").split(",").map((s) => s.trim()).filter(Boolean) };
}).filter(Boolean);

const bySlug = new Map(posts.map((p) => [p.meta.slug, p]));
for (const p of posts) {
  if (p.related.length !== 3) errors.push(`${p.file}: related should list 3 posts`);
  for (const r of p.related) if (!bySlug.has(r) || r === p.meta.slug) errors.push(`${p.file}: related "${r}" isn't another post`);
}
if (errors.length) { console.error(`Blog not built. Fix these:\n- ${errors.join("\n- ")}`); process.exit(1); }

/* Newest first; same-day posts in this order. */
const FEATURED = ["date-night-ideas-at-home", "truth-or-dare-questions-for-couples", "questions-to-ask-your-partner", "sexy-games-for-couples",
  "valentines-day-ideas-for-couples", "how-to-spice-up-your-sex-life", "foreplay-ideas", "how-to-talk-dirty", "role-play-ideas-for-couples", "sex-positions-for-beginners"];
const rank = (s) => { const i = FEATURED.indexOf(s); return i < 0 ? -1 : i; };
posts.sort((a, b) => b.meta.date.localeCompare(a.meta.date) || rank(a.meta.slug) - rank(b.meta.slug));

/* ---------- shared pieces ---------- */
const head = ({ title, description, url, image, type, extra = "", up }) => `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${esc(title)}</title>
  <meta name="description" content="${esc(description)}">
  <link rel="canonical" href="${url}">
  <meta property="og:type" content="${type}">
  <meta property="og:site_name" content="After Hours">
  <meta property="og:title" content="${esc(title)}">
  <meta property="og:description" content="${esc(description)}">
  <meta property="og:url" content="${url}">
  <meta property="og:image" content="${image}">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta name="twitter:card" content="summary_large_image">${extra}
  <link rel="icon" href="${up}favicon.png">
  <link rel="apple-touch-icon" href="${up}apple-touch-icon.png">
  <link rel="stylesheet" href="${up}style.css">
  <link rel="stylesheet" href="${up}blog/blog.css">
</head>`;

const header = (up, here) => `  <header class="site">
    <a class="brand" href="${up}"><img src="${up}apple-touch-icon.png" alt=""><span>After Hours</span></a>
    <nav><a href="${up}blog/"${here ? ' aria-current="page"' : ""}>Blog</a><a href="${up}">The app</a></nav>
  </header>`;

const footer = (up) => `  <footer>
    <p>© ${new Date().getFullYear()} Vibe Apps LLC · <a href="${up}">After Hours</a> · <a href="${up}privacy.html">Privacy</a> · <a href="${up}terms.html">Terms</a></p>
    <p>For adults 18 and older. General information for couples, not medical advice.</p>
  </footer>`;

const store = (label, url) => url ? `<a class="badge" href="${url}">${label}</a>` : `<span class="badge soon">${label} · coming soon</span>`;
const cta = (up) => `  <aside class="cta">
    <img src="${up}apple-touch-icon.png" alt="After Hours app icon" width="76" height="76">
    <div>
      <p class="kicker">Play it tonight</p>
      <p class="cta-name">After Hours</p>
      <p>Truth or dare, sex dice, a spinning wheel, guided scenes and an illustrated positions library: a private game night for two on one phone. Pick your heat, Flirty, Steamy or Fiery, and let the app deal.</p>
      <div class="badges">${store("App Store", STORES.appStore)}${store("Google Play", STORES.googlePlay)}</div>
    </div>
  </aside>`;

const ld = (obj) => `\n  <script type="application/ld+json">${JSON.stringify(obj).replace(/</g, "\\u003c")}</script>`;
const ogUrl = (name) => `${BLOG}og/${name}.jpg`;

/* ---------- posts ---------- */
for (const p of posts) {
  const { meta } = p;
  const url = `${BLOG}${meta.slug}/`;
  const words = text(p.body).split(" ").length;
  const minutes = Math.max(1, Math.round(words / 230));
  const ids = new Set();
  const toc = [];
  let body = p.body.replace(/<h2>([\s\S]*?)<\/h2>/g, (_m, inner) => {
    const label = text(inner.replace(/<span class="heat[^"]*">[\s\S]*?<\/span>/g, ""));
    let id = slugify(label) || "section";
    for (let n = 2; ids.has(id); n++) id = `${slugify(label)}-${n}`;
    ids.add(id);
    toc.push(`<li><a href="#${id}">${esc(label)}</a></li>`);
    return `<h2 id="${id}">${inner}</h2>`;
  });
  const lede = body.match(/^<p class="lede">[\s\S]*?<\/p>/)[0];
  body = body.slice(lede.length).trim();
  const tocHtml = toc.length >= 4 ? `\n    <details class="toc"><summary>In this post</summary><ol>${toc.join("")}</ol></details>` : "";
  const related = p.related.map((s) => bySlug.get(s)).map((r) =>
    `<a class="rcard" href="../${r.meta.slug}/"><span class="heat ${r.meta.heat}">${HEATS[r.meta.heat]}</span><strong>${esc(r.title)}</strong></a>`).join("\n      ");
  const schema = { "@context": "https://schema.org", "@graph": [
    { "@type": "BlogPosting", headline: p.title, description: meta.description, url, mainEntityOfPage: url, image: ogUrl(meta.slug),
      datePublished: meta.date, dateModified: meta.updated || meta.date, wordCount: words, inLanguage: "en-US", isFamilyFriendly: meta.heat === "flirty",
      author: { "@type": "Organization", name: "After Hours", url: APP },
      publisher: { "@type": "Organization", name: "Vibe Apps LLC", url: `${SITE}/`, logo: { "@type": "ImageObject", url: `${APP}apple-touch-icon.png` } } },
    { "@type": "BreadcrumbList", itemListElement: [
      { "@type": "ListItem", position: 1, name: "After Hours", item: APP },
      { "@type": "ListItem", position: 2, name: "Blog", item: BLOG },
      { "@type": "ListItem", position: 3, name: p.title, item: url } ] } ] };
  const html = `${head({ title: p.seo, description: meta.description, url, image: ogUrl(meta.slug), type: "article", up: "../../",
    extra: `\n  <meta property="article:published_time" content="${meta.date}">${ld(schema)}` })}
<body>
<div class="wrap">
${header("../../", false)}

  <article class="post">
    <p class="crumbs"><a href="../">Blog</a></p>
    <h1>${esc(p.title)}</h1>
    <p class="meta">${chip(meta.heat)}<span>${minutes} min read</span><span>${longDate(meta.updated || meta.date)}</span>${meta.heat === "fiery" ? "<span>18+</span>" : ""}</p>
    ${lede}${tocHtml}

${body.replace(/^/gm, "    ")}
  </article>

${cta("../../")}

  <section class="related">
    <h2>Keep reading</h2>
    <div class="rlist">
      ${related}
    </div>
  </section>

${footer("../../")}
</div>
</body>
</html>
`;
  mkdirSync(join(OUT, meta.slug), { recursive: true });
  writeFileSync(join(OUT, meta.slug, "index.html"), html);
  p.minutes = minutes;
  p.words = words;
}

/* ---------- index ---------- */
const INDEX_TITLE = "The After Hours Blog: Date Night Ideas and Sex Tips for Couples";
const INDEX_DESC = "Date night ideas, games for couples, conversation starters and frank, practical sex tips for long-term couples who want more fun together.";
const cards = posts.map((p) => `      <a class="pcard" href="${p.meta.slug}/">
        <p class="meta">${chip(p.meta.heat)}<span>${p.minutes} min read</span></p>
        <h2>${esc(p.title)}</h2>
        <p>${esc(p.meta.description)}</p>
      </a>`).join("\n");
const indexSchema = { "@context": "https://schema.org", "@type": "Blog", name: "The After Hours Blog", url: BLOG, description: INDEX_DESC,
  publisher: { "@type": "Organization", name: "Vibe Apps LLC", url: `${SITE}/` },
  blogPost: posts.map((p) => ({ "@type": "BlogPosting", headline: p.title, url: `${BLOG}${p.meta.slug}/`, datePublished: p.meta.date })) };
writeFileSync(join(OUT, "index.html"), `${head({ title: INDEX_TITLE, description: INDEX_DESC, url: BLOG, image: ogUrl("index"), type: "website", up: "../", extra: ld(indexSchema) })}
<body>
<div class="wrap">
${header("../", true)}

  <section class="blog-hero">
    <p class="kicker">The After Hours blog</p>
    <h1>More fun, together</h1>
    <p class="lede">Date night ideas, games, questions worth asking and frank, practical advice for couples who've been together a while and want it to stay exciting.</p>
  </section>

  <section class="plist">
${cards}
  </section>

${cta("../")}

${footer("../")}
</div>
</body>
</html>
`);

/* ---------- sitemap and robots ---------- */
const urls = [
  [`${SITE}/`], [APP], [`${APP}privacy.html`], [`${APP}terms.html`],
  [`${SITE}/dawnward/`], [`${SITE}/dawnward/privacy.html`],
  [BLOG, posts.map((p) => p.meta.updated || p.meta.date).sort().at(-1)],
  ...posts.map((p) => [`${BLOG}${p.meta.slug}/`, p.meta.updated || p.meta.date]),
];
writeFileSync(join(ROOT, "sitemap.xml"), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map(([u, d]) => `  <url><loc>${u}</loc>${d ? `<lastmod>${d}</lastmod>` : ""}</url>`).join("\n")}
</urlset>
`);
writeFileSync(join(ROOT, "robots.txt"), `User-agent: *
Disallow: /blog-src/
Disallow: /tools/

Sitemap: ${SITE}/sitemap.xml
`);

/* ---------- share images (1200 x 630) ---------- */
const og = process.argv.find((a) => a.startsWith("--og"));
if (og) {
  const all = og === "--og=all";
  const chrome = process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
  const fonts = pathToFileURL(join(ROOT, "after-hours", "fonts")).href;
  const icon = pathToFileURL(join(ROOT, "after-hours", "apple-touch-icon.png")).href;
  mkdirSync(join(OUT, "og"), { recursive: true });
  const jobs = [{ name: "index", title: "Date night ideas, games and sex tips for couples", heat: null },
    ...posts.map((p) => ({ name: p.meta.slug, title: p.title, heat: p.meta.heat }))];
  const tmp = mkdtempSync(join(tmpdir(), "og-"));
  let made = 0;
  for (const j of jobs) {
    const out = join(OUT, "og", `${j.name}.jpg`);
    if (existsSync(out) && !all) continue;
    const size = j.title.length < 45 ? 78 : j.title.length < 75 ? 66 : 56;
    const page = join(tmp, `${j.name}.html`);
    writeFileSync(page, `<!doctype html><html><head><meta charset="utf-8"><style>
@font-face { font-family: GV; src: url("${fonts}/great-vibes.woff2") }
@font-face { font-family: Cor; font-weight: 700; src: url("${fonts}/cormorant-700.woff2") }
@font-face { font-family: Int; font-weight: 600; src: url("${fonts}/inter-600.woff2") }
html, body { margin: 0; width: 1200px; height: 630px; overflow: hidden }
body { background: radial-gradient(ellipse 90% 120% at 50% -20%, #6a1227 0%, #2a0710 50%, #0b0205 92%); color: #f8ece6; font-family: Int }
.frame { position: absolute; inset: 26px; border: 1.5px solid rgba(224,184,103,.45); border-radius: 30px; padding: 46px 58px; display: flex; flex-direction: column }
.brand { display: flex; align-items: center; gap: 18px }
.brand img { width: 74px; height: 74px; border-radius: 18px }
.brand span { font: 400 62px/1 GV; color: #f6dc9c }
h1 { font: 700 ${size}px/1.06 Cor; color: #f6dc9c; margin: auto 0; max-width: 1000px; letter-spacing: -.005em }
.foot { display: flex; align-items: center; justify-content: space-between; font: 600 21px/1 Int; color: #d9bcc1; letter-spacing: .02em }
.heat { font: 600 18px/1 Int; letter-spacing: .1em; text-transform: uppercase; padding: 10px 18px; border-radius: 999px; border: 1.5px solid }
.flirty { color: #ffb3c7; border-color: rgba(255,143,177,.6) } .steamy { color: #ffc48f; border-color: rgba(255,160,90,.6) } .fiery { color: #ff9a8a; border-color: rgba(255,90,80,.65) }
</style></head><body><div class="frame">
<div class="brand"><img src="${icon}"><span>After Hours</span></div>
<h1>${esc(j.title)}</h1>
<div class="foot"><span>Games and ideas for couples</span>${j.heat ? `<span class="heat ${j.heat}">${HEATS[j.heat]}</span>` : ""}</div>
</div></body></html>`);
    const png = join(tmp, `${j.name}.png`);
    const r = spawnSync(chrome, ["--headless=new", "--disable-gpu", "--hide-scrollbars", `--user-data-dir=${join(tmp, "prof")}`, "--force-device-scale-factor=1",
      "--window-size=1200,630", "--virtual-time-budget=3000", `--screenshot=${png}`, pathToFileURL(page).href], { stdio: "ignore", timeout: 60000 });
    if (r.status !== 0 || !existsSync(png)) { console.error(`Share image failed for ${j.name} (is Chrome at ${chrome}?)`); continue; }
    spawnSync("sips", ["-s", "format", "jpeg", "-s", "formatOptions", "84", png, "--out", out], { stdio: "ignore" });
    made++;
  }
  rmSync(tmp, { recursive: true, force: true });
  console.log(`Share images: ${made} rendered.`);
}

console.log(`Built ${posts.length} posts, the blog index, sitemap.xml and robots.txt.`);
for (const p of posts) console.log(`  ${p.meta.slug}  ${p.words} words, ${p.minutes} min, ${p.meta.heat}`);
