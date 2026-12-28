// Works out everything a research brief shows from the results of one search.
// Nothing here touches the network or the page: it is counting only, so the same results always give the same brief.
// Wording that belongs to a collection comes in with the results, from the collection's site.toml.

// The Explorer drops these words from a search, so they are dropped here too.
const STOP = new Set(["a","about","after","all","also","am","an","and","any","anybody","anyone","are","as","at","be","because","been","before","being","but","by","can","could","did","do","does","doing","done","for","from","get","got","had","has","have","he","her","him","his","how","i","if","in","into","is","it","its","just","like","me","more","most","my","no","not","of","on","one","or","our","out","over","said","say","says","she","should","so","some","someone","speak","talk","tell","than","that","the","their","them","then","there","these","they","this","those","through","to","too","up","us","was","we","were","what","when","where","which","who","whom","whose","why","will","with","would","you","your"]);
// Capitalised words that start a sentence or a title, and so are not part of a name.
const NOT_NAME = new Set([...STOP, "well","yeah","yes","yep","okay","ok","oh","now","right","sure","hey","hi","hello","thanks","thank","dear","uh","um","here","maybe","actually","anyway","look","see","i'm","i've","i'd","i'll","it's","that's","he's","she's","we're","they're","there's","let","let's","did","does","do","is","was","were","are","has","have","had","dr","mr","mrs","ms","professor","prof","both","either","neither","even","only","still","again","once","while","until","since","though","although","unless","every","each","many","much","few","other","another","such","same","then","than","however","meanwhile","also","first","second","third","finally","later","today","yesterday","poor","old","young","good","great"]);
const MONTHS = ["January","February","March","April","May","June","July","August","September","October","November","December"];
const MON = ["Jan.","Feb.","March","April","May","June","July","Aug.","Sept.","Oct.","Nov.","Dec."];
export const BARE = "\u0000bare";

// ---------- taking in the results ----------
// rows: one object for each passage the search found, with the columns of the downloaded file (text, interview, speaker, role, year, link).
export function results(rows, query, words, date = new Date()) {
  const seen = new Set(), out = [];
  rows.forEach(r => {
    const o = { i: out.length };
    ["passage_id", "interview", "speaker", "role", "year", "text", "link"].forEach(c => { o[c] = String(r[c] ?? "").normalize("NFC"); });
    const k = o.passage_id + "\u0000" + o.text; if (o.passage_id && seen.has(k)) return;      // the same passage twice is counted once
    seen.add(k); out.push(o);
  });
  return { rows: out, query: String(query).trim(), date, words };
}

