// Passage search for the public site. Each passage is its own record in a Pagefind index, built in the browser's own files: no server, no tracking.
// Pagefind matches every word, so long questions would find nothing. Here common words are dropped, each remaining word is searched,
// and passages are ranked by how many of the words they hold, rarer words counting more. Quoted phrases must match exactly.
const STOP = new Set(["a","about","after","all","also","am","an","and","any","anybody","anyone","are","as","at","be","because","been","before","being","but","by","can","could","did","do","does","doing","done","for","from","get","got","had","has","have","he","her","him","his","how","i","if","in","into","is","it","its","just","like","me","more","most","my","no","not","of","on","one","or","our","out","over","said","say","says","she","should","so","some","someone","speak","talk","tell","than","that","the","their","them","then","there","these","they","this","those","through","to","too","up","us","was","we","were","what","when","where","which","who","whom","whose","why","will","with","would","you","your"]);
const $ = s => document.querySelector(s), esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
let pf, total = 0;
async function ready() {
  if (!pf) { pf = await import(new URL("pagefind/pagefind.js", document.baseURI).href); await pf.init(); total = (await pf.search(null, { filters: {} })).unfilteredResultCount || 14000; }
  return pf;
}
export function parse(q) {
  const phrases = (q.match(/"[^"]+"/g) || []).map(p => p.trim());
  const words = [...new Set((q.replace(/"[^"]*"?/g, " ").toLowerCase().match(/[\p{L}\p{N}'-]+/gu) || []).map(w => w.replace(/'s$/, "")).filter(w => w.length > 1 && !STOP.has(w)))];
  return { phrases, words };
}
export async function rank(q) {
  const p = await ready(), { phrases, words } = parse(q);
  if (!phrases.length && !words.length) return { used: [], hits: [] };
  const score = new Map(), keep = new Map();
  const add = (r, s) => { score.set(r.id, (score.get(r.id) || 0) + s); keep.set(r.id, r); };
  if (phrases.length) {                         // a phrase must be there; other words only change the order
    const must = await p.search([...phrases, ...words].join(" "));
    must.results.forEach((r, i) => add(r, 1 + 1 / (i + 1)));
  } else {
    const lists = await Promise.all(words.map(w => p.search(w)));
    lists.forEach(l => {
      const idf = Math.log(1 + total / (l.results.length + 1)), top = l.results.length ? l.results[0].score : 1;
      l.results.slice(0, 3000).forEach(r => add(r, idf * (0.5 + 0.5 * r.score / top)));
    });
  }
  const hits = [...score.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => keep.get(id));
  return { used: [...phrases, ...words], hits };
}
async function show(q, limit = 20) {
  const out = $("#out"); out.innerHTML = `<p class="hint">Searching.</p>`;
  const { used, hits } = await rank(q);
  if (!used.length) { out.innerHTML = `<p>Type a word or two to search.</p>`; return; }
  const per = new Map(), pick = [];
  for (const h of hits) { if (pick.length >= limit) break; const d = await h.data(), k = d.meta.interview, n = per.get(k) || 0; if (n >= 3) continue; per.set(k, n + 1); pick.push(d); }
  out.innerHTML = `<p class="hint">Searched for: ${esc(used.join(" "))}. ${hits.length.toLocaleString()} passages contain ${used.length > 1 ? "at least one of these" : "it"}; showing the best ${pick.length}, at most three from any one interview.</p>`
    + (pick.length ? pick.map(d => `<article class="hit"><h3><a href="${esc(d.url.replace(/^\//, ""))}">${esc(d.meta.title)}</a>${d.meta.role && d.meta.role !== "interviewee" && d.meta.role !== "panelist" ? ` <span class="role">${esc(d.meta.role)}</span>` : ""}</h3>
      <p class="meta">${esc(d.meta.interview)} interview</p><p class="ex">${d.excerpt}</p></article>`).join("") : `<p>No passages match. Try other words, or browse the interviews.</p>`)
    + (hits.length > pick.length && pick.length >= limit ? `<button id="more" type="button">Show more</button>` : "");
  const m = $("#more"); if (m) m.onclick = () => show(q, limit + 20);
}
window.explorerRank = async q => (await Promise.all((await rank(q)).hits.slice(0, 200).map(h => h.data()))).map(d => d.url);
document.addEventListener("DOMContentLoaded", () => {
  const f = $("#sf"); if (!f) return;
  f.addEventListener("submit", e => { e.preventDefault(); const q = $("#q").value.trim(); history.replaceState(null, "", q ? "?q=" + encodeURIComponent(q) : location.pathname); show(q); });
  const q = new URLSearchParams(location.search).get("q"); if (q) { $("#q").value = q; show(q); }
});
