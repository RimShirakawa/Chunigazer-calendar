// easter egg: one load in ten the name reads Chun1gazer, the 1 in theme yellow; the next load rolls again
if (Math.random() < 0.1) {
  document.querySelectorAll("#logo, .intro-name").forEach((el) => { el.innerHTML = 'Chun<span class="egg1">1</span>gazer'; });
}
/* Chunigazer frontend — vanilla JS, no build step. */
const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const TYPE_ZH = { live: "Live/签售", limited: "限定/快闪", release: "发售" };
const TYPE_COLOR = { live: "#e2423a", limited: "#f2b705", release: "#2c6bd6" };
const TYPE_TEXT = { live: "#fff", limited: "#111216", release: "#fff" };
const SRC_ZH = { x: "X", site: "官网", page: "监视页面", natalie: "ナタリー", animate: "アニメイトタイムズ" };
let calendar = null;
/* chips are coloured by content category (Live red, BD blue, 设定集 pink…; Settings → 日历颜色) */
let CAT_COLORS = {}, CAT_NAMES = {};
const TYPE_CAT = { live: "live", limited: "offline", release: "other" };
function inkFor(hex) {  // dark text on light colours (yellow), white on the rest
  const n = parseInt(hex.slice(1), 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255;
  return 0.299 * r + 0.587 * g + 0.114 * b > 165 ? "#111216" : "#fff";
}
// a Live in Nagoya: the red chip also glows slowly red↔gold
function isNagoyaLive(e) {
  const live = e.cat === "live" || (!e.cat && e.type === "live");
  return live && e.status !== "skipped" && /名古屋|Nagoya/i.test(`${e.city || ""} ${e.venue || ""}`);
}
function catColor(e) {
  const c = CAT_COLORS[e.cat] || CAT_COLORS[TYPE_CAT[e.type]] || "#7d7f8c";
  return [c, inkFor(c)];
}
async function loadCatColors() {
  const r = await api("/api/cat-colors");
  CAT_COLORS = r.colors || {}; CAT_NAMES = r.cats || {};
  renderLegend();
}
function subjShort(id, fallback) {
  const s = subjects.find((x) => x.id === id);
  if (s && s.short) return s.short;
  const n = (s ? s.name : fallback || "").replace(/[!！?？・☆★♪「」『』\s]/g, "");
  return n.slice(0, 4);
}
let subjects = [];
let itemsOffset = 0;

/* read-only public mirror (GitHub Pages): answer GETs from data.json, nothing else */
const STATIC = document.documentElement.dataset.static === "1";
let staticData = null;
async function staticApi(path) {
  staticData = staticData || await (await fetch("data.json", { cache: "no-cache" })).json();
  const u = new URL(path, location.href), q = u.searchParams, p = u.pathname.replace(/^.*\/api\//, "/api/");
  const m = p.match(/^\/api\/events\/(\d+)$/);
  if (m) return staticData.events.find((e) => e.id === +m[1]) || (staticData.local || []).find((e) => e.id === +m[1]);
  if (p === "/api/local") return staticData.local || [];
  if (p === "/api/events") {
    const sid = +(q.get("subject_id") || 0), type = q.get("type") || "";
    const cat = q.get("cat") || "";
    return staticData.events.filter((e) => (!sid || e.subject_id === sid) && (!type || e.type === type)
      && (!cat || (e.cat || TYPE_CAT[e.type]) === cat)
      && (!q.get("undated") || !e.start_date));
  }
  if (p === "/api/subjects") return staticData.subjects;
  if (p === "/api/cat-colors") return staticData.cat_colors || { cats: {}, colors: {} };
  if (p === "/api/status") return { alerts: [] };
  throw new Error("公开版只能查看");
}

async function api(path, opts = {}) {
  if (STATIC) return staticApi(path);
  const res = await fetch(path, {
    method: opts.method || "GET",
    headers: opts.body ? { "Content-Type": "application/json" } : {},
    body: opts.body ? JSON.stringify(opts.body) : undefined,
    credentials: "same-origin",
  });
  if (res.status === 401 && path !== "/api/login") { showLogin(); throw new Error("未登录"); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.detail || `请求失败 ${res.status}`);
  return data;
}

function toast(msg, ms = 2500) {
  const t = $("#toast"); t.textContent = msg; t.classList.remove("hidden");
  clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.add("hidden"), ms);
}

/* ---------------- login ---------------- */
function showLogin() { $("#app").classList.add("hidden"); $("#login").classList.remove("hidden"); }
$("#login-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  try { await api("/api/login", { method: "POST", body: { password: $("#login-pw").value } }); boot(); }
  catch (err) { $("#login-err").textContent = err.message; }
});
$("#logout").addEventListener("click", async () => { await api("/api/logout", { method: "POST" }); showLogin(); });

/* ---------------- routing ---------------- */
function route() {
  const hash = location.hash.slice(1) || "calendar";
  const [view, arg] = hash.split("/");
  if (view === "event") { show("calendar"); openEvent(+arg); return; }
  document.body.classList.toggle("managing", view === "subjects" && arg === "manage");
  const ml = $("#manage-link");
  if (ml) { const m = arg === "manage"; ml.textContent = m ? "‹ 完成" : "管理情报源 ›"; ml.href = m ? "#subjects" : "#subjects/manage"; }
  show(view);
}
function show(view) {
  document.querySelectorAll(".view").forEach((v) => v.classList.toggle("hidden", v.id !== `view-${view}`));
  const navView = view === "items" || view === "grade" ? "settings" : view;
  document.body.classList.toggle("on-cal", view === "calendar");
  document.querySelectorAll("nav a").forEach((a) => a.classList.toggle("active", a.dataset.view === navView));
  if (view === "calendar") initCalendar();
  if (view === "local") loadLocal();
  if (view === "items") { itemsOffset = 0; loadItems(); }
  if (view === "subjects") loadSubjects();
  if (view === "settings") loadSettings();
  if (view === "grade") loadGrading();
}
window.addEventListener("hashchange", route);

/* ---------------- calendar ---------------- */
async function loadUndated() {
  const q = new URLSearchParams({ undated: 1, subject_id: $("#cal-subject").value || 0, cat: $("#cal-type").value });
  const evs = (await api(`/api/events?${q}`)).filter(matchesSearch);
  $("#undated-card").classList.toggle("hidden", !evs.length);
  $("#undated-list").innerHTML = evs.map((e) => `<div class="item" style="cursor:pointer" data-eid="${e.id}">
    <span class="tag ${e.type}">${TYPE_ZH[e.type]}</span><span class="small muted">${esc(e.subject)}${e.period_label ? " · 预计 " + esc(e.period_label) : ""}</span>
    <div>${esc(e.summary_zh || e.title_ja)}</div>
    ${(() => { const d = e.deadlines.find((x) => x.counts !== false); return d ? `<div class="small">⏰ ${esc(d.label)} ${esc(d.due_at.slice(0, 16).replace("T", " "))}</div>` : ""; })()}</div>`).join("");
  $("#undated-list").querySelectorAll("[data-eid]").forEach((el) => el.onclick = () => { location.hash = `event/${el.dataset.eid}`; });
}

async function loadLocal() {
  let evs = [];
  try { evs = (await api("/api/local")).filter(matchesSearch); } catch (_) { return; }
  $("#local-empty").style.display = evs.length ? "none" : "";
  $("#local-list").innerHTML = evs.map((e) => {
    const when = e.start_date ? (e.end_date && e.end_date !== e.start_date ? `${e.start_date.slice(5)}～${e.end_date.slice(5)}` : e.start_date.slice(5))
      : (e.period_label ? "预计 " + e.period_label : "日期待定");
    return `<div class="item local-item" data-lid="${e.id}">
    <span class="small"><b>${esc(when)}</b></span><span class="small muted">${e.venue ? " · " + esc(e.venue) : ""}</span>
    <div class="local-text" style="cursor:pointer">${esc(e.summary_zh || e.title_ja)}</div>
    <div class="row edit-only" style="gap:6px;margin-top:6px"><button class="small" data-want="${e.id}">想去</button>
    <button class="small secondary" data-nope="${e.id}">不感兴趣</button></div></div>`;
  }).join("");
  $("#local-list").querySelectorAll("[data-lid] .local-text").forEach((el) => el.onclick = () => { location.hash = `event/${el.closest("[data-lid]").dataset.lid}`; });
  $("#local-list").querySelectorAll("[data-want]").forEach((b) => b.onclick = async () => {
    b.disabled = true;
    await api(`/api/events/${b.dataset.want}/promote`, { method: "POST" });
    toast("已放进日历（重要）"); loadLocal(); calendar && calendar.refetchEvents();
  });
  $("#local-list").querySelectorAll("[data-nope]").forEach((b) => b.onclick = async () => {
    b.disabled = true;
    await api(`/api/events/${b.dataset.nope}/wrong`, { method: "POST", body: { reason: "not_interested" } });
    const el = b.closest("[data-lid]"); el.style.transition = "opacity .4s"; el.style.opacity = 0;
    setTimeout(loadLocal, 400);
  });
}

