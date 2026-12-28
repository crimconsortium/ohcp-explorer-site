// The research brief page: runs the visitor's search, counts the mentions, and lets them change rows and wording and save the picture.
// The search and the passages are the same ones the search page uses. Nothing is sent anywhere and nothing is kept after the page is closed.
import { rank, table } from "../search.js";
import { results, analyze, wording, BARE } from "./count.js";
import { draw, fontsReady } from "./draw.js";

const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const num = n => n.toLocaleString("en-US");
const WORDS = JSON.parse($("#brief-words").textContent);      // the collection's own wording, from its site.toml
const blank = () => ({ count: null, dim: null, assume: false, overrides: {}, renames: {}, hidden: [], author: "", extra: "" });
let stash = {};   // rows and wording set aside for each split, so that looking at another split loses nothing
let data = null, settings = blank(), edits = {}, model = null, words = null, blob = null, blobUrl = null, rowLimit = 12, mentionLimit = 25, drawing = 0, searching = 0;
const canvas = document.createElement("canvas");

// ---------- running the search ----------
function say(html, bad) { const s = $("#status"); s.innerHTML = html; s.classList.toggle("bad", !!bad); }
const shown = q => esc(q.replace(/"/g, ""));
async function run(q) {
  const turn = ++searching, still = data && !$("#bench").hidden ? ` <strong>The brief below is still the earlier one, for “${shown(data.query)}”.</strong>` : "";
  if (!q) { say(""); return; }
  say("Searching...");
  let rows;
  try {
    const found = await rank(q);
    if (turn !== searching) return;
    if (!found.hits.length) {
      // An odd number of quotation marks leaves a phrase unfinished, and the search then finds nothing.
      const odd = (q.match(/"/g) || []).length % 2;
      say((odd ? `No passages found. The search has a quotation mark without its pair: ${esc(q)}. Add the other mark or take this one out.` : `No passages found for “${shown(q)}”. Try another word or name.`) + still, true); return;
    }
    say(`Reading ${num(found.hits.length)} ${found.hits.length === 1 ? "passage" : "passages"}...`);
    const t = await table(q, found);
    if (turn !== searching) return;
    rows = t.lines.slice(1).map(l => Object.fromEntries(t.lines[0].map((h, i) => [h, l[i]])));
  } catch (e) { console.error(e); if (turn === searching) say("The search did not work. Reload the page and try again." + still, true); return; }
  const d = results(rows, q, WORDS), m = analyze(d, blank());
  if (m.error) { say(esc(m.error) + still, true); return; }
  data = d; stash = {}; settings = blank(); settings.author = $("#author").value; settings.extra = $("#extra").value; edits = {}; rowLimit = 12; mentionLimit = 25;
  $("#bench").hidden = false; $("#back").hidden = false; $("#back a").href = "../?q=" + encodeURIComponent(q);
  update(true);
}
$("#bf").addEventListener("submit", e => {
  e.preventDefault(); const q = $("#bq").value.trim();
  // Each search is a step the Back button can return to.
  if (q !== asked()) history.pushState(null, "", q ? "?q=" + encodeURIComponent(q) : location.pathname);
  run(q);
});
const asked = () => (new URLSearchParams(location.search).get("q") || "").trim();
addEventListener("popstate", () => { const q = asked(); $("#bq").value = q; if (q) run(q); else { searching++; say(""); } });
{ const q = (new URLSearchParams(location.search).get("q") || "").trim(); if (q) { $("#bq").value = q; run(q); } }

// ---------- working out the brief and showing the controls ----------
function update(fresh) {
  model = analyze(data, settings);
  if (model.error) { say(esc(model.error), true); $("#bench").hidden = true; return; }
  settings.count = model.option.id; settings.dim = model.dim.id;
  words = wording(model, edits, settings.author, settings.extra);
  const st = model.stats, left = [];
  if (st.speakerOnly) left.push(`${num(st.speakerOnly)} left out because ${model.option.patterns[0].length > 1 ? "the phrase" : "the word"} is only in the speaker’s name`);
  if (st.related) left.push(`${num(st.related)} left out because ${model.option.patterns[0].length > 1 ? "the phrase" : "the word"} itself is not in the passage`);
  say(`The search for “${shown(data.query)}” found <strong>${num(st.results)} ${st.results === 1 ? "passage" : "passages"}</strong>. Counted <strong>${num(model.mentions.length)} ${model.mentions.length === 1 ? "mention" : "mentions"}</strong> in ${num(st.withWord)} of them${left.length ? "; " + left.join(", and ") : ""}.`);

  const c = $("#count"); $("#countField").hidden = model.options.length < 2;
  c.innerHTML = model.options.map(o => `<option value="${esc(o.id)}"${o.id === model.option.id ? " selected" : ""}>${esc(o.label)}</option>`).join("");
  $("#dim").innerHTML = model.dims.map(d => `<option value="${d.id}"${d.id === model.dim.id ? " selected" : ""}>${esc(d.id === "name" && model.person ? `Which ${model.T} is meant` : d.label)}</option>`).join("");
  const nameDim = model.dim.id === "name";
  $("#assumeField").hidden = !nameDim || !model.person; $("#assume").checked = !!settings.assume;
  $("#assumeText").innerHTML = `When a passage says only “${esc(model.T)}”, count it as the ${esc(model.T)} the interview is with, or as the only ${esc(model.T)} that interview names in full. <span class="hint">This is a guess, meant for people’s names. The brief’s note will say it was made.</span>`;
  showRows(); showMentions(); showWords(fresh); render();
}

function showRows() {
  const barred = new Set(model.others.map(g => g.label)), all = model.groups, list = all.slice(0, rowLimit);
  $("#rows").innerHTML = list.map((g, i) => `<li class="${g.hidden ? "off" : ""}${barred.has(g.label) ? " small" : ""}"><input value="${esc(g.label)}" data-row="${i}" aria-label="Name of row ${i + 1}" autocomplete="off"><span class="n">${num(g.count)}${barred.has(g.label) && !g.hidden ? `<small>${model.otherShown ? "in “other”" : "not shown"}</small>` : ""}</span><label class="out"><input type="checkbox" data-out="${i}" aria-label="Leave out ${esc(g.label)}"${g.hidden ? " checked" : ""}><span aria-hidden="true">Leave out</span></label></li>`).join("");
  const more = $("#moreRows"); more.hidden = all.length <= rowLimit; more.textContent = `Show all ${num(all.length)} rows`;
  $("#resetRows").hidden = !(Object.keys(settings.renames).length || settings.hidden.length);
  $("#resetMentions").hidden = !Object.keys(settings.overrides).length;
  $("#groupNames").innerHTML = all.slice(0, 200).map(g => `<option value="${esc(g.label)}">`).join("");
}
$("#rows").addEventListener("change", e => {
  const t = e.target;
  if (t.dataset.row != null) {
    const g = model.groups[+t.dataset.row], next = t.value.trim().replace(/\s+/g, " ");
    if (next === g.label) return;
    // Every mention in this row takes the new name; an empty box puts the page's own name back.
    model.mentions.forEach(m => { if (m.group !== g.label) return; if (settings.overrides[m.id] != null) { if (next) settings.overrides[m.id] = next; else delete settings.overrides[m.id]; } });
    g.keys.forEach(k => { if (next) settings.renames[k] = next; else delete settings.renames[k]; });
    if (g.hidden && next) settings.hidden = settings.hidden.filter(h => h !== g.label).concat(next);
    update();
  } else if (t.dataset.out != null) {
    const g = model.groups[+t.dataset.out];
    settings.hidden = t.checked ? settings.hidden.concat(g.label) : settings.hidden.filter(h => h !== g.label);
    update();
  }
});
$("#moreRows").addEventListener("click", () => { rowLimit = 1e9; showRows(); });
$("#resetRows").addEventListener("click", () => { settings.renames = {}; settings.hidden = []; update(); });
$("#resetMentions").addEventListener("click", () => { settings.overrides = {}; update(); });
// Changing what is counted or how it is split sets the present rows and wording aside, and brings them back on return.
const keep = () => { stash[settings.count + "|" + settings.dim] = { renames: settings.renames, hidden: settings.hidden, edits }; stash[settings.count] = { overrides: settings.overrides, assume: settings.assume, dim: settings.dim }; };
const bring = () => { const k = stash[settings.count + "|" + settings.dim] || {}; settings.renames = k.renames || {}; settings.hidden = k.hidden || []; edits = k.edits || {}; rowLimit = 12; };
$("#count").addEventListener("change", e => {
  keep(); const was = stash[e.target.value] || {};
  settings = { ...blank(), count: e.target.value, dim: was.dim || null, assume: !!was.assume, overrides: was.overrides || {}, author: settings.author, extra: settings.extra };
  if (!settings.dim) { const m = analyze(data, settings); if (!m.error) settings.dim = m.dim.id; }
  bring(); update(true);
});
$("#dim").addEventListener("change", e => { keep(); settings.dim = e.target.value; bring(); update(true); });
$("#assume").addEventListener("change", e => { settings.assume = e.target.checked; update(); });

// ---------- reading each mention ----------
function showMentions() {
  const box = $("#review"), nameDim = model.dim.id === "name"; box.hidden = !nameDim; if (!nameDim) return;
  const only = $("#reviewShow").value === "open";
  const pool = model.mentions.filter(m => !only || m.key === BARE || m.assumed || settings.overrides[m.id] != null), list = pool.slice(0, mentionLimit);
  $("#mentions").innerHTML = list.length ? list.map(m => {
    const t = m.row.text, a = Math.max(0, m.s - 110), b = Math.min(t.length, m.e + 110), clean = esc;      // the passage's own characters, unchanged
    const safe = (m.row.link || "").startsWith(`https://${WORDS.domain}/`);
    return `<li><p class="ex">${a ? "…" : ""}${clean(t.slice(a, m.s))}<mark>${clean(t.slice(m.s, m.e))}</mark>${clean(t.slice(m.e, b))}${b < t.length ? "…" : ""}</p>
      <p class="who">${esc(m.row.speaker)}${m.row.interview && m.row.interview !== m.row.speaker ? `, in the ${esc(m.row.interview)} interview` : ""}${m.row.year ? `, ${esc(m.row.year)}` : ""}${safe ? `. <a href="${esc(m.row.link)}" target="_blank" rel="noopener">Read the passage</a>` : ""}${m.assumed && settings.overrides[m.id] == null ? `<span class="tag">a guess</span>` : ""}</p>
      <div class="as"><label for="m${m.id}">Counted as</label><input id="m${m.id}" data-mention="${m.id}" value="${esc(m.group)}" list="groupNames" autocomplete="off"></div></li>`;
  }).join("") : `<li><p class="hint">Every mention here comes with a second name.</p></li>`;
  const more = $("#moreMentions"); more.hidden = pool.length <= mentionLimit; more.textContent = `Show ${num(Math.min(50, pool.length - mentionLimit))} more of ${num(pool.length)}`;
}
$("#mentions").addEventListener("change", e => {
  const id = e.target.dataset.mention; if (id == null) return;
  const v = e.target.value.trim().replace(/\s+/g, " "); if (v) settings.overrides[id] = v; else delete settings.overrides[id];
  update();
});
$("#reviewShow").addEventListener("change", () => { mentionLimit = 25; showMentions(); });
$("#moreMentions").addEventListener("click", () => { mentionLimit += 50; showMentions(); });

// ---------- wording ----------
function suggested(k) {
  const a = model.auto, f = k.match(/^f(\d)([nt])$/);
  return f ? (a.findings[+f[1]]?.[f[2]] || "") : a[k] || "";
}
function showWords(force) {
  $$("[data-edit]").forEach(el => { const k = el.dataset.edit, v = edits[k] != null ? edits[k] : suggested(k); if (force || document.activeElement !== el) el.value = v; });
  $("#editWarn").hidden = !Object.keys(edits).length;
}
document.addEventListener("input", e => {
  const k = e.target.dataset && e.target.dataset.edit;
  if (k) { const v = e.target.value.replace(/\s*\n\s*/g, " "); if (v === suggested(k)) delete edits[k]; else edits[k] = v; $("#editWarn").hidden = !Object.keys(edits).length; words = wording(model, edits, settings.author, settings.extra); render(true); }
  else if (e.target.id === "extra") { settings.extra = e.target.value; words = wording(model, edits, settings.author, settings.extra); render(true); }
  else if (e.target.id === "author") { settings.author = e.target.value; stale(); clearTimeout(authorWait); authorWait = setTimeout(() => update(), 250); }
});
let authorWait;
document.addEventListener("focusout", e => {
  const k = e.target.dataset && e.target.dataset.edit; if (!k) return;
  if (k === "headline" && !e.target.value.trim()) { delete edits.headline; showWords(true); }
});
$("#resetWords").addEventListener("click", () => { edits = {}; update(true); });

// ---------- the picture ----------
let wait;
// The picture on hand is out of date the moment anything changes, so it cannot be saved or copied until the new one is drawn.
function stale() { blob = null; drawing++; $("#save").disabled = true; $("#copyImg").disabled = true; }
function render(typing) { stale(); clearTimeout(wait); wait = setTimeout(paint, typing ? 180 : 0); }
async function paint() {
  const turn = ++drawing, w = words, m = model;
  await fontsReady([w.headline, w.sub, w.note, w.limitations, w.source, w.cite ? w.cite.before : "", ...m.bars.map(b => b.label), ...w.findings.map(f => f.t)].join(" "));
  if (turn !== drawing) return;
  const img = $("#brief"), fw = $("#fitWarn");
  // With nothing counted there is no picture to draw, and the page says why.
  img.hidden = !m.n;
  if (!m.n) {
    fw.hidden = false; fw.textContent = m.mentions.length ? "Every row is left out, so there is nothing to draw. Untick “Leave out” on a row." : "Nothing is counted this way, so there is nothing to draw. Choose something else to count, or search for another word.";
    $("#alt").value = ""; $("#altCount").textContent = ""; return;
  }
  const fit = draw(canvas, m, w, 2);
  const problems = [];
  if (fit.overlap) problems.push("There is too much text to fit the page. Shorten the note or the findings.");
  if (fit.labelsCut) problems.push(`${fit.labelsCut === 1 ? "One row name is" : `${fit.labelsCut} row names are`} too long and ${fit.labelsCut === 1 ? "is" : "are"} cut short. Shorten ${fit.labelsCut === 1 ? "it" : "them"} under “Rows”.`);
  if (fit.numsCut) problems.push(`${fit.numsCut === 1 ? "A finding’s number is" : "Some of the findings’ numbers are"} too long for the space and ${fit.numsCut === 1 ? "is" : "are"} cut short.`);
  if (m.otherShown && !w.note.includes("*")) problems.push("The last row is marked * but the note no longer says what it stands for.");
  fw.hidden = !problems.length; fw.textContent = problems.join(" ");
  $("#alt").value = w.alt; $("#altCount").textContent = `${num(w.alt.length)} characters`;
  canvas.toBlob(b => {
    if (turn !== drawing || !b) return;
    blob = b; $("#save").disabled = false; $("#copyImg").disabled = false; const old = blobUrl; blobUrl = URL.createObjectURL(b);
    img.src = blobUrl; img.alt = w.alt; if (old) setTimeout(() => URL.revokeObjectURL(old), 2000);
  }, "image/png");
}
const slug = () => (data.query.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "").slice(0, 60) || "search");
$("#save").addEventListener("click", () => {
  if (!blob) return;
  const a = document.createElement("a"), url = URL.createObjectURL(blob);
  a.href = url; a.download = `${WORDS.name}-research-brief-${slug()}.png`; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000);
});
const flash = (b, text) => { const old = b.dataset.label || (b.dataset.label = b.textContent); b.textContent = text; setTimeout(() => { b.textContent = old; }, 1800); };
if (navigator.clipboard && window.ClipboardItem) {
  const b = $("#copyImg"); b.hidden = false;
  b.addEventListener("click", async () => { if (!blob) return; try { await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]); flash(b, "Copied"); } catch (e) { flash(b, "Copying is blocked here"); } });
}
$("#copyAlt").addEventListener("click", async e => {
  const b = e.currentTarget, t = $("#alt");
  try { await navigator.clipboard.writeText(t.value); flash(b, "Copied"); } catch (x) { t.focus(); t.select(); flash(b, "Selected: now press Ctrl+C or Cmd+C"); }
});
