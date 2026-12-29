// Passage search for the public site. Each passage is its own record in a Pagefind index, built in the browser's own files: no server, no tracking.
// Pagefind matches every word, so long questions would find nothing. Here common words are dropped, each remaining word is searched,
// and passages are ranked by how many of the words they hold, rarer words counting more. Quoted phrases must match exactly.
const STOP = new Set(["a","about","after","all","also","am","an","and","any","anybody","anyone","are","as","at","be","because","been","before","being","but","by","can","could","did","do","does","doing","done","for","from","get","got","had","has","have","he","her","him","his","how","i","if","in","into","is","it","its","just","like","me","more","most","my","no","not","of","on","one","or","our","out","over","said","say","says","she","should","so","some","someone","speak","talk","tell","than","that","the","their","them","then","there","these","they","this","those","through","to","too","up","us","was","we","were","what","when","where","which","who","whom","whose","why","will","with","would","you","your"]);
const $ = s => document.querySelector(s), esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
// This file sits at the top of the site, so the index and the passages are found from here, whichever page asks.
const HOME = new URL(".", import.meta.url);
let pf, total = 0;
async function ready() {
  if (!pf) { pf = await import(new URL("pagefind/pagefind.js", HOME).href); await pf.init(); total = (await pf.search(null, { filters: {} })).unfilteredResultCount || 14000; }
  return pf;
}
export function parse(q) {
  const phrases = (q.match(/"[^"]+"/g) || []).map(p => p.trim());
  const words = [...new Set((q.replace(/"[^"]*"?/g, " ").toLowerCase().match(/[\p{L}\p{N}'-]+/gu) || []).map(w => w.replace(/'s$/, "")).filter(w => w.length > 1 && !STOP.has(w)))];
  return { phrases, words };
}
// For a word it does not have, Pagefind returns passages for a shorter one (bitcoin: bit). A quoted search never does that, so it tells whether
// the word, or another form of it, is there. Failing that, the start of a longer word counts (crimin: criminology).
const letters = s => s.toLowerCase().replace(/[^\p{L}\p{N}\s]+/gu, "");
// Words of up to three letters match only as themselves, or go would find good and government.
async function find(p, w) {
  const exact = await p.search(`"${w}"`); if (exact.results.length && w.length <= 3) return exact;
  await p.preload(w + "zz");               // longer words (schoolhouse) can sit in the next piece of the index
  const near = await p.search(w), first = near.results[0]; if (exact.results.length) return near; if (!first) return null;
  const start = letters(w); return (await first.data()).content.split(/\s+/).some(x => letters(x).startsWith(start) || x.toLowerCase().split(/[^\p{L}\p{N}]+/u).some(y => y.startsWith(start))) ? near : null;
}
export async function rank(q) {
  const p = await ready(), { phrases, words: typed } = parse(q);
  const words = [], missing = [], lists = [];
  for (const w of typed) { const l = await find(p, w); if (l) { words.push(w); lists.push(l); } else missing.push(w); }
  if (!phrases.length && !words.length) return { used: [], hits: [], missing };
  const score = new Map(), keep = new Map();
  const add = (r, s) => { score.set(r.id, (score.get(r.id) || 0) + s); keep.set(r.id, r); };
  if (phrases.length) {                         // every phrase must be there; other words only change the order. Pagefind reads quotes only around a whole search, so each goes alone
    const found = []; for (const f of phrases) found.push((await p.search(f)).results);
    const all = found.map(l => new Set(l.map(r => r.id)));
    found[0].forEach((r, i) => { if (all.every(a => a.has(r.id))) add(r, 1 + 1 / (i + 1)); });
    lists.forEach(l => l.results.forEach(r => { if (score.has(r.id)) add(r, 1); }));
  } else {
    lists.forEach(l => {
      const idf = Math.log(1 + total / (l.results.length + 1)), top = l.results.length ? l.results[0].score : 1;
      l.results.forEach((r, i) => {           // past the best 3,000 a match is listed and counted, but does not change the order
        add(r, i < 3000 ? idf * (0.5 + 0.5 * r.score / top) : 1e-6);
      });
    });
  }
  const hits = [...score.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => keep.get(id));
  return { used: [...phrases, ...words], hits, missing };
}
// Every result, not only those on screen, as a spreadsheet file made in the visitor's browser.
// Excel reads a cell that starts with = + - or @ as a formula, so those get an apostrophe in front.
const cell = v => { const s = String(v ?? "").replace(/^[=+\-@\t\r]/, "'$&"); return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
// The rows of that file. The research brief page counts from the same rows, so a brief and a download of one search always agree.
export async function table(q, { used, hits }) {
  const r = await fetch(new URL("passages.json", HOME), { cache: "no-cache" });
  if (!r.ok) throw new Error("passages.json: " + r.status);
  const all = await r.json(), lines = [["rank", "exact_words_found", ...all.columns, "search", "credit"]];
  // The search also finds related forms (court for courts) and longer words (courtroom). This column says what is really there.
  const plain = s => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim(), terms = used.map(u => [u, ` ${plain(u)} `]), who = all.columns.indexOf("speaker"), text = all.columns.indexOf("text");
  hits.forEach((h, i) => {
    const row = all.rows[h.id]; if (!row) throw new Error("No passage " + h.id);      // never a file that is quietly short
    lines.push([i + 1, terms.filter(t => ` ${plain(row[who])} | ${plain(row[text])} `.includes(t[1])).map(t => t[0]).join(" "), ...row, q, all.credit]);
  });
  return { name: all.name, lines };
}
async function download(q, found) {
  const { name, lines } = await table(q, found), used = found.used, subject = $("#subject")?.value;
  if (subject) lines.forEach((l, i) => l.splice(-1, 0, i ? subject : "subject"));      // a file cut to one subject says so on every row
  const url = URL.createObjectURL(new Blob(["\ufeff" + lines.map(l => l.map(cell).join(",")).join("\r\n") + "\r\n"], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a"), d = new Date(), two = n => String(n).padStart(2, "0");
  a.href = url; a.download = [name, "search", used.join(" ").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "").slice(0, 60), `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`].join("-") + ".csv";
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000);
}
// One subject only: the same search in the same order, then every passage from an interview on another subject is taken out.
async function within(found, subject) {
  if (!subject) return found;
  const all = await (await fetch(new URL("topics.json", HOME), { cache: "no-cache" })).json();
  const names = Object.values(all).filter(t => t.subjects.includes(subject)).map(t => t.name);
  const ids = new Set((await (await ready()).search(null, { filters: { interview: { any: names } } })).results.map(r => r.id));
  return { ...found, hits: found.hits.filter(h => ids.has(h.id)) };
}
async function show(q, limit = 20) {
  const out = $("#out"); out.innerHTML = `<p class="hint">Searching...</p>`;
  const subject = $("#subject")?.value || "", found = await within(await rank(q), subject), { used, hits, missing } = found;
  const none = missing.length ? `<p>No passages found for: ${esc(missing.join(", "))}.</p>` : "";
  if (!used.length) { out.innerHTML = none ? none + `<p>Try other words, or browse the interviews.</p>` : `<p>Type a word or two to search.</p>`; return; }
  const brief = $("#sf").dataset.brief;      // set when the site has a research brief page
  const save = `<span class="get"><button class="save" type="button">Download ${hits.length === 1 ? "the 1 result" : `all ${hits.length.toLocaleString()} results`} (CSV)</button>${brief && !subject ? `<a class="mk" href="brief/?q=${encodeURIComponent(q)}">${esc(brief)}</a>` : ""}<span class="hint" role="status"></span></span>`;
  const phrases = used.some(u => u.startsWith('"'));
  const per = new Map(), pick = [];
  for (const h of hits) { if (pick.length >= limit) break; const d = await h.data(), k = d.filters.interview[0], n = per.get(k) || 0; if (n >= 3) continue; per.set(k, n + 1); pick.push(d); }
  out.innerHTML = none + `<p class="hint">Searched for: ${esc(used.join(" "))}. ${hits.length.toLocaleString()} ${hits.length === 1 ? "passage matches" : "passages match"} ${phrases ? "the quoted words" : used.length > 1 ? "at least one of these words or a related form" : "this word or a related form"}; showing the best ${pick.length}, at most three from any one interview.${subject ? ` Only interviews about: ${esc(subject)}.` : ""}</p>` + (hits.length ? save : "")
    + (pick.length ? pick.map(d => `<article class="hit"><h3><a href="${esc(d.url.replace(/^\//, ""))}">${esc(d.filters.speaker[0])}</a>${d.filters.role[0] !== "interviewee" && d.filters.role[0] !== "panelist" ? ` <span class="role">${esc(d.filters.role[0])}</span>` : ""}</h3>
      <p class="meta">${esc(d.filters.interview[0])} interview</p><p class="ex">${d.excerpt}</p></article>`).join("") : `<p>No passages match. Try other words, or browse the interviews.</p>`)
    + (hits.length ? `<div class="after">${hits.length > pick.length && pick.length >= limit ? `<button id="more" type="button">Show more</button>` : ""}${save}</div>` : "");
  out.querySelectorAll(".save").forEach(b => b.onclick = async () => {
    const label = b.textContent, msg = b.parentElement.querySelector("[role=status]"); b.disabled = true; b.textContent = "Preparing the file"; msg.textContent = "";
    try { await download(q, found); } catch (e) { console.error(e); msg.textContent = "The download did not work. Reload the page and try again."; }
    b.disabled = false; b.textContent = label;
  });
  const m = $("#more"); if (m) m.onclick = () => show(q, limit + 20);
}
window.explorerRank = async q => (await Promise.all((await rank(q)).hits.slice(0, 200).map(h => h.data()))).map(d => d.url);
document.addEventListener("DOMContentLoaded", () => {
  const f = $("#sf"); if (!f) return;
  f.addEventListener("submit", e => { e.preventDefault(); const q = $("#q").value.trim(); const a = new URLSearchParams(); if (q) a.set("q", q); if (pick?.value) a.set("subject", pick.value); history.replaceState(null, "", a.size ? "?" + a : location.pathname); show(q); });
  const pick = $("#subject"); if (pick) { pick.value = new URLSearchParams(location.search).get("subject") || ""; pick.addEventListener("change", () => $("#q").value.trim() && f.requestSubmit()); }
  const q = new URLSearchParams(location.search).get("q"); if (q) { $("#q").value = q; show(q); }
});