function initCalendar() {
  loadUndated();
  if (calendar) { calendar.refetchEvents(); applyCalSize(); equalizeRows(); return; }
  calendar = new FullCalendar.Calendar($("#calendar"), {
    locale: "zh-cn",
    initialView: "dayGridMonth",
    headerToolbar: { left: "today", center: "prev title next", right: "dayGridMonth,listMonth" },
    height: "auto",  // equalizeRows gives every week the same height, at least a share of the first screen
    dayMaxEvents: 5,  // desktop 5 chips a day; phones fit what the row holds (applyCalSize); the rest fold into "+N"
    moreLinkContent: (arg) => `+${arg.num}`,
    eventOrder: (a, b) => (b.extendedProps.grade || 0) - (a.extendedProps.grade || 0) || (a.title < b.title ? -1 : 1),
    fixedWeekCount: false,
    displayEventTime: false,
    eventsSet: () => { eventsLoaded = true; decorateDays(); renderMonthList(); equalizeRows(); },
    datesSet: () => { decorateDays(); renderMonthList(); if (isPhone()) applyCalSize(); equalizeRows(); },
    eventContent: (arg) => {
      const p = arg.event.extendedProps;
      return true;  // only chips reach the grid; minor items are dots drawn next to the date number
    },
    eventClassNames: (arg) => {
      const p = arg.event.extendedProps;
      const c = p.grade === 4 && p.kind !== "due" ? ["g4"] : [];
      if (p.nlive && p.kind !== "due") c.push("nlive");
      return c;
    },
    defaultTimedEventDuration: "00:01",  // a 23:59 deadline must not spill into the next day
    events: async (info, ok, fail) => {
      try {
        // no date range: announcement markers can fall in another month than the event itself
        const q = new URLSearchParams({ subject_id: $("#cal-subject").value || 0, cat: $("#cal-type").value });
        const [all] = await Promise.all([api(`/api/events?${q}`), Object.keys(CAT_COLORS).length ? null : loadCatColors()]);
        const evs = all.filter(matchesSearch);
        renderSearch(evs);
        const out = [], seenDue = new Set();
        clashMap = findClashes(evs);
        const cut = (t, n) => (t.length > n ? t.slice(0, n) + "…" : t);
        for (const e of evs) {
          const name = cut(e.short_zh || e.event_key || e.title_ja || e.summary_zh, 16);
          // phones: colour says which item; wider screens also get its short name (ぼざろ·东京公演)
          const subj = window.innerWidth < 640 ? "" : subjShort(e.subject_id, e.subject) + "·";
          const [ipColor, ipText] = catColor(e);
          const color = e.status === "skipped" ? "#aab" : ipColor;
          const done = e.status === "applied" ? "✅ " : "";
          const span = e.start_date && e.end_date && e.end_date !== e.start_date;
          const days = span ? Math.round((new Date(e.end_date) - new Date(e.start_date)) / 864e5) + 1 : 1;
          // grade 4/3: a chip with the name; 2: a small dot next to the date number (full in the list); 1 never reaches here
          const major = e.grade >= 3 || e.status === "applied";
          const base = { eid: e.id, type: e.type, subject: e.subject, sid: e.subject_id, name: cut(e.short_zh || e.event_key || e.title_ja, 20), color, major, grade: e.grade, unsure: !!e.grade_unsure, travel: e.travel || "", clash: clashMap[e.id] || null, nlive: isNagoyaLive(e) };
          const range = span ? `${e.start_date.slice(5)}～${e.end_date.slice(5)}` : "";
          if (span && days <= 3) {
            // a short run (2–3 days, e.g. a two-day live) keeps its bar
            out.push({ id: `e${e.id}`, title: `${done}${subj}${name}`, start: e.start_date, end: addDay(e.end_date), allDay: true, color, textColor: e.status === "skipped" ? "#fff" : ipText, display: major ? "auto" : "none", extendedProps: { ...base, kind: "event", range, full: `${done}${range} ${e.subject} · ${e.summary_zh || name}` } });
          } else if (e.start_date) {
            // one day, or a long run (pop-up, café, collab): only on its first day, marked ▶
            out.push({ id: `e${e.id}`, title: `${done}${span ? "▶ " : ""}${subj}${name}`, start: e.start_date, allDay: true, color, textColor: e.status === "skipped" ? "#fff" : ipText, display: major ? "auto" : "none", extendedProps: { ...base, kind: span ? "run" : "event", range, full: `${done}${range ? range + " " : ""}${e.subject} · ${e.summary_zh || name}` } });
          } else if (e.period_start) {
            out.push({ id: `p${e.id}`, title: `🗓 ${e.period_label || "待定"} ${subj}${name}`, start: e.period_start, allDay: true, color: "#8b8d99", display: "none", extendedProps: { ...base, major: false, kind: "period", range: `预计 ${e.period_label}`, full: `🗓 预计 ${e.period_label} · ${e.subject} · ${e.summary_zh || name}` } });
          }
          const markStart = e.start_date || e.period_start;
          if (((span && days > 3) || (!e.start_date && e.period_start)) && e.announced_on && e.announced_on < markStart)
            out.push({ id: `a${e.id}`, title: `📣 公布 ${subj}${name}`, start: e.announced_on, allDay: true, color: "#c3c4cc", display: "none", extendedProps: { ...base, major: false, kind: "announce", full: `📣 公布 · ${e.subject} · ${e.summary_zh || name}` } });
          for (const d of e.deadlines) {
            if (d.counts === false) continue;  // a payment-method cut-off, or an apply step after 已报名
            const k = `${e.subject_id}|${d.due_at.slice(0, 16)}`;  // one lottery shared by every tour stop: show it once
            if (seenDue.has(k)) continue;
            seenDue.add(k);
            out.push({ id: `d${d.id}`, title: `⏰ ${subj}${cut(d.label, 12)}`, start: d.due_at.slice(0, 16), allDay: false, display: window.innerWidth < 640 ? "none" : "block", color: ipColor, textColor: ipText, extendedProps: { ...base, major: true, kind: "due", due: d.label, time: d.due_at.slice(11, 16), full: `⏰ ${d.label} · ${e.subject} · ${name}` } });
          }
        }
        ok(out);
      } catch (err) { fail(err); }
    },
    eventClick: (info) => { location.hash = `event/${info.event.extendedProps.eid}`; },
  });
  calendar.render();
  applyCalSize();
  renderLegend();
}
function renderLegend() {
  const sel = $("#cal-type");
  if (sel && sel.options.length <= 1 && Object.keys(CAT_NAMES).length)
    sel.insertAdjacentHTML("beforeend", Object.entries(CAT_NAMES).map(([k, l]) => `<option value="${k}">${esc(l.replace(/（.*$/, ""))}</option>`).join(""));
  const el = $("#cal-legend"); if (!el) return;
  el.innerHTML = Object.entries(CAT_NAMES).map(([k, label]) =>
    `<span><i style="background:${CAT_COLORS[k]}"></i>${esc(label.replace(/（.*$/, ""))}</span>`).join("") + '<span class="lg-note">★ 很重要 · ⏰ 截止</span>';
}
/* two must-see one-day events of different subjects on the same day: a clash (tour stops of one subject are choices) */
let clashMap = {};
function findClashes(evs) {
  const byDay = {}, out = {};
  for (const e of evs) {
    if (!e.start_date || e.status === "skipped" || e.type === "release") continue;
    if (e.end_date && e.end_date !== e.start_date) continue;
    if ((e.grade || 2) < 3 && e.status !== "applied") continue;
    (byDay[e.start_date] = byDay[e.start_date] || []).push(e);
  }
  for (const same of Object.values(byDay)) {
    for (const e of same) {
      const others = [...new Set(same.filter((o) => o.subject_id !== e.subject_id).map((o) => o.subject))];
      if (others.length) out[e.id] = others;
    }
  }
  return out;
}
/* search: names, summaries, places; the calendar shows only matches and a list gives them across all months */
const searchText = (e) => [e.subject, e.short_zh, e.event_key, e.title_ja, e.summary_zh, e.venue, e.city, e.prefecture]
  .concat((subjects.find((s) => s.id === e.subject_id) || {}).short || []).join(" ").toLowerCase();
