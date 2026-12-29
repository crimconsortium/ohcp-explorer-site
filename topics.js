// The Interviews page: show only the interviews on one subject, or those that share one keyword. Subjects and keywords come from the dataset.
const $ = s => document.querySelector(s), box = $("#pick"), pick = $("#subject"), said = $("#picked");
const all = await (await fetch(new URL("topics.json", import.meta.url), { cache: "no-cache" })).json();
function show() {
  const a = new URLSearchParams(location.search), subject = a.get("subject") || "", keyword = a.get("keyword") || "";
  pick.value = subject; const found = new Set();      // a joint interview has a line for each person but is one interview
  document.querySelectorAll("li[data-slug]").forEach(li => {
    const t = all[li.dataset.slug] || { subjects: [], keywords: [] };
    li.hidden = !((!subject || t.subjects.includes(subject)) && (!keyword || t.keywords.includes(keyword))); if (!li.hidden) found.add(li.dataset.slug);
  });
  const n = found.size; said.replaceChildren();
  if (!subject && !keyword) return;
  const many = n === 1 ? "1 interview" : `${n} interviews`, back = document.createElement("a");
  back.href = "./"; back.textContent = "Show every interview";
  said.append(keyword ? `${many} with the keyword \u201c${keyword}\u201d. ` : `${many} on this subject. `, back);
}
pick.addEventListener("change", () => { history.pushState(null, "", pick.value ? "?subject=" + encodeURIComponent(pick.value) : location.pathname); show(); });
addEventListener("popstate", show);
box.hidden = false; show();