// ---------- what was searched for ----------
const WORD = /[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*/gu;
const bare = w => w.replace(/['’]s?$/i, "");
// Words are compared in lower case and without accents, as the search does: "José" finds "Jose".
const lower = s => s.toLowerCase().normalize("NFD").replace(/\p{M}+/gu, "");
// "courts" also finds "court", as the Explorer does, so the shared beginning of the word is what is matched.
function root(w) {
  w = lower(bare(w));
  if (w.length > 4 && w.endsWith("ies")) return w.slice(0, -3);
  if (w.length > 3 && w.endsWith("s") && !w.endsWith("ss")) return w.slice(0, -1);
  return w;
}
export function parseQuery(q) {
  const phrases = (q.match(/"[^"]+"/g) || []).map(p => p.slice(1, -1).trim()).filter(Boolean);
  const loose = q.replace(/"[^"]*"?/g, " ");
  const all = (loose.toLowerCase().match(/[\p{L}\p{N}'’-]+/gu) || []).map(w => w.replace(/['’]s$/, "").replace(/^[-'’]+|[-'’]+$/g, "")).filter(Boolean);
  const words = [...new Set(all.filter(w => w.length > 1 && !STOP.has(w)))];
  return { phrases, words, all };
}
const pattern = s => (s.match(WORD) || []).map(w => ({ word: lower(bare(w)), root: root(w) }));
// The choices offered under "What to count".
export function countOptions(q) {
  const { phrases, words, all } = parseQuery(q), out = [];
  phrases.forEach(p => out.push({ id: "p:" + p, label: `the phrase “${p}”`, term: p, patterns: [pattern(p)] }));
  if (all.length > 1 && words.length > 1) out.push({ id: "p:" + all.join(" "), label: `the phrase “${all.join(" ")}”`, term: all.join(" "), patterns: [pattern(all.join(" "))] });
  words.forEach(w => out.push({ id: "w:" + w, label: `the word “${w}”`, term: w, patterns: [pattern(w)] }));
  if (words.length > 1) out.push({ id: "any", label: `any of the words ${list(words.map(w => `“${w}”`), "or")}`, term: list(words, "or"), patterns: words.map(pattern), any: words });
  return out.filter(o => o.patterns.every(p => p.length));
}

// ---------- finding each mention ----------
export function tokenize(text) {
  const out = []; let m; WORD.lastIndex = 0;
  while ((m = WORD.exec(text))) out.push({ t: m[0], s: m.index, e: m.index + m[0].length });
  return out;
}
const hit = (tok, p) => { const w = lower(bare(tok.t)); return p.word.length <= 3 ? w === p.word : w.startsWith(p.root); };
export function findMentions(rows, option) {
  const mentions = [];
  rows.forEach(r => {
    const toks = r._toks || (r._toks = tokenize(r.text)); let count = 0;
    for (let i = 0; i < toks.length; i++) {
      for (const p of option.patterns) {
        if (i + p.length > toks.length) continue;
        let ok = true;
        for (let j = 0; j < p.length && ok; j++) {
          if (!hit(toks[i + j], p[j])) ok = false;
          else if (j && /[.!?;:]/.test(r.text.slice(toks[i + j - 1].e, toks[i + j].s))) ok = false;
        }
        if (!ok) continue;
        mentions.push({ id: mentions.length, row: r, ti: i, len: p.length, s: toks[i].s, e: toks[i + p.length - 1].e, form: bare(r.text.slice(toks[i].s, toks[i + p.length - 1].e)) });
        count++; i += p.length - 1; break;
      }
    }
    r._count = count;
  });
  return mentions;
}

// ---------- is the word a name, and whose ----------
const upper = t => /^\p{Lu}/u.test(t);
function sentenceStart(text, toks, i) {
  if (i === 0) return true;
  return /[.!?:]["'”’)\]*]*\s*["'“‘(\[*]*$/.test(text.slice(toks[i - 1].e, toks[i].s));
}
// "courts" also counts "court". A word keeps its final s when dropping it would count something else:
// when the shorter word is never said in these passages ("status" is not "statu", so "statute" stays out),
// or when the word as typed is a name in its own right ("Williams" is not "William").
function settle(options, rows) {
  const want = new Map();
  options.forEach(o => o.patterns.forEach(p => p.forEach(t => { if (t.root !== t.word) want.set(t.word, { root: t.root, short: 0, inside: [], all: [] }); })));
  if (!want.size) return;
  const shorts = new Map([...want.values()].map(v => [v.root, v]));
  rows.forEach(r => {
    const toks = r._toks || (r._toks = tokenize(r.text));
    toks.forEach((t, i) => {
      const w = lower(bare(t.t)), typed = want.get(w), short = shorts.get(w);
      if (short) short.short++;
      if (typed) { typed.all.push(upper(t.t)); if (!sentenceStart(r.text, toks, i)) typed.inside.push(upper(t.t)); }
    });
  });
  options.forEach(o => o.patterns.forEach(p => p.forEach(t => {
    const v = want.get(t.word); if (!v) return;
    const pool = v.inside.length >= 3 ? v.inside : v.all, name = pool.length > 0 && pool.filter(Boolean).length / pool.length >= 0.8;
    if (name || !v.short) t.root = t.word;
  })));
}
export function looksLikeName(mentions) {
  if (!mentions.length || mentions.some(m => m.len > 1)) return false;
  const inside = mentions.filter(m => !sentenceStart(m.row.text, m.row._toks, m.ti)), pool = inside.length >= 3 ? inside : mentions;
  return pool.filter(m => upper(m.row._toks[m.ti].t)).length / pool.length >= 0.8;
}
const spaceOnly = s => /^[ \u00a0]+$/.test(s);
const proper = t => upper(t) && !NOT_NAME.has(t.toLowerCase());
// Words that follow a name to make a thing, not a person ("Lee Award", "Lee School").
const THING = new Set(["war","wars","award","awards","address","index","center","centre","school","university","college","institute","department","police","area","project","law","park","circle","street","avenue","county","city","hall","prize","lecture","medal","fellowship","chair","professor","distinguished","foundation","society","association","commission","committee","report","study","studies","program","programme","court","prison","jail","tribune","times","press","review","journal","state","hospital","library","building","house","road","river","lake","airport","heights","school's"]);
// Gives each mention the fuller name it is part of ("Ann Lee", "Lee Park"), or says there is none.
export function nameOf(m, forms, T) {
  const { text, _toks: toks } = m.row, i = m.ti, own = bare(toks[i].t), possessive = /['’]s?$/i.test(toks[i].t);
  if (!forms.has(lower(own))) return { key: cap(own), kind: "longer" };
  const gap = (a, b) => text.slice(toks[a].e, toks[b].s);
  // A title runs on to its last title word: "Lee Distinguished Alumni Award", not "Lee Distinguished".
  const named = (key, second, at) => {
    if (!THING.has(second.toLowerCase())) return { key, kind: null };
    let end = at;
    for (let k = at + 1; k <= at + 3 && toks[k] && spaceOnly(gap(k - 1, k)) && upper(toks[k].t) && !/['’]s?$/i.test(toks[k - 1].t); k++) if (THING.has(bare(toks[k].t).toLowerCase())) end = k;
    for (let k = at + 1; k <= end; k++) key += " " + cap(bare(toks[k].t));
    return { key, kind: "thing" };
  };
  let j = i + 1;
  if (!possessive && toks[j] && spaceOnly(gap(i, j))) {
    // A middle initial ("Lee H. Park") is stepped over.
    if (toks[j + 1] && /^\p{Lu}$/u.test(toks[j].t) && /^\.? $/.test(gap(j, j + 1)) && proper(toks[j + 1].t) && toks[j + 1].t.length > 1) { const r = named(T + " " + cap(bare(toks[j + 1].t)), bare(toks[j + 1].t), j + 1); return { key: r.key, kind: r.kind || "first" }; }
    if (proper(toks[j].t) && toks[j].t.length > 1) { const r = named(T + " " + cap(bare(toks[j].t)), bare(toks[j].t), j); return { key: r.key, kind: r.kind || "first" }; }
  }
  j = i - 1;
  if (toks[j]) {
    if (toks[j - 1] && /^\p{Lu}$/u.test(toks[j].t) && /^\.? $/.test(gap(j, i)) && spaceOnly(gap(j - 1, j)) && proper(toks[j - 1].t) && toks[j - 1].t.length > 1 && !/['’]s?$/i.test(toks[j - 1].t)) return { key: cap(toks[j - 1].t) + " " + T, kind: "last" };
    if (spaceOnly(gap(j, i)) && proper(toks[j].t) && toks[j].t.length > 1 && !/['’]s?$/i.test(toks[j].t)) return { key: cap(toks[j].t) + " " + T, kind: "last" };
  }
  return { key: BARE, kind: "alone" };
}
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);

// ---------- small helpers for wording ----------
export function list(a, and = "and") { return a.length < 2 ? a.join("") : a.slice(0, -1).join(", ") + ` ${and} ` + a[a.length - 1]; }
const num = n => n.toLocaleString("en-US");
const pc = (a, b) => b ? Math.round(100 * a / b) : 0;
const plural = (n, one, many = one + "s") => `${num(n)} ${n === 1 ? one : many}`;
const s = (n, one, many = one + "s") => n === 1 ? one : many;
export function pluralName(t) { return /(s|x|z|ch|sh)$/i.test(t) ? t + "es" : t + "s"; }
// The opening words of the headline for a share: 0.45 gives "Nearly half of all".
export function shareWords(p) {
  if (p >= 1) return "All";
  if (p >= 0.9) return "Nearly all";
  if (p >= 0.85) return "Nearly nine in ten";
  if (p >= 0.78) return "Roughly four in five";
  if (p >= 0.71) return "About three quarters of all";
  if (p >= 0.62) return "About two thirds of all";
  if (p >= 0.52) return "More than half of all";
  if (p >= 0.48) return "About half of all";
  if (p >= 0.4) return "Nearly half of all";
  if (p >= 0.3) return "About a third of all";
  if (p >= 0.22) return "About a quarter of all";
  if (p >= 0.17) return "About a fifth of all";
  return null;
}
const mostCommon = a => { const c = new Map(); a.forEach(x => c.set(x, (c.get(x) || 0) + 1)); return [...c.entries()].sort((x, y) => y[1] - x[1])[0]?.[0]; };
const ROLE = { interviewee: "The person interviewed", interviewer: "The interviewer", panelist: "A panelist", other: "Someone else" };

export const DIMENSIONS = [
  { id: "name", label: "The name it is part of", by: "by the name it is part of", nameOnly: true },
  { id: "interview", label: "Interview", by: "by interview", unit: "interview", other: "Other interviews" },
  { id: "speaker", label: "Who said it", by: "by speaker", unit: "speaker", other: "Other speakers" },
  { id: "decade", label: "Decade of the interview", by: "by decade of interview", unit: "decade", other: "Other decades" },
  { id: "role", label: "Interviewer or person interviewed", by: "by who was speaking", unit: "kind of speaker", other: "Others" },
  { id: "form", label: "Form of the word", by: "by form of the word", unit: "form", other: "Other forms" },
];

// ---------- the brief ----------
// settings: { count, dim, assume, overrides: {mentionId: label}, renames: {key: label}, hidden: [label], author, extra }
export function analyze(data, settings = {}) {
  const options = countOptions(data.query);
  if (!options.length) return { error: "This search has no words that can be counted." };
  settle(options, data.rows);
  let option = options.find(o => o.id === settings.count);
  if (!option) {            // the phrase if it is ever said, otherwise any of the words
    option = options[0];
    if (option.id.startsWith("p:") && !data.query.includes('"') && !findMentions(data.rows, option).length) option = options[options.length - 1];
  }
  const mentions = findMentions(data.rows, option);
  // "Any of the words" counts different words together, so it is never treated as one name.
  const isName = !option.any && looksLikeName(mentions);
  const base = option.patterns[0][0].root, typed = option.patterns[0][0].word;
  const forms = new Set([typed, base, base + "s", base + "es"]), lowerOf = m => lower(bare(m.row._toks[m.ti].t));
  const T = isName ? cap(mostCommon(mentions.filter(m => lowerOf(m) === typed).map(m => bare(m.row._toks[m.ti].t))) || mostCommon(mentions.filter(m => lowerOf(m) === base).map(m => bare(m.row._toks[m.ti].t))) || typed) : option.term;
  const Tq = isName ? T : (option.any ? list(option.any.map(w => `“${w}”`), "or") : `“${T}”`);

  // which group each mention belongs to
  const assumed = []; let person = false;
  if (isName) {
    mentions.forEach(m => { const r = nameOf(m, forms, T); m.auto = r.key; m.kind = r.kind; m.assumed = false; });
    // A person's name often comes with another name beside it; a place ("Paris") mostly stands alone or sits in titles.
    const k = { first: 0, last: 0, thing: 0 }; mentions.forEach(m => { if (m.kind in k) k[m.kind]++; });
    // When in doubt the word is not called a person: "mentions of Berkeley" is true of a person too, and "Berkeleys" is false of a place.
    const named = k.first + k.last, alone = mentions.filter(m => m.kind === "alone").length;
    person = named > 0 && named >= k.thing / 2 && named >= (named + alone + k.thing) / 4;
    if (settings.assume && person) {
      const full = new Map();   // interview -> the fully named people in it
      mentions.forEach(m => { if (m.kind === "first" || m.kind === "last") { const k = m.row.interview; if (!full.has(k)) full.set(k, new Set()); full.get(k).add(m.auto); } });
      mentions.forEach(m => {
        if (m.auto !== BARE) return;
        const title = m.row.interview, inTitle = tokenize(title).some(t => forms.has(lower(bare(t.t)))), f = full.get(title);
        const guess = inTitle ? title : f && f.size === 1 ? [...f][0] : null;
        if (guess) { m.auto = guess; m.assumed = true; assumed.push(m); }
      });
    }
  }
  const an = /^[aeiou]/i.test(T) ? "an" : "a";
  const Tp = person ? pluralName(T) : `mentions of ${Tq}`;
  const bareLabel = person ? `${T}, no second name` : `${T} on its own`;
  // For a place the split by name goes last, and the count by interview comes first.
  const dims = DIMENSIONS.filter(d => !d.nameOnly).concat(isName ? DIMENSIONS.filter(d => d.nameOnly) : []);
  if (person) dims.unshift(dims.pop());
  const dim = dims.find(d => d.id === settings.dim) || dims[0];
  const keyOf = m => {
    if (dim.id === "name") return m.auto;
    if (dim.id === "interview") return m.row.interview || "Unknown interview";
    if (dim.id === "speaker") return m.row.speaker || "Unknown speaker";
    if (dim.id === "decade") return /^\d{4}$/.test(m.row.year || "") ? m.row.year.slice(0, 3) + "0s" : "Year not given";
    if (dim.id === "role") return ROLE[m.row.role] || cap(m.row.role || "Not given");
    return isName ? cap(m.form) : m.form.toLowerCase();
  };
  const own = o => new Map(Object.entries(o || {}).filter(([, v]) => typeof v === "string" && v.trim()).map(([k, v]) => [k, v.trim()]));
  const renames = own(settings.renames), overrides = own(settings.overrides), hidden = new Set(settings.hidden || []);
  const label = k => k === BARE ? bareLabel : k;
  mentions.forEach(m => {
    const k = keyOf(m); m.key = k;
    m.group = dim.id === "name" && overrides.has(String(m.id)) ? overrides.get(String(m.id)) : renames.has(k) ? renames.get(k) : label(k);
    m.over = dim.id === "name" && overrides.has(String(m.id));
  });
  // What the author did to the rows: a row with a new name, or rows joined under one name. The note lists these.
  const changed = [];
  const groupMap = new Map();
  mentions.forEach(m => { let g = groupMap.get(m.group); if (!g) groupMap.set(m.group, g = { label: m.group, count: 0, keys: new Set(), first: m.id, hidden: hidden.has(m.group), bare: false }); g.count++; if (!m.over) g.keys.add(m.key); });
  groupMap.forEach(g => {
    g.bare = g.keys.size === 1 && g.keys.has(BARE) && g.label === bareLabel; g.keys = [...g.keys];
    const from = g.keys.map(label).filter(l => l !== g.label);
    g.made = from.length > 0;      // the row is no longer one name, interview or speaker as the transcripts give it
    if (!g.made || hidden.has(g.label)) return;
    changed.push(g.keys.length === 1 ? `“${from[0]}” is shown as “${g.label}”` : from.length < g.keys.length ? `${list(from.map(l => `“${l}”`))} ${from.length === 1 ? "is" : "are"} counted with “${g.label}”` : `${list(from.map(l => `“${l}”`))} are counted together as “${g.label}”`);
  });
  const order = dim.id === "decade" ? (a, b) => a.label.localeCompare(b.label) : (a, b) => b.count - a.count || a.first - b.first;
  const groups = [...groupMap.values()].sort((a, b) => b.count - a.count || a.first - b.first);
  const shown = groups.filter(g => !g.hidden);
  const counted = mentions.filter(m => !hidden.has(m.group));
  const n = counted.length;

  // the bars: up to seven, with the smallest groups gathered into one
  const MAX = 7; let bars, others = [], otherShown = false;
  if (shown.length <= MAX) bars = shown.slice().sort(order).map(g => ({ label: g.label, count: g.count }));
  else {
    const keep = shown.slice(0, MAX - 1); others = shown.slice(MAX - 1);
    bars = keep.slice().sort(order).map(g => ({ label: g.label, count: g.count }));
    // When the small groups together outweigh the largest one, their bar would dwarf the chart, so they go in the note instead.
    const rest = others.reduce((a, g) => a + g.count, 0); otherShown = rest <= keep[0].count;
    if (otherShown) bars.push({ label: (dim.id === "name" ? (person ? `Other ${Tp}` : "Other names") : dim.other) + "*", count: rest, other: true });
  }
  bars.forEach(b => { b.pct = pc(b.count, n); b.pctText = b.count && !b.pct ? "<1%" : b.pct + "%"; });
  const top = shown[0];

  // facts used in the findings and the note
  const withWord = data.rows.filter(r => r._count > 0), without = data.rows.filter(r => !r._count);
  const patWords = option.patterns.map(p => p.map(x => x.root));
  const inSpeaker = r => { const tk = tokenize(r.speaker).map(t => lower(bare(t.t))); return patWords.some(p => p.every(w => tk.some(t => t.startsWith(w)))); };
  const speakerOnly = without.filter(inSpeaker).length, related = without.length - speakerOnly;
  const cRows = new Set(counted.map(m => m.row)), speakers = new Set([...cRows].map(r => r.speaker)), interviews = new Set([...cRows].map(r => r.interview));
  const years = [...cRows].map(r => +r.year).filter(y => y > 1800); let y0 = Infinity, y1 = -Infinity; years.forEach(y => { if (y < y0) y0 = y; if (y > y1) y1 = y; });
  const roleCount = {}; counted.forEach(m => { roleCount[m.row.role] = (roleCount[m.row.role] || 0) + 1; });
  const perRow = new Map(); counted.forEach(m => perRow.set(m.row, (perRow.get(m.row) || 0) + 1));
  const record = [...perRow.entries()].sort((a, b) => b[1] - a[1] || a[0].i - b[0].i)[0];
  const selfSaid = isName ? counted.filter(m => tokenize(m.row.speaker).some(t => forms.has(lower(bare(t.t))))).length : 0;
  const kinds = { first: 0, last: 0, alone: 0, longer: 0, thing: 0 }; if (isName) counted.forEach(m => kinds[m.kind]++);
  const seen = new Map(); counted.forEach(m => { const f = lower(m.form); if (!seen.has(f)) seen.set(f, { n: 0, as: m.form }); seen.get(f).n++; });
  const plain = new Set(option.patterns.flatMap(p => { const w = p.map(x => x.word).join(" "), r = p.map(x => x.root).join(" "); return [w, r, w + "s", r + "s", r + "es", r + "ies"]; }));
  const longer = [...seen.entries()].filter(([f]) => !plain.has(f)).sort((a, b) => b[1].n - a[1].n);

  // ----- headline -----
  const W = data.words, where = W.where;
  const share = top ? top.count / n : 0, lead = shareWords(share);
  const of = lead && / of all$/.test(lead) ? " " : lead ? " " : "";
  const noun = person && dim.id === "name" ? Tp : isName ? `mentions of ${T}` : Tp;
  const most = top ? Math.ceil(100 * top.count / n - 1e-9) : 0;      // rounded up, so that "no more than" is true
  let headline;
  if (!n) headline = mentions.length ? `All ${num(mentions.length)} ${s(mentions.length, "mention was", "mentions were")} left out of this count` : `No ${noun} were found ${where}`;
  else if (dim.id === "name") {
    if (!person) {
      const what = top.bare ? `give ${T} on its own` : `are to “${top.label}”`;
      if (shown.length === 1) headline = `All ${noun} ${where} ${what}`;
      else if (!lead) headline = `No single name accounts for more than ${most}% of ${noun} ${where}`;
      else headline = `${lead}${of}${noun} ${where} ${what}`;
    }
    else if (shown.length === 1) headline = `Every ${T} ${where} is the same ${T}`;
    else if (!lead) headline = `No single ${T} accounts for more than ${most}% of ${Tp} ${where}`;
    else if (top.bare) headline = `${lead}${of}${Tp} ${where} are given no second name`;
    else headline = `${lead}${of}${Tp} ${where} are the same ${T}`;
  } else {
    // A row the author renamed or joined is no longer "one interview" or "one person", so the headline only names it.
    const tail = top?.made ? `fall under “${top.label}”` : { interview: "come from one interview", speaker: "are spoken by one person", decade: `were recorded in the ${top?.label}`, role: `are spoken by ${(top?.label || "").replace(/^(The|A|Someone)/, x => x.toLowerCase())}`, form: `take the form “${top?.label}”` }[dim.id];
    if (shown.length === 1) headline = `All ${noun} ${where} ${tail}`;
    else if (!lead) headline = `No single ${dim.unit} accounts for more than ${most}% of ${noun} ${where}`;
    else headline = `${lead}${of}${noun} ${where} ${tail}`;
  }
  const kinds_ = { name: "names", interview: "interviews", speaker: "speakers", decade: "decades", role: "kinds of speaker", form: "forms" }[dim.id];
  const cut = others.length && !otherShown ? `; the ${bars.length === 6 ? "six" : bars.length} largest of ${num(shown.length)} ${kinds_} shown` : "";
  const sub = `Mentions of ${isName ? `“${T}”` : Tq} in ${W.interviews}, ${dim.id === "name" ? (person ? `by the ${T} referred to` : dim.by) : dim.by} (n = ${num(n)}${cut})`;

  // ----- three findings -----
  const findings = [];
  findings.push({ n: num(cRows.size), t: `${s(cRows.size, "passage")} ${person ? `mentioned ${an} ${T}` : isName ? `mentioned ${T}` : `contained ${Tq}`}, from ${plural(speakers.size, "speaker")} across ${plural(interviews.size, "interview")}.` });
  if (isName && n) {
    const parts = [[kinds.first, person ? `were first names` : `came before another name`], [kinds.last, person ? `were last names` : `came after another name`], [kinds.alone, `stood alone`], [kinds.longer, `were part of a longer word`], [kinds.thing, `were part of a title or place name`]].filter(p => p[0]).sort((a, b) => b[0] - a[0]).slice(0, 3);
    findings.push({ n: pc(parts[0][0], n) + "%", t: `of ${Tp} ${parts[0][1]}${parts.length > 1 ? `; ${list(parts.slice(1).map(p => `${pc(p[0], n)}% ${p[1]}`))}` : ""}.` });
  } else if (n) {
    const r = Object.entries(roleCount).sort((a, b) => b[1] - a[1]), nm = k => (ROLE[k] || k).replace(/^(The|A|Someone)/, x => x.toLowerCase());
    findings.push({ n: pc(r[0][1], n) + "%", t: `of mentions were made by ${nm(r[0][0])}${r[1] ? `; ${pc(r[1][1], n)}% by ${nm(r[1][0])}` : ""}.` });
  }
  if (selfSaid) findings.push({ n: num(selfSaid), t: `${s(selfSaid, "time")} the word was said by a speaker named ${T}.` });
  else if (record && record[1] > 1) findings.push({ n: num(record[1]), t: `${person ? pluralName(T) : "mentions"} in a single passage is the most recorded (${record[0].speaker}${record[0].year ? ", " + record[0].year : ""}).` });
  else if (years.length) findings.push({ n: String(y0), t: `is the year of the earliest interview ${person ? `to mention ${an} ${T}` : isName ? `to mention ${T}` : `to contain ${Tq}`}${y1 > y0 ? `; the most recent is ${y1}` : ""}.` });

  const limitations = `The effect of ${isName ? T : Tq} on ${W.field} cannot be estimated from these data. Further research is needed.`;

  // ----- note -----
  const note = [];
  const spell = w => w.split("").join("-");
  const inc = longer.length ? `, including ${list([...longer.slice(0, 3).map(([, v]) => `“${v.as}” (n = ${num(v.n)})`), ...(longer.length > 3 ? [plural(longer.length - 3, "other form")] : [])])}` : "";
  const one = option.patterns.length === 1 && option.patterns[0].length === 1;
  // The note describes the patterns as they were counted. A word of three letters or fewer is matched whole.
  const q = w => `“${w}”`;
  if (one) note.push(option.patterns[0][0].word.length <= 3 ? `Counts the word ${q(option.patterns[0][0].word)} in passage text, and no longer word that begins with it.` : `Counts every word beginning with ${spell(base)} in passage text${inc}.`);
  else if (option.any) {
    const each = option.patterns.map(p => p[0]), whole = each.filter(t => t.word.length <= 3).map(t => q(t.word)), start = each.filter(t => t.word.length > 3).map(t => q(t.root));
    const parts = [start.length ? `every word beginning with ${list(start, "or")}` : "", whole.length ? `the ${s(whole.length, "word")} ${list(whole, "and")} whole` : ""].filter(Boolean);
    note.push(`Counts ${parts.join(", and ")} in passage text${inc}.`);
  }
  else note.push(`Counts every appearance of the phrase “${option.term}” in passage text, with its word endings free to vary${inc}.`);
  if (others.length) {
    const names = others.map(g => g.label), kind = dim.id === "name" ? "name" : dim.unit, rest = others.reduce((a, g) => a + g.count, 0);
    const each = `each with ${num(others[0].count)} ${others[0].count === 1 ? "mention" : "or fewer mentions"}`;
    if (!otherShown) note.push(`Not shown: ${plural(names.length, "other " + kind)}, ${each}, holding ${num(rest)} mentions (${pc(rest, n)}%) between them.`);
    else note.push(names.length <= 6 && names.join(", ").length < 130 ? `*${list(names)}.` : `*${plural(names.length, "other " + kind)}, ${each}.`);
  }
  const what = one || option.any ? "the word" : "the phrase";
  if (speakerOnly) note.push(`Excludes ${plural(speakerOnly, "search result")} in which ${what} is only in the speaker’s name.`);
  if (related) note.push(`Excludes ${plural(related, "search result")} in which ${what} itself does not appear.`);
  const out = groups.filter(g => g.hidden);
  if (out.length) note.push(`Leaves out ${plural(mentions.length - n, "mention")} at the author’s choice (${list(out.map(g => g.label))}).`);
  const guessed = assumed.filter(m => !hidden.has(m.group) && !m.over).length;      // a guess the author then settled by reading is no longer a guess
  if (guessed && dim.id === "name") note.push(`A “${T}” with no second name was taken to be the ${T} the interview is with, or the only ${T} named in full in it (n = ${num(guessed)}).`);
  if (changed.length) note.push(changed.length <= 3 ? `At the author’s choice, ${list(changed)}.` : `${num(changed.length)} rows were renamed or joined by the author.`);
  const moved = dim.id === "name" ? counted.filter(m => overrides.has(String(m.id)) && overrides.get(String(m.id)) !== label(m.key)).length : 0;
  if (moved) note.push(`${plural(moved, "mention")} ${moved === 1 ? "was" : "were"} assigned by the author after reading the passage.`);
  const sum = bars.reduce((a, b) => a + b.pct, 0);
  if (n && sum !== 100 && (otherShown || !others.length)) note.push("Percentages do not sum to 100 because of rounding.");
  const author = (settings.author || "").trim();
  if (person && author && tokenize(author).some(t => forms.has(lower(bare(t.t))))) note.push(`Disclosure: the author is one of the ${pluralName(T)}.`);

  const d = data.date, url = `https://${W.domain}/?q=` + encodeURIComponent(data.query).replace(/%20/g, "+");
  const source = `${W.site} search for “${data.query.replace(/"/g, "")}”, ${d.getDate()} ${MON[d.getMonth()]} ${d.getFullYear()} (${W.domain}). ${W.credit} Transcripts: ${W.license}.`;
  const kicker = `${MONTHS[d.getMonth()]} ${d.getFullYear()}`.toUpperCase();

  return {
    options, option, dims, dim, isName, person, T, Tq, Tp, base, n, mentions, counted, groups, bars, others, otherShown,
    stats: { results: data.rows.length, withWord: withWord.length, speakerOnly, related, passages: cRows.size, speakers: speakers.size, interviews: interviews.size, y0, y1, kinds, selfSaid, assumed: assumed.length, bareCount: mentions.filter(m => m.auto === BARE).length },
    auto: { headline, sub, findings, limitations, note: note.join(" "), source, kicker }, url, year: d.getFullYear(), site: W.site,
  };
}

// The words of the brief after the visitor's own edits, plus the citation and the description for screen readers.
export function wording(model, edits = {}, author = "", extra = "") {
  const a = model.auto, pick = (k, v) => edits[k] != null && (k !== "headline" || edits[k].trim()) ? edits[k] : v;
  const w = {
    kickerLeft: "RESEARCH BRIEF", kicker: a.kicker,
    headline: pick("headline", a.headline), sub: pick("sub", a.sub),
    findings: [0, 1, 2].map(i => ({ n: pick("f" + i + "n", a.findings[i]?.n || ""), t: pick("f" + i + "t", a.findings[i]?.t || "") })).filter(f => f.n || f.t),
    limitations: pick("limitations", a.limitations), note: [pick("note", a.note), extra.trim()].filter(Boolean).join(" "), source: a.source,
  };
  author = author.trim();
  w.cite = author ? { before: `${author}${/\.$/.test(author) ? "" : "."} (${model.year}). `, title: w.headline, after: ` [Research brief]. ${model.site}. ${model.url}` } : null;
  const bars = model.bars.map(b => `${b.label.replace(/\*$/, "")} ${b.count.toLocaleString("en-US")}`).join(", ");
  w.alt = `Research brief titled “${w.headline}.” Bar chart of ${model.n.toLocaleString("en-US")} ${model.n === 1 ? "mention" : "mentions"}: ${bars}${model.others.length && !model.otherShown ? `, and ${model.others.length.toLocaleString("en-US")} smaller rows not shown` : ""}.${w.limitations ? ` Limitations: ${w.limitations.replace(/\s*Further research is needed\.?$/, "")}` : ""}`.trim();
  return w;
}