function matchesSearch(e) {
  const q = ($("#cal-search")?.value || "").trim().toLowerCase();
  return !q || q.split(/\s+/).every((w) => searchText(e).includes(w));
}
function renderSearch(evs) {
  const q = ($("#cal-search")?.value || "").trim(), card = $("#search-card");
  if (!card) return;
  card.classList.toggle("hidden", !q);
  if (!q) return;
  const sorted = [...evs].sort((a, b) => (a.start_date || a.period_start || "9999").localeCompare(b.start_date || b.period_start || "9999"));
  $("#search-list").innerHTML = `<p class="small muted">找到 ${sorted.length} 条「${esc(q)}」</p>` + sorted.map((e) =>
    `<div class="lrow" data-eid="${e.id}" style="--c:${catColor(e)[0]}"><span class="ld"><b>${esc((e.start_date || "").slice(5).replace("-", "/") || "待定")}</b></span>
      <span class="lmain"><span class="lname">${e.grade === 4 ? "★ " : ""}${esc(e.short_zh || e.event_key || e.title_ja)}</span><span class="lsub">${esc(e.subject)}</span></span></div>`).join("");
  $("#search-list").querySelectorAll("[data-eid]").forEach((el) => el.onclick = () => { location.hash = `event/${el.dataset.eid}`; });
}
let searchTimer = null;
$("#cal-search").addEventListener("input", () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => { calendar && calendar.refetchEvents(); loadUndated(); }, 250);
});
function ymd(x) { return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`; }
function addDay(d) { const x = new Date(d + "T00:00:00"); x.setDate(x.getDate() + 1); return ymd(x); }

/* the month grid fills the first screen; the list of this month's items is below it */
function calHeight() {
  document.documentElement.style.setProperty("--hh", `${$("header").offsetHeight}px`);
  const head = $("header").offsetHeight + $("#view-calendar .filters").offsetHeight;
  return Math.max(420, window.innerHeight - head - 52);
}
const isPhone = () => window.innerWidth < 640;
/* phones: everything tappable stays above Safari's floating address bar (about 70px plus the home-indicator area);
   as an installed app there is no bar, only the home indicator */
function phoneCalHeight() {
  const screenH = $("#vh-probe").offsetHeight || window.innerHeight;
  const standalone = matchMedia("(display-mode: standalone)").matches || navigator.standalone;
  const safe = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--sab")) || 0;
  const reserve = (standalone ? 8 : 78) + safe;
  const top = $("#calendar").getBoundingClientRect().top + window.scrollY;
  return Math.max(360, Math.floor(screenH - top - reserve));
}
function applyCalSize() {
  if (!calendar) return;
  if (isPhone()) {  // fixed height; the calendar fits as many chips as the rows hold, the rest fold into +N
    // chips that fit a row: row height minus the date line, the icon line (截/撞/dots) and the "+N" line
    const h = phoneCalHeight();
    const weeks = document.querySelectorAll("#calendar .fc-daygrid-body tbody > tr").length || 6;
    const rowH = (h - 80) / weeks;
    calendar.setOption("dayMaxEventRows", false);
    calendar.setOption("dayMaxEvents", Math.max(1, Math.floor((rowH - 24 - 16 - 14) / 18)));
    calendar.setOption("height", h);
  } else {
    calendar.setOption("dayMaxEventRows", false);
    calendar.setOption("dayMaxEvents", 5);
    calendar.setOption("height", "auto");
  }
}
/* every week row the same height: the tallest week's, or an even share of the first screen when that is more */
function equalizeRows() {
  requestAnimationFrame(() => requestAnimationFrame(() => {
    const rows = [...document.querySelectorAll("#calendar .fc-daygrid-body tbody > tr")];
    if (!rows.length) return;
    if (isPhone()) {  // the fixed height already gives equal rows
      rows.forEach((r) => { r.style.height = ""; });
      if (unfoldPending && eventsLoaded) { unfoldPending = false; unfoldMonth(); }
      return;
    }
    rows.forEach((r) => { r.style.height = ""; });
    const top = (document.querySelector("#calendar .fc-header-toolbar")?.offsetHeight || 0)
      + (document.querySelector("#calendar .fc-col-header")?.offsetHeight || 0) + 40;
    const share = (calHeight() - top) / rows.length;
    const h = Math.ceil(Math.max(share, ...rows.map((r) => r.getBoundingClientRect().height)));
    rows.forEach((r) => { r.style.height = `${h}px`; });
    if (unfoldPending && eventsLoaded) { unfoldPending = false; unfoldMonth(); }
  }));
}
window.addEventListener("resize", () => {
  if (!calendar) return;
  applyCalSize();
  equalizeRows();
});

function decorateDays() {
  if (!calendar) return;
  const root = $("#calendar");
  root.querySelectorAll(".dayicons").forEach((x) => x.remove());
  const marks = {};  // day -> {due, clash, live, dots: [colours]}
  for (const ev of calendar.getEvents()) {
    const day = ev.startStr.slice(0, 10), id = ev.id || "", p = ev.extendedProps;
    const m = (marks[day] = marks[day] || { due: false, clash: false, live: false, dots: [] });
    if (id.startsWith("d")) m.due = true;
    if (id.startsWith("e") && p.clash) m.clash = true;
    if (id.startsWith("e") && p.type === "live") m.live = true;
    if (id.startsWith("e") && !p.major) m.dots.push(p.color);
  }
  for (const [day, m] of Object.entries(marks)) {
    const top = root.querySelector(`.fc-daygrid-day[data-date="${day}"] .fc-daygrid-day-top`);
    if (!top) continue;
    const icons = document.createElement("span");
    icons.className = "dayicons";
    icons.innerHTML = (m.due ? '<i class="bdg due">截</i>' : "") + (m.clash ? '<i class="bdg clash">撞</i>' : "")
      + (m.live ? '<i class="ldot"></i>' : "")
      + m.dots.slice(0, 4).map((c) => `<i class="mdot" style="background:${c}"></i>`).join("")
      + (m.dots.length > 4 ? `<i class="more">+${m.dots.length - 4}</i>` : "");
    top.append(icons);  // the row is row-reverse: last child sits at the left, the number stays right
  }
}

function renderMonthList() {
  if (!calendar) return;
  const v = calendar.view, from = ymd(v.currentStart), to = ymd(v.currentEnd);
  const today = ymd(new Date()), week = ymd(new Date(Date.now() + 6 * 864e5));
  const rows = [];
  for (const ev of calendar.getEvents()) {
    const day = ev.startStr.slice(0, 10);
    if (day >= from && day < to) rows.push({ day, ev });
  }
  rows.sort((a, b) => (a.day + (a.ev.extendedProps.time || "")).localeCompare(b.day + (b.ev.extendedProps.time || "")));
  const wk = "日一二三四五六";
  const KIND = { due: "截止", announce: "公布", period: "预计" };
  const line = ({ day, ev }) => {
    const p = ev.extendedProps, d = new Date(day + "T00:00:00");
    const tag = p.kind === "due" ? `<span class="ltag due">截止 ${p.time}</span>`
      : KIND[p.kind] ? `<span class="ltag">${KIND[p.kind]}</span>` : p.range ? `<span class="ltag">${esc(p.range)}</span>` : "";
    return `<div class="lrow${p.major ? " major" : ""}" data-eid="${p.eid}" id="row-${day}" style="--c:${p.kind === "due" ? "var(--pink)" : p.color || "#999"}">
      <span class="ld"><b>${d.getDate()}</b>${wk[d.getDay()]}</span>
      <span class="lmain"><span class="lname">${p.grade === 4 ? "★ " : ""}${esc(p.kind === "due" ? p.due : p.name)}${p.unsure && p.kind !== "due" ? ' <span class="unsure" title="AI 不确定分级">?</span>' : ""}</span><span class="lsub">${esc(p.subject)}${p.travel && p.kind !== "due" && p.kind !== "announce" ? ` · ${esc(p.travel)}` : ""}</span></span>${p.clash && p.kind === "event" ? `<span class="ltag clash" title="和 ${esc(p.clash.join("、"))} 同一天">撞期</span>` : ""}${tag}</div>`;
  };
  const groups = v.currentStart <= new Date() && new Date() < v.currentEnd
    ? [["7 天内", rows.filter((r) => r.day >= today && r.day <= week)], ["之后", rows.filter((r) => r.day > week)],
       ["已过去", rows.filter((r) => r.day < today)]]
    : [[`${v.currentStart.getMonth() + 1} 月`, rows]];
  $("#month-title").textContent = `${v.currentStart.getMonth() + 1} 月的消息`;
  $("#month-list").innerHTML = groups.filter(([, r]) => r.length).map(([title, r], i) =>
    title === "已过去"
      ? `<details class="lgroup past"><summary>${title}（${r.length}）</summary>${r.map(line).join("")}</details>`
      : `<div class="lgroup"><div class="lgtitle">${title}<span>${r.length}</span></div>${r.map(line).join("")}</div>`).join("")
    || '<p class="muted small">这个月没有消息。</p>';
  $("#month-list").querySelectorAll("[data-eid]").forEach((el) => el.onclick = () => { location.hash = `event/${el.dataset.eid}`; });
}

// phones: swipe the month left / right; desktop: arrow keys; the title goes back to this month
let touch0 = null;
$("#calendar").addEventListener("touchstart", (e) => { const t = e.touches[0]; touch0 = { x: t.clientX, y: t.clientY, at: Date.now() }; }, { passive: true });
$("#calendar").addEventListener("touchend", (e) => {
  if (!touch0 || !calendar || calendar.view.type !== "dayGridMonth") return;
  const t = e.changedTouches[0], dx = t.clientX - touch0.x, dy = t.clientY - touch0.y;
  if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5 && Date.now() - touch0.at < 600) slideMonth(dx < 0 ? 1 : -1);
  touch0 = null;
}, { passive: true });
document.addEventListener("keydown", (e) => {
  if (!calendar || !document.body.classList.contains("on-cal") || e.target.closest("input, select, textarea, dialog")) return;
  if (e.key === "ArrowLeft") slideMonth(-1);
  if (e.key === "ArrowRight") slideMonth(1);
});
function slideMonth(dir) {
  dir > 0 ? calendar.next() : calendar.prev();
  const body = $("#calendar .fc-view-harness");
  if (!body) return;
  body.classList.remove("slide-l", "slide-r"); void body.offsetWidth;
  body.classList.add(dir > 0 ? "slide-l" : "slide-r");
}
$("#calendar").addEventListener("click", (e) => {
  if (e.target.closest(".fc-toolbar-title")) calendar.today();
  const btn = e.target.closest(".fc-prev-button, .fc-next-button");
  if (btn) { const body = $("#calendar .fc-view-harness"); body.classList.remove("slide-l", "slide-r"); void body.offsetWidth;
    body.classList.add(btn.classList.contains("fc-next-button") ? "slide-l" : "slide-r"); }
});

// tap a day: jump to that day's items below
$("#calendar").addEventListener("click", (e) => {
  if (e.target.closest(".fc-event, .fc-more-link, .fc-popover")) return;
  const td = e.target.closest(".fc-daygrid-day"); if (!td) return;
  td.classList.remove("tapped"); void td.offsetWidth; td.classList.add("tapped");
  const row = document.getElementById(`row-${td.dataset.date}`);
  if (row) {
    const past = row.closest("details"); if (past) past.open = true;
    row.scrollIntoView({ behavior: "smooth", block: "center" }); row.classList.remove("flash"); void row.offsetWidth; row.classList.add("flash");
  } else {
    toast(`${+td.dataset.date.slice(5, 7)} 月 ${+td.dataset.date.slice(8)} 日没有消息`, 1500);
  }
});

/* opening animation: today's date and the name first, then the month unfolds from today outwards */
function playIntro() {
  const el = $("#intro"); if (!el || sessionStorage.getItem("introSeen")) return Promise.resolve();
  sessionStorage.setItem("introSeen", "1");
  const now = new Date(), wk = "日一二三四五六";
  $("#intro-day").textContent = now.getDate();
  $("#intro-month").textContent = `${now.getFullYear()} 年 ${now.getMonth() + 1} 月 · 星期${wk[now.getDay()]}`;
  el.classList.remove("hidden");
  return new Promise((done) => {
    const finish = () => { el.classList.add("leaving"); setTimeout(() => { el.classList.add("hidden"); el.classList.remove("leaving"); done(); }, 450); };
    const t = setTimeout(finish, 1500);
    el.onclick = () => { clearTimeout(t); finish(); };
  });
}
/* opening: the dates ripple out from today (opacity only, cheap to draw), then the items rise in week by week.
   It waits until the events are loaded and the rows sized, so nothing jumps while it plays. */
let unfoldPending = false, eventsLoaded = false;
const UNFOLD_SPREAD = 500, CELL_FADE = 350, CHIP_START = UNFOLD_SPREAD + CELL_FADE, ROW_STEP = 220, CHIP_STEP = 30, CHIP_RISE = 550;
function unfoldMonth() {
  const root = $("#calendar");
  const cells = [...root.querySelectorAll(".fc-daygrid-day")];
  const ti = Math.max(cells.findIndex((td) => td.classList.contains("fc-day-today")), 0);
  const tr = Math.floor(ti / 7), tc = ti % 7;
  const dist = cells.map((_, i) => Math.hypot(Math.floor(i / 7) - tr, i % 7 - tc));  // round ripple, not a diamond
  const far = Math.max(...dist, 1);
  let last = 0;
  cells.forEach((td, i) => {
    const d = Math.round(dist[i] / far * UNFOLD_SPREAD);
    td.style.setProperty("--d", `${d}ms`);
    // items come in week by week, top to bottom, once the dates have spread out
    const items = [...td.querySelectorAll(".dayicons, .fc-daygrid-event-harness, .fc-daygrid-day-bottom")];
    items.forEach((el, k) => {
      const c = CHIP_START + Math.floor(i / 7) * ROW_STEP + k * CHIP_STEP;
      el.style.setProperty("--c", `${c}ms`);
      last = Math.max(last, c);
    });
  });
  document.body.classList.remove("pre-unfold");
  root.classList.add("unfold");
  setTimeout(() => {
    root.classList.remove("unfold");
    root.querySelectorAll("[style*='--']").forEach((el) => { el.style.removeProperty("--d"); el.style.removeProperty("--c"); });
  }, Math.max(last + CHIP_RISE, UNFOLD_SPREAD + CELL_FADE) + 100);
}
$("#cal-subject").addEventListener("change", () => { calendar && calendar.refetchEvents(); loadUndated(); });
$("#cal-type").addEventListener("change", () => { calendar && calendar.refetchEvents(); loadUndated(); });

/* pictures are links to the originals: X serves sizes by ?name= */
const imgThumb = (u) => /pbs\.twimg\.com\/media\//.test(u) && !u.includes("?") ? u + "?name=small" : u;
const imgFull = (u) => /pbs\.twimg\.com\/media\//.test(u) && !u.includes("?") ? u + "?name=large" : u;
document.addEventListener("click", (ev) => {
  const img = ev.target.closest && ev.target.closest(".ev-imgs img");
  if (img) {
    const box = document.createElement("div");
    box.className = "lightbox";
    box.innerHTML = `<img src="${esc(img.dataset.full)}" alt="" referrerpolicy="no-referrer">`;
    box.onclick = () => box.remove();
    document.body.appendChild(box);
  }
});

async function openEvent(id) {
  const e = await api(`/api/events/${id}`);
  const seenDl = new Set();
  e.deadlines = e.deadlines.filter((d) => !seenDl.has(d.due_at.slice(0, 16)) && seenDl.add(d.due_at.slice(0, 16)));
  const STEP_ZH = { apply: "报名", result: "当落", pay: "付款", sale: "开售", option: "次要" };
  const dl = e.deadlines.map((d) => d.counts === false
    ? `<li class="muted small">· ${esc(d.label)}：${esc(d.due_at.slice(0, 16).replace("T", " "))}（${d.step === "option" ? "次要条件，不提醒" : "已报名，不再提醒"}）</li>`
    : `<li>⏰ <span class="tag">${STEP_ZH[d.step] || "截止"}</span> ${esc(d.label)}：${esc(d.due_at.slice(0, 16).replace("T", " "))}</li>`).join("");
  const linkLi = (l, i) => `<li>${l.kind ? `<span class="tag">${esc(l.kind)}</span> ` : ""}<a href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.title || "原文" + (i + 1))}</a></li>`;
  const top = e.links.slice(0, 2), more = e.links.slice(2);
  const links = top.map(linkLi).join("") + (more.length
    ? `<li class="more-links"><details><summary class="small">其他 ${more.length} 条来源</summary><ul>${more.map((l, i) => linkLi(l, i + 2)).join("")}</ul></details></li>` : "");

  $("#event-body").innerHTML = `
    <div class="meta"><span class="tag" style="background:${catColor(e)[0]};color:${catColor(e)[1]}">${esc((CAT_NAMES[e.cat || TYPE_CAT[e.type]] || TYPE_ZH[e.type] || "").replace(/（.*$/, ""))}</span>${esc(e.subject)} · ${{ 4: "★ 很重要", 3: "重要", 2: "中等", 1: "不重要" }[e.grade] || ""}${e.grade_unsure ? "（AI 不确定）" : ""} · 状态：${esc({ active: "关注中", applied: "已报名", skipped: "不参加", deleted: "已删除" }[e.status])}</div>
    <h3>${esc(e.summary_zh)}</h3>
    <p class="muted">${esc(e.title_ja)}</p>
    ${e.collab ? `<p class="small">💥 和 ${esc(e.collab)} 联动（你关注的作品，重要性已上调）</p>` : ""}
    ${(e.images || []).length ? `<div class="ev-imgs">${e.images.map((u) => `<img src="${esc(imgThumb(u))}" data-full="${esc(imgFull(u))}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">`).join("")}</div>` : ""}
    <p>📅 ${esc(e.start_date || (e.period_label ? `日期待定（预计 ${e.period_label}）` : "日期待定"))}${e.end_date && e.end_date !== e.start_date ? " ～ " + esc(e.end_date) : ""}<br>
       📍 ${esc([e.country !== "JP" ? e.country : "", e.prefecture, e.city, e.venue].filter(Boolean).join(" ") || "地点待定")}
       ${e.travel ? `<br><span class="small">${esc(e.travel)}</span>` : ""}
       ${clashMap[e.id] ? `<br><span class="small clash-note">⚠️ 和 ${esc(clashMap[e.id].join("、"))} 同一天，注意撞期</span>` : ""}</p>
    ${dl ? `<ul>${dl}</ul>` : ""}
    <p class="small muted">AI 理由：${esc(e.reason)}</p>
    <ul class="small">${links}</ul>
    <details class="edit-only wrong"><summary class="small">这条不对？</summary>
      <div class="row">
        <button class="small secondary" data-wrong="over">已经结束了</button>
        <button class="small secondary" data-wrong="wrong_subject">挂错作品</button>
        <button class="small secondary" data-wrong="not_event">不是活动</button>
        <button class="small secondary" data-wrong="wrong_date">日期错了</button>
      </div>
      <p class="small muted">前三种会删掉这条，并记下来让 AI 以后少犯同样的错；「日期错了」会让 AI 重新找日期（也可以在下面直接改）。</p>
    </details>
    <details class="edit-only"><summary class="small">修改日期或地点</summary>
      <label>开始日期<input id="ed-start" type="date" value="${esc(e.start_date || "")}"></label>
      <label>结束日期<input id="ed-end" type="date" value="${esc(e.end_date || "")}"></label>
      <label>都道府县（如 愛知県）<input id="ed-pref" value="${esc(e.prefecture)}"></label>
      <label>城市（如 名古屋市）<input id="ed-city" value="${esc(e.city)}"></label>
      <label>会场<input id="ed-venue" value="${esc(e.venue)}"></label>
      <label>国家代码（日本 JP）<input id="ed-country" value="${esc(e.country)}"></label>
      <button class="small" id="ed-save">保存</button>
    </details>
    <div class="row">
      <span class="edit-only"><button class="small" data-st="applied">已报名</button>
      <button class="small secondary" data-st="skipped">不参加</button>
      <button class="small secondary" data-st="active">恢复关注</button>
      <button class="small danger" data-st="deleted">删除（不再出现）</button></span>
      <button class="small secondary" id="ev-close">关闭</button>
    </div>`;
  const dlg = $("#event-dialog");
  dlg.querySelectorAll("[data-st]").forEach((b) => b.addEventListener("click", async () => {
    await api(`/api/events/${id}`, { method: "PATCH", body: { status: b.dataset.st } });
    toast("已更新"); closeEvent();
  }));
  dlg.querySelectorAll("[data-wrong]").forEach((b) => b.addEventListener("click", async () => {
    b.disabled = true;
    if (b.dataset.wrong === "wrong_date") toast("AI 正在重新找日期…", 3000);
    const r = await api(`/api/events/${id}/wrong`, { method: "POST", body: { reason: b.dataset.wrong } });
    toast(r.action === "deleted" ? "已删除，AI 会记住这类错误" : `已重新找日期${r.why ? "：" + r.why : ""}`, 5000);
    closeEvent(); if (calendar) calendar.refetchEvents();
  }));
  $("#ed-save").addEventListener("click", async () => {
    await api(`/api/events/${id}`, { method: "PATCH", body: {
      start_date: $("#ed-start").value, end_date: $("#ed-end").value, prefecture: $("#ed-pref").value,
      city: $("#ed-city").value, venue: $("#ed-venue").value, country: $("#ed-country").value || "JP" } });
    toast("已保存"); closeEvent();
  });
  $("#ev-close").addEventListener("click", closeEvent);
  if (!dlg.open) dlg.showModal();
}
function closeEvent() {
  const dlg = $("#event-dialog"); if (dlg.open) dlg.close();
  if (location.hash.startsWith("#event")) history.replaceState(null, "", "#calendar");
  calendar && calendar.refetchEvents();
  loadUndated();
}
$("#event-dialog").addEventListener("cancel", (e) => { e.preventDefault(); closeEvent(); });

/* ---------------- filter log ---------------- */
async function loadItems(append = false) {
  const q = new URLSearchParams({ verdict: $("#items-verdict").value, subject_id: $("#items-subject").value, offset: itemsOffset, limit: 50 });
  const items = await api(`/api/items?${q}`);
  const html = items.map((it) => `
    <div class="item" data-id="${it.id}">
      <div class="meta">${esc(it.subject)} · ${SRC_ZH[it.source_type]} ${esc(it.source_target)} · ${esc((it.posted_at || it.fetched_at || "").slice(0, 16).replace("T", " "))}</div>
      <div>${it.filter_reason ? `<span class="tag reason">${esc(it.filter_reason)}</span>` : ""}${it.feedback ? `<span class="tag fb-${it.feedback}">${it.feedback === "keep" ? "你标了保留" : "你标了不要"}</span>` : ""}${it.event_id ? `<a href="#event/${it.event_id}" class="small">查看活动</a>` : ""}</div>
      ${it.title ? `<div><b>${esc(it.title)}</b></div>` : ""}
      <div class="small">${esc(it.text)}</div>
      <div class="row"><a class="small" href="${esc(it.url)}" target="_blank" rel="noopener">原文</a>
        <button class="small" data-fb="keep">应该保留</button><button class="small secondary" data-fb="drop">确实不要</button></div>
    </div>`).join("");
  const list = $("#items-list");
  list.innerHTML = (append ? list.innerHTML : "") + (html || (append ? "" : '<p class="muted">暂无记录</p>'));
  $("#items-more").classList.toggle("hidden", items.length < 50);
  list.querySelectorAll("[data-fb]").forEach((b) => b.onclick = async () => {
    const id = +b.closest(".item").dataset.id;
    b.disabled = true;
    const note = b.dataset.fb === "drop" ? (prompt("可选：为什么不要？（会作为 AI 参考）") || "") : "";
    const r = await api("/api/feedback", { method: "POST", body: { raw_item_id: id, label: b.dataset.fb, note } });
    toast(r.result === "kept" ? "已重新处理并加入日历" : r.result === "filtered" ? "已记录，但 AI 仍未提取出活动" : "已记录");
    itemsOffset = 0; loadItems();
  });
}
$("#items-verdict").addEventListener("change", () => { itemsOffset = 0; loadItems(); });
$("#items-subject").addEventListener("change", () => { itemsOffset = 0; loadItems(); });
$("#items-more").addEventListener("click", () => { itemsOffset += 50; loadItems(true); });

/* ---------------- subjects ---------------- */
async function refreshSubjectOptions() {
  subjects = await api("/api/subjects");
  for (const [sel, zero] of [["#cal-subject", ""], ["#items-subject", "0"]]) {
    const cur = $(sel).value;
    $(sel).innerHTML = `<option value="${zero}">全部对象</option>` + subjects.filter((s) => sel !== "#cal-subject" || s.kind !== "local").map((s) => `<option value="${s.id}">${esc(s.name)}</option>`).join("");
    $(sel).value = cur;
  }
}

function avatarHtml(s) {
  const letter = esc((s.name || "?").slice(0, 1));
  return s.avatar
    ? `<img class="avatar" src="${esc(s.avatar)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.replaceWith(Object.assign(document.createElement('span'),{className:'avatar ph',textContent:'${letter}'}))">`
    : `<span class="avatar ph">${letter}</span>`;
}

let subjKind = localStorage.getItem("subjKind") || "ip";
$("#local-sources").addEventListener("click", () => { subjKind = "local"; localStorage.setItem("subjKind", "local"); });
document.querySelectorAll("#subj-tabs button").forEach((b) => b.addEventListener("click", () => {
  subjKind = b.dataset.kind; localStorage.setItem("subjKind", subjKind); loadSubjects();
}));

let PROFILE_CATS = {};
async function loadSubjects() {
  await refreshSubjectOptions();
  if (!STATIC && !Object.keys(PROFILE_CATS).length) PROFILE_CATS = await api("/api/profile-cats");
  document.querySelectorAll("#subj-tabs button").forEach((b) => {
    const n = subjects.filter((s) => s.kind === b.dataset.kind).length;
    b.classList.toggle("active", b.dataset.kind === subjKind);
    b.textContent = `${{ ip: "IP/作品", person: "人物/博主", local: "名古屋近场" }[b.dataset.kind]}（${n}）`;
  });
  if (!$("#new-name").value) $("#new-kind").value = subjKind;
  $("#subjects-list").innerHTML = subjects.filter((s) => s.kind === subjKind).map((s) => {
    const srcs = s.sources.map((src) => {
      const st = !src.enabled ? "off" : !src.last_ok_at && !src.fail_count ? "new" : src.fail_count ? "bad" : "ok";
      return `<div class="src"><span class="dot ${st}" title="${esc(src.last_error || "")}"></span>
        <span class="tag">${SRC_ZH[src.type]}</span><span class="target">${src.type === "x" ? "@" + esc(src.target) : `<a href="${esc(src.target)}" target="_blank" rel="noopener">${esc(src.target)}</a>`}</span>
        <span class="small muted">${src.enabled ? "" : '<span class="tag off">停用</span>'}${src.item_count} 条</span>
        ${src.label ? `<div class="src-note small muted">ℹ️ ${esc(src.label)}</div>` : ""}
        <span class="manage-only"><button class="small secondary" data-toggle="${src.id}" data-en="${src.enabled ? 0 : 1}">${src.enabled ? "停用" : "启用"}</button>
        <button class="small danger" data-delsrc="${src.id}">删除</button></span></div>`;
    }).join("") || '<p class="muted small">还没有情报源。</p>';
    const inc = s.rules.include_types || [];
    return `<div class="card subj ${s.enabled ? "" : "disabled"}" data-sid="${s.id}">
      <div class="subj-head">${avatarHtml(s)}
        <button class="fav-btn edit-only ${s.fav ? "on" : ""}" data-fav="${s.id}" title="非常喜欢：两个都标了的作品联动时，会马上发邮件强通知">${s.fav ? "♥" : "♡"}</button>
        <div class="subj-name"><b>${esc(s.name)}</b><span class="small muted">${{ ip: "IP/作品", person: "人物/博主", local: "本地会场和店铺" }[s.kind] || ""}${s.enabled ? "" : " · 已暂停抓取"}</span></div>
        <label class="switch manage-only" title="抓取开关"><input type="checkbox" class="sub-en" ${s.enabled ? "checked" : ""}><span></span></label>
      </div>
      <details class="srcs"><summary class="small">情报源（${s.sources.length}）</summary>
        ${s.aliases.length ? `<p class="small muted">别名：${s.aliases.map(esc).join("、")}</p>` : ""}
        ${srcs}
        <div class="row manage-only">
          <select class="add-type"><option value="x">X</option><option value="site">官网</option><option value="page">监视页面（巡演/售票页）</option><option value="natalie">ナタリー</option><option value="animate">アニメイトタイムズ</option></select>
          <input class="add-target" placeholder="X 用户名或网址">
          <button class="small" data-addsrc>添加源</button>
        </div>
      </details>
      <details class="edit-only prof"><summary class="small">偏好档案${Object.keys(s.profile || {}).length ? `（已设 ${Object.keys(s.profile).length} 类）` : "（未设置）"}</summary>
        <p class="small muted">每类内容你有多在乎。AI 分级时最优先照这里来，其次是分级建议，再其次是你分过级的样本。「仅近处」= 只有在 0 级、1 级地区（近郊或顺路）才算这个等级，远了算中等。没设的类别按「其他」那一行。</p>
        <div class="prof-grid">${Object.entries(PROFILE_CATS).map(([k, label]) => {
          const r = (s.profile || {})[k] || {};
          return `<span>${esc(label)}</span><select class="pg" data-cat="${k}"><option value="">未设置</option>
            ${[4, 3, 2, 1].map((g) => `<option value="${g}" ${r.g === g ? "selected" : ""}>${GRADES.find((x) => x[0] === g)[1]}</option>`).join("")}</select>
            <label class="small inline-check"><input type="checkbox" class="pn" data-cat="${k}" ${r.near ? "checked" : ""}>仅近处</label>`;
        }).join("")}</div>
        <label class="small">日历简称（2–5 个字，如 ぼざろ）<input class="short" maxlength="8" value="${esc(s.short || "")}" placeholder="${esc(subjShort(s.id))}"></label>
        <button class="small" data-saveprof>保存档案并重新分级</button>
      </details>
      <details class="manage-only"><summary class="small">筛选规则</summary>
        <p class="small">只关注这些类型（都不勾 = 全部）：
          ${["live", "limited", "release"].map((t) => `<label style="display:inline"><input type="checkbox" class="inc" value="${t}" ${inc.includes(t) ? "checked" : ""}> ${TYPE_ZH[t]}</label>`).join(" ")}</p>
        <label class="small">排除关键词（逗号分隔）<input class="excl" value="${esc((s.rules.exclude_keywords || []).join(","))}"></label>
        <label class="small">给 AI 的额外说明（如「只要名古屋和大阪的公演」）<input class="note" value="${esc(s.rules.note || "")}"></label>
        <button class="small" data-saverules>保存规则</button>
      </details>
      <div class="row manage-only">
        <select class="sub-kind small"><option value="ip" ${s.kind === "ip" ? "selected" : ""}>IP/作品</option><option value="person" ${s.kind === "person" ? "selected" : ""}>人物/博主</option></select>
        <button class="small danger" data-delsub>删除此对象</button></div>
    </div>`;
  }).join("") || '<p class="muted small">这一类还没有关注对象。</p>';
  const list = $("#subjects-list");
  list.querySelectorAll("[data-toggle]").forEach((b) => b.onclick = async () => { await api(`/api/sources/${b.dataset.toggle}`, { method: "PATCH", body: { enabled: b.dataset.en === "1" } }); loadSubjects(); });
  list.querySelectorAll("[data-delsrc]").forEach((b) => b.onclick = async () => { if (!confirm("删除这个情报源？")) return; await api(`/api/sources/${b.dataset.delsrc}`, { method: "DELETE" }); loadSubjects(); });
  list.querySelectorAll("[data-sid]").forEach((card) => {
    const sid = +card.dataset.sid; const s = subjects.find((x) => x.id === sid);
    $(".sub-en", card).onchange = async (ev) => {
      await api(`/api/subjects/${sid}`, { method: "PATCH", body: { enabled: ev.target.checked } });
      toast(ev.target.checked ? `已开启「${s.name}」，下次抓取起生效` : `已暂停「${s.name}」：不再抓取，日历和邮件里也先隐藏`); loadSubjects();
    };
    $(".sub-kind", card).onchange = async (ev) => {
      await api(`/api/subjects/${sid}`, { method: "PATCH", body: { kind: ev.target.value } });
      toast(`已把「${s.name}」移到${ev.target.value === "ip" ? "IP/作品" : "人物/博主"}`); loadSubjects();
    };
    $("[data-addsrc]", card).onclick = async () => {
      const target = $(".add-target", card).value.trim(); if (!target) return;
      await api(`/api/subjects/${sid}/sources`, { method: "POST", body: { type: $(".add-type", card).value, target } });
      toast("已添加，后台开始抓取"); loadSubjects();
    };
    $("[data-saverules]", card).onclick = async () => {
      await api(`/api/subjects/${sid}/rules`, { method: "PUT", body: {
        include_types: [...card.querySelectorAll(".inc:checked")].map((c) => c.value),
        exclude_keywords: $(".excl", card).value.split(/[,，]/).map((x) => x.trim()).filter(Boolean),
        note: $(".note", card).value } });
      toast("规则已保存，对之后的新信息生效");
    };
    $("[data-saveprof]", card).onclick = async () => {
      const profile = {};
      card.querySelectorAll(".pg").forEach((sel) => {
        if (sel.value) profile[sel.dataset.cat] = { g: +sel.value, near: $(`.pn[data-cat=${sel.dataset.cat}]`, card).checked };
      });
      const r = await api(`/api/subjects/${sid}`, { method: "PATCH", body: { profile, short: $(".short", card).value } });
      toast(`档案已保存，按档案重新分了 ${r.regraded ?? 0} 条`); loadSubjects();
    };
    $("[data-delsub]", card).onclick = async () => { if (!confirm(`删除「${s.name}」以及它的所有源和活动？`)) return; await api(`/api/subjects/${sid}`, { method: "DELETE" }); loadSubjects(); };
  });
}

/* custom source: paste an X handle or a URL, the server says whose it is */
$("#cs-go").addEventListener("click", async () => {
  const input = $("#cs-input").value.trim(); if (!input) return;
  const box = $("#cs-result"), btn = $("#cs-go");
  btn.disabled = true; box.innerHTML = '<p class="small muted"><span class="spin"></span>正在读取并识别…（X 账号约 5–15 秒）</p>';
  try {
    const r = await api("/api/identify-source", { method: "POST", body: { input } });
    const src = r.source;
    const who = `${src.avatar ? `<img src="${esc(src.avatar)}" alt="" referrerpolicy="no-referrer">` : ""}
      <div><b>${esc(src.name || src.target)}</b> <span class="tag">${SRC_ZH[src.type]}</span>
      ${src.followers != null ? `<span class="small muted">${src.followers.toLocaleString()} 关注者</span>` : ""}
      <div class="small muted">${src.type === "x" ? "@" + esc(src.target) : esc(src.target)}</div></div>`;
    const target = r.subject_id
      ? `<p>归入：<b>${esc(r.subject_name)}</b></p>`
      : `<p>不属于已关注的对象，建议新建：</p>
         <div class="row"><input id="cs-name" value="${esc(r.new_subject.name)}">
         <select id="cs-kind"><option value="ip" ${r.new_subject.kind === "ip" ? "selected" : ""}>IP/作品</option><option value="person" ${r.new_subject.kind === "person" ? "selected" : ""}>人物/博主</option></select></div>`;
    box.innerHTML = `<div class="cand"><div class="who">${who}</div>
      ${r.official ? "" : '<p class="err small">⚠️ 看起来不像官方账号/官网，确定要加吗？</p>'}
      ${r.already.length ? '<p class="small muted">这个源已经在列表里了。</p>' : ""}
      ${target}<p class="small muted">${esc(r.reason_zh)}</p>
      <div class="row"><button class="small" id="cs-add">添加</button><button class="small secondary" id="cs-cancel">取消</button></div></div>`;
    $("#cs-cancel").onclick = () => { box.innerHTML = ""; };
    $("#cs-add").onclick = async () => {
      $("#cs-add").disabled = true;
      const body = { type: src.type, target: src.target };
      if (r.subject_id) await api(`/api/subjects/${r.subject_id}/sources`, { method: "POST", body });
      else await api("/api/subjects", { method: "POST", body: { name: $("#cs-name").value.trim(), kind: $("#cs-kind").value,
        aliases: r.new_subject.aliases || [], sources: [body] } });
      toast("已添加，后台开始抓取"); box.innerHTML = ""; $("#cs-input").value = ""; loadSubjects();
    };
  } catch (err) { box.innerHTML = `<p class="err small">${esc(err.message)}</p>`; }
  finally { btn.disabled = false; }
});
$("#cs-input").addEventListener("keydown", (e) => { if (e.key === "Enter") $("#cs-go").click(); });

$("#new-go").addEventListener("click", async () => {
  const name = $("#new-name").value.trim(); if (!name) return;
  await api("/api/subjects", { method: "POST", body: { name, kind: $("#new-kind").value,
    aliases: $("#new-aliases").value.split(/[,，]/).map((x) => x.trim()).filter(Boolean), sources: [] } });
  $("#new-name").value = ""; $("#new-aliases").value = "";
  toast("已添加，接着在下面给它加情报源"); loadSubjects();
});

/* ---------------- grading ---------------- */
let gradeQueue = [], gradeIdx = 0;
const GRADES = [[4, "很重要", "很大概率会去看 · 日历显示名字", "g4"], [3, "重要", "小概率会去，或游戏等大型发售 · 显示名字", "g3"],
  [2, "中等", "看完就忘 · 日历上只是一个点", "g2"], [1, "不重要", "不显示", "g1"]];
async function loadGrading() {
  if (!STATIC) loadGuide();
  const all = await api("/api/grading");
  gradeQueue = $("#grade-all").checked ? all : all.filter((x) => !x.grade);
  gradeIdx = 0; showGrade();
}
function showGrade() {
  const total = gradeQueue.length, x = gradeQueue[gradeIdx];
  $("#grade-progress").textContent = total ? `第 ${Math.min(gradeIdx + 1, total)} / ${total} 条 · 带「?」的是 AI 拿不准的，排在最前面` : "";
  if (!x) {
    $("#grade-card").innerHTML = `<div class="card"><p>这一轮分完了 🎉</p>
      <p class="small muted">接下来可以让 AI 按你的分级样本，重新评估所有你没亲自分过的消息。拿不准的会打上「?」，下次排在这里最前面。</p>
      <button id="g-regrade">按我的样本重评其余消息</button><p class="small" id="g-regrade-msg"></p></div>`;
    $("#g-regrade").onclick = async () => {
      $("#g-regrade").disabled = true; $("#g-regrade-msg").innerHTML = '<span class="spin"></span>AI 正在重评，大约一两分钟…';
      await api("/api/regrade", { method: "POST" });
      const poll = setInterval(async () => {
        const st = await api("/api/regrade");
        if (!st.running) { clearInterval(poll); $("#g-regrade-msg").textContent = `完成，重评了 ${st.done ?? 0} 条。`; $("#g-regrade").disabled = false; }
      }, 3000);
    };
    return;
  }
  const ai = x.ai_grade ? `AI 猜：${GRADES.find((g) => g[0] === x.ai_grade)[1]}${x.unsure ? "（不确定）" : ""}` : "";
  $("#grade-card").innerHTML = `<div class="card gcard" style="--c:${TYPE_COLOR[x.type] || "var(--ink)"}">
    <div class="meta">${x.type ? `<span class="tag ${x.type}">${TYPE_ZH[x.type]}</span>` : ""}${esc(x.subject)} · ${esc(x.date)}
      ${x.kind === "item" ? ' · <span class="tag reason">曾被过滤</span>' : ""}${x.unsure ? ' · <span class="unsure">?</span>' : ""}</div>
    <h3>${esc(x.title)}</h3>
    ${x.sub ? `<p class="small muted">${esc(x.sub)}</p>` : ""}
    <p class="small muted">${esc(ai)}${x.grade ? ` · 你之前选的：${GRADES.find((g) => g[0] === x.grade)[1]}` : ""}
      ${x.url ? ` · <a href="${esc(x.url)}" target="_blank" rel="noopener">原文</a>` : ""}</p>
    <div class="explain"><button class="small secondary" id="g-explain">不认识？让 AI 解释一下</button><div id="g-explain-out"></div></div>
    <div class="gbtns">${GRADES.map(([g, label, hint, cls]) => `<button class="${cls}${x.ai_grade === g ? " guess" : ""}" data-g="${g}"><b>${label}</b><span>${hint}</span></button>`).join("")}</div>
    <div class="row"><button class="small secondary" id="g-prev" ${gradeIdx ? "" : "disabled"}>上一条</button><button class="small secondary" id="g-skip">跳过</button></div>
  </div>`;
  $("#grade-card").querySelectorAll("[data-g]").forEach((b) => b.onclick = async () => {
    b.closest(".gbtns").querySelectorAll("button").forEach((y) => y.disabled = true);
    const g = +b.dataset.g;
    try {
      await api("/api/grade", { method: "POST", body: { kind: x.kind, id: x.id, grade: g } });
      x.grade = g; gradeIdx++; showGrade();
    } catch (err) { toast(err.message, 4000); showGrade(); }
  });
  $("#g-explain").onclick = async () => {
    const b = $("#g-explain"); b.disabled = true; $("#g-explain-out").innerHTML = '<span class="spin"></span>AI 正在看…';
    try {
      const r = await api(`/api/explain?kind=${x.kind}&id=${x.id}`, { method: "POST" });
      const g = GRADES.find((y) => y[0] === +r.grade);
      $("#g-explain-out").innerHTML = `<p class="small"><b>这是什么：</b>${esc(r.what || "")}</p>
        <p class="small"><b>和关注对象的关系：</b>${esc(r.relation || "")}</p>
        ${g ? `<p class="small"><b>建议：</b>${g[1]} · ${esc(r.why || "")}</p>` : ""}`;
      b.remove();
    } catch (err) { $("#g-explain-out").textContent = err.message; b.disabled = false; }
  };
  $("#g-skip").onclick = () => { gradeIdx++; showGrade(); };
  $("#g-prev").onclick = () => { gradeIdx = Math.max(0, gradeIdx - 1); showGrade(); };
}
$("#grade-all").addEventListener("change", loadGrading);
async function loadGuide() {
  const g = await api("/api/grade-guide");
  $("#guide-text").value = g.text || "";
  $("#guide-peek").textContent = g.text ? g.text.slice(0, 24) + (g.text.length > 24 ? "…" : "") : "写给 AI 的口味说明";
}
async function saveGuide() {
  await api("/api/grade-guide", { method: "PUT", body: { text: $("#guide-text").value } });
  $("#guide-peek").textContent = $("#guide-text").value.slice(0, 24) || "写给 AI 的口味说明";
}
$("#guide-save").addEventListener("click", async () => { await saveGuide(); toast("已保存，以后的新消息会照这个分级"); });
$("#guide-regrade").addEventListener("click", async () => {
  const b = $("#guide-regrade"); b.disabled = true;
  await saveGuide();
  $("#guide-msg").innerHTML = '<span class="spin"></span>AI 正在按建议重评你没亲自分过的消息，大约一两分钟…';
  await api("/api/regrade", { method: "POST" });
  const poll = setInterval(async () => {
    const st = await api("/api/regrade");
    if (!st.running) { clearInterval(poll); $("#guide-msg").textContent = `完成，重评了 ${st.done ?? 0} 条。`; b.disabled = false; loadGrading(); }
  }, 3000);
});

/* ---------------- settings ---------------- */
async function loadSettings() {
  const [st, set, deleted, use] = await Promise.all([api("/api/status"), api("/api/settings"), api("/api/deleted"), api("/api/usage").catch(() => null)]);
  const cfg = Object.entries(st.configured).map(([k, v]) => `<span class="tag">${v ? "✅" : "❌"} ${k}</span>`).join("");
  const jobs = st.jobs.map((j) => `<li>${esc({ crawl: "下次抓取", digest: "下次汇总邮件", weekly: "下次周报", check: "下次自动体检", deadlines: "截止检查", backup: "数据备份", retry: "失败重试" }[j.id] || j.id)}：${esc((j.next || "").slice(0, 16).replace("T", " "))}</li>`).join("");
  const alerts = st.alerts.map((a) => `<li class="err">${esc(a.message)}</li>`).join("");
  const xacc = st.x_accounts.map((a) => `<li>X 小号 ${esc(a.username || "")}：${a.active ? "可用" : "不可用"} ${esc(a.error_msg || a.error || "")}</li>`).join("")
    + (st.x_usage ? `<li>X 请求：近 1 小时 ${st.x_usage.hour}/${st.x_usage.limits.hour} · 今天 ${st.x_usage.day}/${st.x_usage.limits.day} · 搜索 ${st.x_usage.search_day}/${st.x_usage.limits.search_day}
      · ${st.x_paused ? "<b>已暂停</b>" : "运行中"} <button class="small secondary" id="x-pause">${st.x_paused ? "恢复 X 抓取" : "暂停 X 抓取"}</button></li>` : "");
  $("#status-body").innerHTML = `<div>${cfg}</div>
    <p class="small">信息统计：保留 ${st.items.kept || 0} · 过滤 ${st.items.filtered || 0} · 待处理 ${st.items.pending || 0} · 出错 ${st.items.error || 0}</p>
    <ul class="small">${jobs}${xacc}</ul>${alerts ? `<ul>${alerts}</ul>` : ""}
    ${use ? `<div class="usage"><b>DeepSeek 用量</b>（${esc(use.model)}，美元）
      <div class="small">今天 $${use.today.usd.toFixed(3)}（${use.today.calls} 次） · 近 7 天 $${use.week_usd.toFixed(3)} · 本月 $${use.month_usd.toFixed(3)}</div>
      <div class="ubars">${use.daily.map((d) => { const max = Math.max(...use.daily.map((x) => x.usd), 0.0001);
        return `<span title="${d.day} · $${d.usd.toFixed(4)} · ${d.calls} 次"><i style="height:${Math.max(2, (d.usd / max) * 40)}px"></i>${d.day.slice(8)}</span>`; }).join("")}</div></div>` : ""}`;

  const r = set.rules;
  $("#rules-form").innerHTML = `<div class="rules-grid"><b>类型</b><b>通知到第几级</b><b>海外</b><b>发邮件</b>
    ${["live", "limited", "release"].map((t) => `<span>${TYPE_ZH[t]}</span>
      <select data-r="${t}" data-k="max_tier">${[0, 1, 2, 3, 4].map((n) => `<option ${r[t].max_tier == n ? "selected" : ""}>${n}</option>`).join("")}</select>
      <input type="checkbox" data-r="${t}" data-k="overseas" ${r[t].overseas ? "checked" : ""}>
      <input type="checkbox" data-r="${t}" data-k="email" ${r[t].email ? "checked" : ""}>`).join("")}</div>
    <p class="small muted">汇总邮件按分级排：很重要写全，重要两行，中等一行，不重要不发；已经过去的不发，发过的只有日期、地点、等级或截止变了才再发。</p>
    <p class="small muted">不在通知范围内的活动仍会进日历，只是不发邮件。</p>
    <button id="save-rules">保存规则</button>`;
  $("#save-rules").onclick = async () => {
    const rules = {};
    for (const t of ["live", "limited", "release"]) {
      rules[t] = { max_tier: +$(`[data-r=${t}][data-k=max_tier]`).value, overseas: $(`[data-r=${t}][data-k=overseas]`).checked, email: $(`[data-r=${t}][data-k=email]`).checked };
    }
    await api("/api/settings", { method: "PUT", body: { rules } }); toast("已保存");
  };

  await loadCatColors();
  $("#color-form").innerHTML = `<div class="color-grid">${Object.entries(CAT_NAMES).map(([k, label]) =>
    `<label class="cswatch"><input type="color" data-cat="${k}" value="${CAT_COLORS[k]}"><span>${esc(label)}</span></label>`).join("")}</div>
    <div class="row"><button class="small" id="save-colors">保存颜色</button><button class="small secondary" id="reset-colors">恢复默认</button></div>`;
  $("#save-colors").onclick = async () => {
    const colors = {}; document.querySelectorAll("#color-form [data-cat]").forEach((i) => { colors[i.dataset.cat] = i.value; });
    CAT_COLORS = (await api("/api/cat-colors", { method: "PUT", body: { colors } })).colors;
    if (calendar) calendar.refetchEvents(); toast("颜色已保存");
  };
  $("#reset-colors").onclick = async () => {
    CAT_COLORS = (await api("/api/cat-colors", { method: "PUT", body: { colors: {} } })).colors;
    if (calendar) calendar.refetchEvents(); loadSettings(); toast("已恢复默认颜色");
  };
  $("#tier0").value = set.tiers.tier0_cities.join("\n");
  $("#default-tier").value = set.tiers.default_tier;
  $("#pref-tiers").value = Object.entries(set.tiers.prefecture_tiers).map(([k, v]) => `${k}=${v}`).join("\n");
  $("#crawl-hours").value = set.schedule.crawl_hours.join(",");
  $("#digest-hours").value = set.schedule.digest_hours.join(",");

  $("#deleted-list").innerHTML = deleted.map((e) => `<div class="item"><span class="small">${esc(e.subject)} · ${esc(e.summary_zh || e.title_ja)}</span>
    <button class="small secondary" data-restore="${e.id}">恢复</button></div>`).join("") || '<p class="muted small">没有</p>';
  $("#deleted-list").querySelectorAll("[data-restore]").forEach((b) => b.onclick = async () => {
    await api(`/api/events/${b.dataset.restore}`, { method: "PATCH", body: { status: "active" } }); loadSettings();
  });
}
$("#save-tiers").addEventListener("click", async () => {
  const prefecture_tiers = {};
  for (const line of $("#pref-tiers").value.split("\n")) {
    const [k, v] = line.split("="); if (k && v !== undefined && !isNaN(+v)) prefecture_tiers[k.trim()] = +v;
  }
  const tiers = { tier0_cities: $("#tier0").value.split("\n").map((x) => x.trim()).filter(Boolean), prefecture_tiers, default_tier: +$("#default-tier").value };
  await api("/api/settings", { method: "PUT", body: { tiers } }); toast("已保存，已有活动的等级已重新计算");
});
$("#save-schedule").addEventListener("click", async () => {
  const hrs = (s) => s.split(/[,，]/).map((x) => parseInt(x, 10)).filter((n) => n >= 0 && n < 24);
  await api("/api/settings", { method: "PUT", body: { schedule: { crawl_hours: hrs($("#crawl-hours").value), digest_hours: hrs($("#digest-hours").value) } } });
  toast("已保存"); loadSettings();
});
$("#btn-crawl").addEventListener("click", async () => { const r = await api("/api/run/crawl", { method: "POST" }); toast(r.message, 4000); });
$("#btn-testmail").addEventListener("click", async () => { try { await api("/api/test-mail", { method: "POST" }); toast("测试邮件已发送"); } catch (e) { toast(e.message, 5000); } });
$("#btn-preview").addEventListener("click", async () => {
  const r = await api("/api/digest-preview");
  $("#preview-box").innerHTML = r.count ? r.html : '<p class="muted">目前没有新内容，下一封汇总不会发送。</p>';
});

/* ---------------- boot ---------------- */
async function checkAlerts() {
  try {
    const st = await api("/api/status");
    const bar = $("#alert-bar");
    bar.classList.toggle("hidden", !st.alerts.length);
    bar.innerHTML = st.alerts.map((a) => `⚠️ ${esc(a.message)}`).join("<br>");
  } catch (_) { /* ignore */ }
}
async function boot() {
  if (STATIC) document.body.classList.add("static");
  try { await api("/api/subjects"); } catch (_) { return; }
  if (STATIC) $("#static-note").textContent = `公开只读版 · 数据更新于 ${staticData.generated_at.slice(0, 16).replace("T", " ")}`;
  $("#login").classList.add("hidden"); $("#app").classList.remove("hidden");
  await refreshSubjectOptions();
  const onCal = !location.hash || location.hash === "#calendar";
  if (onCal) await playIntro();
  if (onCal) { unfoldPending = true; document.body.classList.add("pre-unfold");
    setTimeout(() => { if (unfoldPending) { unfoldPending = false; unfoldMonth(); } }, 2500); }  // slow data: play anyway
  route(); checkAlerts();
}
document.addEventListener("touchstart", () => {}, { passive: true });  // lets :active styles show on iOS
if ("serviceWorker" in navigator && !STATIC) navigator.serviceWorker.register("/sw.js");
boot();

/* the logo restarts the app: fresh data and the opening animation again */
$("#logo").addEventListener("click", (ev) => {
  ev.preventDefault();
  sessionStorage.removeItem("introSeen");
  location.href = location.pathname + "#calendar";
  location.reload();
});

// settings: pause / resume all X requests
document.addEventListener("click", async (e) => {
  const b = e.target.closest && e.target.closest("#x-pause");
  if (!b) return;
  b.disabled = true;
  const st = await api("/api/status");
  await api("/api/x-pause", { method: "PUT", body: { paused: !st.x_paused } });
  toast(st.x_paused ? "已恢复 X 抓取" : "已暂停 X 抓取");
  loadSettings();
});

// ♥ 非常喜欢
document.addEventListener("click", async (e) => {
  const b = e.target.closest && e.target.closest("[data-fav]");
  if (!b) return;
  e.preventDefault(); e.stopPropagation();
  const on = !b.classList.contains("on");
  await api(`/api/subjects/${b.dataset.fav}`, { method: "PATCH", body: { fav: on } });
  b.classList.toggle("on", on); b.textContent = on ? "♥" : "♡";
  toast(on ? "已标为非常喜欢" : "已取消非常喜欢");
});
