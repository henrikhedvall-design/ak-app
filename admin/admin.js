// Åk Admin: granskningskö, ärenden, användare. Allt går via serverfunktionen "admin".
(function () {
  const cfg = window.AK_CONFIG || {};
  const demo = !cfg.url || !cfg.anonKey;
  const sb = demo ? null : window.supabase.createClient(cfg.url, cfg.anonKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
  });
  const root = document.getElementById("app");
  const state = { me: null, queue: [], queueFilter: "all", users: [], resorts: [], userFilter: "all", userQuery: "", userResort: "" };

  // MARK: Hjälp

  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const initials = (name) => String(name || "").split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]).join("").toUpperCase();
  const months = ["jan", "feb", "mar", "apr", "maj", "jun", "jul", "aug", "sep", "okt", "nov", "dec"];
  const weekdays = ["sön", "mån", "tis", "ons", "tors", "fre", "lör"];
  const pad = (n) => String(n).padStart(2, "0");
  const time = (iso) => { const d = new Date(iso); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
  const day = (iso) => { const d = new Date(iso); return `${d.getDate()} ${months[d.getMonth()]}`; };
  const longDay = (iso) => { const d = new Date(iso); return `${weekdays[d.getDay()]} ${d.getDate()} ${months[d.getMonth()]}`; };
  const isToday = (iso) => new Date(iso).toDateString() === new Date().toDateString();
  const isYesterday = (iso) => new Date(iso).toDateString() === new Date(Date.now() - 86400000).toDateString();
  const lastActive = (iso) => !iso ? "–" : isToday(iso) ? `i dag ${time(iso)}` : isYesterday(iso) ? "i går" : day(iso);
  const waited = (iso) => {
    const s = (Date.now() - new Date(iso).getTime()) / 1000;
    if (s < 3600) return `${Math.max(1, Math.round(s / 60))} min`;
    if (s < 86400) return `${Math.round(s / 3600)} h`;
    return `${Math.round(s / 86400)} d`;
  };
  const sinceText = (iso) => {
    const [n, unit] = waited(iso).split(" ");
    const word = unit === "h" ? (n === "1" ? "timme" : "timmar") : unit === "d" ? (n === "1" ? "dag" : "dagar") : "min";
    return `för ${n} ${word} sedan`;
  };
  const avatar = (name, url, cls = "") => `<span class="avatar ${cls}">${url ? `<img src="${esc(url)}" alt="">` : esc(initials(name))}</span>`;
  const catClass = (c) => (c ? `c-${c}` : "");
  const suspended = (u) => u.suspended_until && new Date(u.suspended_until) > new Date();
  const forever = (iso) => new Date(iso).getFullYear() > 9000;
  const lower = (s) => s.charAt(0).toLowerCase() + s.slice(1);
  const dot = (s) => (/[.!?]$/.test(s) ? s : s + ".");
  const num = (v, decimals) => Number(v).toFixed(decimals).replace(".", ",");

  const statusTag = {
    under_review: ["review", "Granskas"],
    stopped: ["stopped", "Stoppad"],
    hidden: ["hidden", "Dold"],
    visible: ["visible", "Syns"],
    approved: ["approved", "Godkänd"],
    rejected: ["rejected", "Avvisad"],
    removed: ["rejected", "Borttagen"],
  };
  const tag = (status) => { const [c, t] = statusTag[status] || ["neutral", status]; return `<span class="tag dot ${c}">${esc(t)}</span>`; };

  const icons = {
    ok: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
    no: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    play: '<svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>',
  };

  function toast(text) {
    const t = document.createElement("div");
    t.className = "toast";
    t.textContent = text;
    document.body.appendChild(t);
    setTimeout(() => t.remove(), 2400);
  }

  async function api(action, body = {}) {
    if (demo) return window.AK_DEMO(action, body);
    const { data, error } = await sb.functions.invoke("admin", { body: { action, ...body } });
    if (error) {
      let message = error.message;
      try { message = (await error.context.json()).error || message; } catch (_) { /* inget */ }
      throw new Error(message);
    }
    return data;
  }

  // MARK: Inloggning

  function renderLogin(message) {
    let email = "";
    const draw = () => {
      root.innerHTML = `
        <div class="login-page">
          <div class="login-card">
            <div class="logo"><span class="sticker">Åk!</span><span class="logo-text">Admin</span></div>
            <p>Logga in för att granska rekord och rapporter.</p>
            <form id="login-form" class="login-form" method="post" action="#" autocomplete="on">
              <input class="field" id="email" name="email" type="email" inputmode="email" autocomplete="username" autocapitalize="none" spellcheck="false" placeholder="E-postadress" aria-label="E-postadress" required value="${esc(email)}">
              <input class="field" id="password" name="password" type="password" autocomplete="current-password" placeholder="Lösenord" aria-label="Lösenord" required>
              <button class="btn btn-lime btn-block" id="send" type="submit">Logga in</button>
            </form>
            ${message ? `<p class="error">${esc(message)}</p>` : ""}
            <p class="small">Bara godkända admins kommer in. Admins läggs till i Supabase under Authentication > Users.</p>
          </div>
        </div>`;
      const input = document.getElementById("email");
      const pw = document.getElementById("password");
      if (email) pw.focus();
      const send = async (e) => {
        if (e) e.preventDefault();
        email = input.value.trim();
        if (demo) return start();
        if (!email || !pw.value) return;
        document.getElementById("send").disabled = true;
        const { error } = await sb.auth.signInWithPassword({ email, password: pw.value });
        if (error) { message = "Fel e-postadress eller lösenord."; draw(); return; }
        // Ladda om sidan efter lyckad inloggning (sessionen ligger kvar). Safari erbjuder att spara
        // lösenordet när formuläret skickas och sidan byts, inte när bara innehållet ritas om.
        location.replace(location.pathname + location.hash);
      };
      // Ett riktigt formulär med submit gör att lösenordshanteraren kan fylla i och erbjuda att spara.
      document.getElementById("login-form").addEventListener("submit", send);
    };
    draw();
  }

  async function start() {
    if (!demo) {
      const { data } = await sb.auth.getSession();
      if (!data.session) return renderLogin();
    }
    try {
      state.me = await api("me");
    } catch (e) {
      if (!demo) await sb.auth.signOut();
      return renderLogin(e.message || "Bara godkända admins kommer in.");
    }
    route();
  }

  async function signOut() {
    if (!demo) await sb.auth.signOut();
    state.me = null;
    location.hash = "";
    renderLogin();
  }

  // MARK: Ram

  function shell(active, content) {
    const me = state.me || {};
    root.innerHTML = `
      <div class="shell">
        <aside class="sidebar">
          <div class="logo"><span class="sticker">Åk!</span><span class="logo-text">Admin</span></div>
          <nav class="nav">
            <a href="#/" class="${active === "queue" ? "on" : ""}">Granskningskö <span class="count" data-n="${me.queue ?? 0}">${me.queue ?? 0}</span></a>
            <a href="#/anvandare" class="${active === "users" ? "on" : ""}">Användare</a>
          </nav>
          <div class="me" id="me">
            <button class="me-toggle" id="me-toggle" aria-label="Konto">${avatar(me.name, null)}</button>
            <div class="me-menu">
              <div class="who"><div>${esc(me.name || "")}</div><div>Admin</div></div>
              <button class="btn" id="signout">Logga ut</button>
            </div>
          </div>
        </aside>
        <main class="main">${demo ? '<div class="demo-banner">Exempeldata. Fyll i adressen och nyckeln i <b>admin/config.js</b> för att koppla adminsidan till servern.</div>' : ""}${content}</main>
      </div>`;
    document.getElementById("signout").onclick = signOut;
    const meBox = document.getElementById("me");
    document.getElementById("me-toggle").onclick = (e) => { e.stopPropagation(); meBox.classList.toggle("open"); };
    document.addEventListener("click", (e) => { if (!meBox.contains(e.target)) meBox.classList.remove("open"); });
  }

  function loading(active) { shell(active, '<div class="loading">Hämtar …</div>'); }

  async function refreshCount() {
    try { state.me = await api("me"); } catch (_) { /* behåll */ }
  }

  // MARK: Granskningskö

  // Äldre väntande rekord från samma åkare i samma gren döljs i kön och godkänns med det senaste.
  const olderText = (n) => n ? `+${n} äldre godkänns med` : "";

  async function renderQueue() {
    loading("queue");
    const { rows } = await api("queue");
    state.queue = rows;
    state.me.queue = rows.length;
    drawQueue();
  }

  function drawQueue() {
    const rows = state.queue;
    const records = rows.filter((r) => r.type === "record");
    const reports = rows.filter((r) => r.type === "report");
    const sums = rows.filter((r) => r.type === "sum");
    const shown = state.queueFilter === "record" ? records : state.queueFilter === "report" ? reports : state.queueFilter === "sum" ? sums : rows;
    const chip = (id, label, n) => `<button class="chip ${state.queueFilter === id ? "on" : ""}" data-filter="${id}">${label} <span class="n">${n}</span></button>`;
    shell("queue", `
      <h1 class="page display">Granskningskö</h1>
      <p class="sub">${rows.length === 0 ? "Inga ärenden väntar." : `${rows.length} ${rows.length === 1 ? "ärende väntar" : "ärenden väntar"}: nya rekord på topp 3, inlägg som har rapporterats och summor som ser orimliga ut`}</p>
      <div class="chips">${chip("all", "Alla", rows.length)}${chip("record", "Rekord", records.length)}${chip("report", "Rapporterat", reports.length)}${chip("sum", "Summor", sums.length)}</div>
      <div class="table-card"><div class="table-wrap">
        ${shown.length === 0 ? '<div class="empty">Tomt här. Bra jobbat!</div>' : `
        <table class="stack queue-table">
          <thead><tr><th>Typ</th><th>Användare</th><th>Värde</th><th>Signal</th><th>Status</th><th>Väntat</th><th></th></tr></thead>
          <tbody>${shown.map((r) => `
            <tr class="clickable" data-key="${esc(r.key)}">
              <td><span class="tag ${r.type}">${r.type === "record" ? "Rekord" : r.type === "sum" ? "Summa" : "Rapporterat"}</span></td>
              <td><div class="cell-user">${avatar(r.name)}${esc(r.name)}</div></td>
              <td><div class="value">${esc(r.value)}</div>${r.board ? `<div class="board ${catClass(r.category)}">${esc(r.board)}</div>` : ""}</td>
              <td><div class="signal">${esc(r.signal)}</div><div class="muted">${esc([r.place, r.type === "sum" ? longDay(r.time).toLowerCase() : time(r.time), olderText(r.older)].filter(Boolean).join(" · "))}</div></td>
              <td>${tag(r.status)}</td>
              <td class="muted">${waited(r.since)}</td>
              <td><div class="actions">
                <button class="icon-btn ok" data-ok="${esc(r.key)}" title="${r.type === "report" ? "Inget fel" : "Godkänn"}">${icons.ok}</button>
                <button class="icon-btn no" data-no="${esc(r.key)}" title="${r.type === "report" ? "Ta bort" : "Avvisa"}">${icons.no}</button>
                <a class="btn btn-outline btn-small" href="#/arende/${esc(r.key)}">Öppna</a>
              </div></td>
            </tr>`).join("")}
          </tbody>
        </table>`}
      </div></div>`);

    root.querySelectorAll("[data-filter]").forEach((b) => (b.onclick = () => { state.queueFilter = b.dataset.filter; drawQueue(); }));
    root.querySelectorAll("tr[data-key]").forEach((tr) => (tr.onclick = (e) => {
      if (e.target.closest("button, a")) return;
      location.hash = `#/arende/${tr.dataset.key}`;
    }));
    root.querySelectorAll("[data-ok]").forEach((b) => (b.onclick = () => quickDecision(b.dataset.ok, true, b)));
    root.querySelectorAll("[data-no]").forEach((b) => (b.onclick = () => quickDecision(b.dataset.no, false, b)));
  }

  // Feedback i kön (4 dec): knappen snurrar medan servern jobbar, sedan blir raden grön (eller röd)
  // med bock och text och glider bort.
  const queueRow = (key) => root.querySelector(`tr[data-key="${CSS.escape(key)}"]`);
  function setBusy(btn, on) {
    if (!btn) return;
    btn.classList.toggle("busy", on);
    btn.closest(".actions, .decision")?.querySelectorAll("button").forEach((b) => (b.disabled = on));
  }
  const pause = (ms) => new Promise((r) => setTimeout(r, ms));
  async function slideOut(key, ok, text) {
    const tr = queueRow(key);
    if (!tr) return;
    tr.classList.add("done", ok ? "ok" : "no");
    const cell = tr.querySelector(".actions");
    if (cell) cell.innerHTML = `<span class="done-label">${ok ? icons.ok : icons.no}${esc(text)}</span>`;
    await pause(650);
    tr.classList.add("leaving");
    await pause(300);
  }

  async function quickDecision(key, ok, btn) {
    const row = state.queue.find((r) => r.key === key);
    if (!row || btn?.classList.contains("busy")) return;
    setBusy(btn, true);
    try {
      if (row.type === "sum") {
        const id = key.slice(2);
        if (ok) { await api("approve_sum", { day_id: id }); await slideOut(key, true, "Godkänt"); }
        else { setBusy(btn, false); return rejectSumDialog({ id, value: row.value, board: row.board, place: row.place, time: row.time, user: row.name }, async () => { await slideOut(key, false, "Avvisat"); await afterDecision(key)(); }); }
      } else if (row.type === "record") {
        const id = key.slice(2);
        if (ok) { await api("approve", { event_id: id }); await slideOut(key, true, "Godkänt"); }
        else { setBusy(btn, false); return rejectDialog({ id, title: `${row.board} ${row.value}`, category: row.category, value: row.value, place: row.place, user: row.name }, async () => { await slideOut(key, false, "Avvisat"); await afterDecision(key)(); }); }
      } else {
        const [, kind, id] = key.split("/");
        if (ok) { await api("keep", { key }); await slideOut(key, true, "Inget fel"); }
        else if (kind === "media") { await api("remove_media", { media_id: id }); await slideOut(key, false, "Borttaget"); }
        else if (kind === "avatar") { await api("remove_avatar", { user_id: id }); await slideOut(key, false, "Borttagen"); }
        else if (kind === "user") { setBusy(btn, false); location.hash = `#/arende/${key}`; return; }
        else if (kind === "day") { setBusy(btn, false); return rejectSumDialog({ id, value: row.value, board: "Fallhöjd", place: row.place, time: row.time, user: row.name }, async () => { await slideOut(key, false, "Avvisat"); await afterDecision(key)(); }); }
        else { setBusy(btn, false); return rejectDialog({ id, title: row.value, category: row.category, value: row.value, place: row.place, user: row.name }, async () => { await slideOut(key, false, "Borttaget"); await afterDecision(key)(); }); }
      }
      await afterDecision(key)();
    } catch (e) { setBusy(btn, false); toast(e.message); }
  }

  const afterDecision = (key) => async () => {
    state.queue = state.queue.filter((r) => r.key !== key);
    state.me.queue = Math.max(0, (state.me.queue || 1) - 1);
    if (location.hash.startsWith("#/arende/")) {
      const next = state.queue[0];
      location.hash = next ? `#/arende/${next.key}` : "#/";
    } else drawQueue();
  };

  // MARK: Ärende

  // Dagens grenar: Fallhöjd (dagens summa) och dagens bästa åk i varje gren, för att växla mellan dem.
  function dayTabsRow(day, on) {
    if (!Array.isArray(day) || day.length < 2) return "";
    return `
      <div class="day-tabs">${day.map((d) => `<a class="day-tab${on(d) ? " on" : ""}" href="${d.day_id ? `#/summa/${esc(d.day_id)}` : `#/ak/${esc(d.id)}`}"><span class="ttl">${esc(d.board)}</span><b>${esc(d.text)}</b></a>`).join("")}</div>`;
  }

  // fromUser: åket öppnat från användarens sida (Senaste dagar), inte från granskningskön.
  async function renderCase(key, fromUser = false) {
    const nav = fromUser ? "users" : "queue";
    loading(nav);
    if (!state.queue.length) { try { state.queue = (await api("queue")).rows; } catch (_) { /* inget */ } }
    let c;
    try { c = await api("case", { key }); } catch (e) {
      shell(nav, `<div class="crumbs">${fromUser ? '<a href="#/anvandare">‹ Användare</a>' : '<a href="#/">‹ Granskningskö</a>'}</div><div class="card empty">${esc(e.message)}</div>`);
      return;
    }
    if (c.sum) return drawSumCase(key, c, fromUser);
    const e = c.event, u = c.user, r = c.report;
    const idx = state.queue.findIndex((q) => q.key === key);
    const next = fromUser ? null : state.queue[idx + 1] || state.queue.find((q) => q.key !== key);
    const caseNo = r ? r.case_no : e?.case_no;
    const queueRow = state.queue.find((q) => q.key === key);
    const title = r && r.kind === "avatar" ? "Profilbild" : r && r.kind === "user" ? "Konto" : r && r.kind === "media" ? `${c.media[0]?.kind === "photo" ? "Foto" : "Video"}${e ? ` · ${e.title}` : ""}` : e?.title;
    const status = queueRow?.status || e?.status;
    const signal = queueRow?.signal || e?.signal;
    const media = c.media[0];

    const valueCard = e ? `
      <div class="card value-card ${e.category}">
        <div class="label ${catClass(e.category)}">${esc({ speed: "Fart", jump: "Lufttid", rotation: "Rotation" }[e.category] || e.board)}</div>
        <div><span class="big">${esc(e.value_text.replace(/ (s|km\/h)$/, ""))}</span><span class="big-unit ${catClass(e.category)}">${esc((e.value_text.match(/ (s|km\/h)$/) || ["", ""])[1])}</span></div>
        ${e.category === "jump" ? `<div class="est">${esc(estimate(e))}</div>` : ""}
        <div class="line">${esc([firstLine(e), e.previous_pb ? `${firstName(u?.name)}s PB före detta: ${e.previous_pb}` : `Första åket i kategorin`, e.under_18 ? "Under 18 när åket kördes: syns inte på fartlistan" : null].filter(Boolean).join(" · "))}</div>
        ${e.checks.length ? `<div class="check ${e.checks.every((x) => x.ok) ? "ok" : "warn"}">${esc(e.checks_summary)} ${e.checks.filter((x) => !x.ok).map((x) => esc(x.text)).join(". ")}${e.status === "under_review" && e.checks.slice(0, 4).every((x) => x.ok) ? ", därför granskas det." : ""}</div>` : '<div class="check none">Inlagt direkt, inte fuskkontrollerat</div>'}
        <ul class="checks">${e.checks.map((x) => `<li class="${x.ok ? "" : "bad"}">${esc(x.name)}: ${esc(x.text)}</li>`).join("")}</ul>
      </div>` : "";

    const mapCard = e && e.lat != null ? `
      <div class="card map-card"><div class="label">Karta<button class="map-size" id="map-size" type="button">Större karta</button></div><div class="map" id="map"></div>
      <div class="map-note">${esc(`${e.title} i ${e.resort_name} kl ${time(e.time)}. Kartan visar hela skiddagen.${e.day_drop_m != null ? ` Dagens fallhöjd ${Math.round(e.day_drop_m).toLocaleString("sv-SE")} m.` : ""}`)}</div></div>` : "";

    const gCard = e && e.g_trace && e.g_trace.length > 4 ? `
      <div class="card span2 g-card"><div class="label">G-kraft under hoppet</div><div class="g-chart" id="g-chart"></div>
      <div class="g-foot"><span>Upphopp</span><span class="c-jump">Lufttid ${esc(num(e.airtime || 0, 2))} s</span><span id="g-landing">Landning ${esc(num(e.landing_g ?? Math.max(...e.g_trace), 1))} g</span></div></div>` : "";

    const mediaCard = media ? `
      <div class="card ${e ? "span2" : ""}"><div class="label">${media.kind === "video" ? "Video från åket" : "Foto från åket"}</div>
        <div class="media-box">${media.url ? (media.kind === "video" ? `<video src="${esc(media.url)}" ${media.poster ? `poster="${esc(media.poster)}"` : ""} controls playsinline></video>` : `<img src="${esc(media.url)}" alt="">`) : `<span style="width:56px;height:56px;border-radius:50%;background:#fff;color:#0B1533;display:grid;place-items:center">${icons.play}</span>`}</div>
        <div class="media-foot"><span>${media.duration ? `${Math.floor(media.duration / 60)}:${pad(Math.round(media.duration % 60))} · ` : ""}uppladdad ${time(media.created_at)}</span>
        ${media.filter_status === "flagged" ? `<span class="tag dot rejected">Bildfilter: ${esc(media.filter_label || "flaggad")}${media.filter_score ? ` ${Math.round(media.filter_score * 100)} %` : ""}</span>` : media.filter_status === "ok" ? '<span class="tag dot approved">Bildfilter ok</span>' : '<span class="tag dot private">Bildfilter av</span>'}</div>
      </div>` : "";

    const avatarCard = r && r.kind === "avatar" ? `<div class="card"><div class="label">Profilbild</div>${avatar(u?.name, u?.avatar, "xl")}</div>`
      // 1.1: ett konto rapporterat från profilen (falskt namn, fusk, annat). Öppna användaren för att se allt.
      : r && r.kind === "user" ? `<div class="card"><div class="label">Rapporterat konto</div>${avatar(u?.name, u?.avatar, "xl")}<p><a href="#/anvandare/${esc(u?.id)}">Öppna ${esc(u?.name || "användaren")}</a></p></div>` : "";

    const reportsCard = r ? `
      <div class="card ${e ? "span2" : ""}"><div class="label">Rapporter</div>
        <ul class="report-list">${r.items.map((x) => `<li><b>${esc(x.by)}</b>: ${esc(x.reason)} <small>· ${day(x.created_at)} ${time(x.created_at)}</small></li>`).join("")}</ul>
      </div>` : "";

    let decision;
    if (fromUser && e && !r && ["approved", "rejected", "removed"].includes(e.status)) {
      // Redan avgjort: godkända åk kan tas bort från topplistan, avvisade är klara.
      decision = `
        ${e.status === "approved" ? '<button class="btn btn-red-soft big-btn" id="remove-record">Ta bort från topplistan</button>' : `<div class="muted">${e.status === "rejected" ? "Åket är avvisat." : "Åket är borttaget från topplistan."}${e.decision_reason ? ` Skäl: ${esc(e.decision_reason)}` : ""}</div>`}
        <hr>
        ${media && media.kind === "video" ? '<button class="btn btn-outline" id="remove-media">Ta bort video</button>' : media ? '<button class="btn btn-outline" id="remove-media">Ta bort foto</button>' : ""}
        <button class="btn btn-red-soft" id="suspend">Stäng av användare</button>`;
    } else if (!r || r.kind === "event") {
      decision = `
        <button class="btn btn-green" id="approve">Godkänn</button>
        <button class="btn btn-red-soft big-btn" id="reject">Avvisa</button>
        <hr>
        ${media && media.kind === "video" ? '<button class="btn btn-outline" id="remove-media">Ta bort video</button>' : media ? '<button class="btn btn-outline" id="remove-media">Ta bort foto</button>' : ""}
        <button class="btn btn-red-soft" id="suspend">Stäng av användare</button>`;
    } else if (r.kind === "user") {
      decision = `
        <button class="btn btn-green" id="keep">Inget fel</button>
        <hr>
        <button class="btn btn-red-soft" id="suspend">Stäng av användare</button>`;
    } else {
      decision = `
        <button class="btn btn-green" id="keep">Inget fel, visa igen</button>
        <button class="btn btn-red-soft big-btn" id="${r.kind === "avatar" ? "remove-avatar" : "remove-media"}">${r.kind === "avatar" ? "Ta bort profilbild" : media?.kind === "photo" ? "Ta bort foto" : "Ta bort video"}</button>
        <hr>
        <button class="btn btn-red-soft" id="suspend">Stäng av användare</button>`;
    }

    // Dagens bästa i varje gren: växla mellan dem utan att gå tillbaka till användaren.
    const dayTabs = fromUser && e ? dayTabsRow(e.day, (d) => d.id === e.id) : "";

    const crumbs = fromUser
      ? `<a href="#/anvandare">‹ Användare</a><span>/</span><a href="#/anvandare/${esc(u?.id)}">${esc(u?.name || "")}</a><span>/</span><span>${esc(e ? `${e.board} ${e.value_text}` : "Åk")}</span>`
      : `<a href="#/">‹ Granskningskö</a><span>/</span><span>Ärende #${esc(caseNo)}</span>`;
    shell(nav, `
      <div class="crumbs">${crumbs}<span class="spacer"></span>
        ${next ? `<a class="btn btn-outline btn-small" href="#/arende/${esc(next.key)}">Nästa ›</a>` : ""}</div>
      <div class="case-head"><h1 class="display">${esc(title)}</h1>${status ? tag(status) : ""}${signal ? `<span class="tag neutral">${esc(signal)}</span>` : ""}${queueRow?.older ? `<span class="tag neutral">${esc(olderText(queueRow.older))}</span>` : ""}</div>
      <div class="case-meta">${avatar(u?.name, u?.avatar)}<strong><a href="#/anvandare/${esc(u?.id)}" style="color:inherit">${esc(u?.name || "")}</a></strong>
        ${e ? `<span class="meta-sep">·</span><span class="meta-text">${esc(e.resort_name)} · ${longDay(e.time)} ${time(e.time)} · inskickat ${sinceText(e.created_at)}</span>` : ""}</div>
      ${dayTabs}
      <div class="case-grid">
        ${valueCard}${mapCard}${gCard}${avatarCard}
        <div class="case-side">
          <div class="card"><div class="label">Beslut</div><div class="decision">${decision}</div></div>
          ${u ? `<div class="card"><div class="label">Användare</div>
            <div class="user-mini">${avatar(u.name, u.avatar, "lg")}<div><div class="name">${esc(u.name)}</div><div class="muted">Medlem sedan ${day(u.created_at)} · ${u.age} år${suspended(u) ? " · avstängd" : ""}</div></div></div>
            <div class="stats"><div class="stat"><b>${u.runs}</b><span>åk</span></div><div class="stat"><b>${u.records}</b><span>rekord</span></div><div class="stat red"><b>${u.rejected}</b><span>avvisad</span></div></div>
          </div>` : ""}
        </div>
        ${mediaCard}${reportsCard}
      </div>`);

    if (e && e.lat != null) drawMap(e);
    if (gCard) drawG(e);
    const done = fromUser ? async () => { await refreshCount(); renderCase(key, true); } : afterDecision(key);
    const bind = (id, fn) => { const el = document.getElementById(id); if (el) el.onclick = fn; };
    bind("approve", async (ev) => {
      const btn = ev.currentTarget;
      setBusy(btn, true);
      try {
        await api("approve", { event_id: e.id });
        btn.classList.remove("busy"); btn.classList.add("done-btn"); btn.innerHTML = `${icons.ok}Godkänt`;
        await pause(700); await done();
      } catch (err) { setBusy(btn, false); toast(err.message); }
    });
    bind("reject", () => rejectDialog({ id: e.id, title: e.title, category: e.category, value: e.value_text, place: e.resort_name, user: u?.name }, done));
    bind("keep", async () => {
      try { await api("keep", { key }); toast("Inget fel, syns igen"); await done(); } catch (err) { toast(err.message); }
    });
    bind("remove-media", () => confirmDialog({
      title: media?.kind === "photo" ? "Ta bort fotot?" : "Ta bort videon?",
      text: `${firstName(u?.name)} får en notis om att den tagits bort. Själva åket ligger kvar.`,
      confirm: "Ta bort",
      action: async () => { await api("remove_media", { media_id: media.id }); toast("Borttaget"); if (r) await done(); else renderCase(key, fromUser); },
    }));
    bind("remove-avatar", () => confirmDialog({
      title: "Ta bort profilbilden?",
      text: `${firstName(u?.name)} får en notis och kan välja en ny bild.`,
      confirm: "Ta bort",
      action: async () => { await api("remove_avatar", { user_id: u.id }); toast("Profilbilden borttagen"); await done(); },
    }));
    bind("remove-record", () => removeRecordDialog(u, [{ id: e.id, text: e.value_text, category: e.category, resort: e.resort_name }], done));
    bind("suspend", () => suspendDialog(u, () => renderCase(key, fromUser)));
  }

  // MARK: Summa (kön Summor, Figma Admin "1.1 · Granskningskö med summor")

  // Dagens summa: värdet, höjdkurvan med åken, kartan med turerna streckade, åken och turerna med steg.
  function drawSumCase(key, c, fromUser) {
    const d = c.sum, u = c.user, r = c.report;
    const nav = fromUser ? "users" : "queue";
    const idx = state.queue.findIndex((q) => q.key === key);
    const next = fromUser ? null : state.queue[idx + 1] || state.queue.find((q) => q.key !== key);
    const m = (v) => (v == null ? "–" : `${Math.round(v).toLocaleString("sv-SE")} m`);
    const avg = d.run_s > 0 ? `${num(d.run_m / d.run_s * 3.6, 1)} km/h` : "–";
    const statusText = d.status;
    const runs = (d.runs || []).slice(0, 12);
    const tours = d.tours || [];
    const valueCard = `
      <div class="card value-card fallhojd">
        <div class="label c-fallhojd">${esc(d.value.board)}</div>
        <div><span class="big">${esc(d.value.value.replace(/ (m|km\/h|s|varv)$/, ""))}</span><span class="big-unit c-fallhojd">${esc((d.value.value.match(/ (m|km\/h|s|varv)$/) || ["", ""])[1])}</span></div>
        <div class="line">${esc([`Fallhöjd ner ${m(d.fall_ner)}`, `upp ${m(d.fall_upp)}`, `${d.runs?.length ?? 0} åk`, `${num((d.run_m || 0) / 1000, 1)} km åkt`, `snitt ${avg}`].join(" · "))}</div>
        ${d.signal ? `<div class="check warn">${esc(d.signal)}, därför granskas summan.</div>` : ""}
      </div>`;
    const curveCard = d.curve && Array.isArray(d.curve.alt) && d.curve.alt.length > 2 ? `
      <div class="card span2"><div class="label">Höjd under dagen</div><div class="g-chart" id="alt-chart"></div>
      <div class="g-foot"><span>${esc(time(d.curve.start))}</span><span class="c-fallhojd">Högsta åket ${esc(m(d.highest_run))}</span><span>${esc(time(new Date(Date.parse(d.curve.start) + (d.curve.alt.length - 1) * (d.curve.step || 60) * 1000).toISOString()))}</span></div></div>` : "";
    const mapCard = Array.isArray(d.track) && d.track.length > 1 ? `
      <div class="card map-card"><div class="label">Karta<button class="map-size" id="map-size" type="button">Större karta</button></div><div class="map" id="map"></div>
      <div class="map-note">Hela skiddagen. Turerna i egen kraft är streckade.</div></div>` : "";
    const runsCard = `
      <div class="card"><div class="label">Åk efter fallhöjd</div>
        ${runs.length ? `<ul class="report-list">${runs.map((x) => `<li><b>${esc(m(x.drop))}</b> · ${esc(time(x.time))}${x.meters ? ` · ${esc(num(x.meters / 1000, 1))} km` : ""} · ${Math.round(x.seconds / 60)} min</li>`).join("")}</ul>` : '<div class="muted">Inga åk med höjd.</div>'}
      </div>`;
    const toursCard = tours.length ? `
      <div class="card"><div class="label">Turer i egen kraft</div>
        <ul class="report-list">${tours.map((x) => `<li><b>${esc(m(x.gain))}</b> · ${esc(time(x.time))} · ${Math.round(x.seconds / 60)} min${x.steps != null ? ` · ${x.steps.toLocaleString("sv-SE")} steg` : ""}</li>`).join("")}</ul>
      </div>` : "";
    const reportsCard = r ? `
      <div class="card"><div class="label">Rapporter</div>
        <ul class="report-list">${r.items.map((x) => `<li><b>${esc(x.by)}</b>: ${esc(x.reason)} <small>· ${day(x.created_at)} ${time(x.created_at)}</small></li>`).join("")}</ul>
      </div>` : "";
    const decision = d.status === "under_review" || r ? `
        ${r ? '<button class="btn btn-green" id="keep">Inget fel</button>' : '<button class="btn btn-green" id="approve">Godkänn</button>'}
        <button class="btn btn-red-soft big-btn" id="reject">Avvisa</button>
        <hr><button class="btn btn-red-soft" id="suspend">Stäng av användare</button>` : `
        <div class="muted">${d.status === "rejected" ? "Summan är avvisad." : "Summan är godkänd."}${d.decision_reason ? ` Skäl: ${esc(d.decision_reason)}` : ""}</div>
        <hr><button class="btn btn-red-soft" id="suspend">Stäng av användare</button>`;
    const crumbs = fromUser
      ? `<a href="#/anvandare">‹ Användare</a><span>/</span><a href="#/anvandare/${esc(u?.id)}">${esc(u?.name || "")}</a><span>/</span><span>Fallhöjd</span>`
      : `<a href="#/">‹ Granskningskö</a><span>/</span><span>${r ? `Ärende #${esc(r.case_no)}` : "Summa"}</span>`;
    shell(nav, `
      <div class="crumbs">${crumbs}<span class="spacer"></span>
        ${next ? `<a class="btn btn-outline btn-small" href="#/arende/${esc(next.key)}">Nästa ›</a>` : ""}</div>
      <div class="case-head"><h1 class="display">${r ? "Fallhöjdsinlägg" : "Dagens summa"}</h1>${tag(statusText)}${d.signal ? `<span class="tag neutral">${esc(d.signal)}</span>` : ""}</div>
      <div class="case-meta">${avatar(u?.name, u?.avatar)}<strong><a href="#/anvandare/${esc(u?.id)}" style="color:inherit">${esc(u?.name || "")}</a></strong>
        <span class="meta-sep">·</span><span class="meta-text">${esc(d.resort_name)} · ${longDay(d.date)}</span></div>
      ${fromUser ? dayTabsRow(d.day, (x) => !!x.day_id) : ""}
      <div class="case-grid">
        ${valueCard}${mapCard}${curveCard}
        <div class="case-side">
          <div class="card"><div class="label">Beslut</div><div class="decision">${decision}</div></div>
          ${u ? `<div class="card"><div class="label">Användare</div>
            <div class="user-mini">${avatar(u.name, u.avatar, "lg")}<div><div class="name">${esc(u.name)}</div><div class="muted">Medlem sedan ${day(u.created_at)} · ${u.age} år${suspended(u) ? " · avstängd" : ""}</div></div></div>
            <div class="stats"><div class="stat"><b>${u.runs}</b><span>åk</span></div><div class="stat"><b>${u.records}</b><span>rekord</span></div><div class="stat red"><b>${u.rejected}</b><span>avvisad</span></div></div>
          </div>` : ""}
        </div>
        ${runsCard}${toursCard}${reportsCard}
      </div>`);
    if (mapCard && window.L) drawSumMap(d);
    if (curveCard) drawAltitude(d);
    const done = fromUser ? async () => { await refreshCount(); renderCase(key, true); } : afterDecision(key);
    const bind = (id, fn) => { const el = document.getElementById(id); if (el) el.onclick = fn; };
    bind("approve", async (ev) => {
      const btn = ev.currentTarget;
      setBusy(btn, true);
      try {
        await api("approve_sum", { day_id: d.day_id });
        btn.classList.remove("busy"); btn.classList.add("done-btn"); btn.innerHTML = `${icons.ok}Godkänt`;
        await pause(700); await done();
      } catch (err) { setBusy(btn, false); toast(err.message); }
    });
    bind("keep", async () => { try { await api("keep", { key }); toast("Inget fel"); await done(); } catch (err) { toast(err.message); } });
    bind("reject", () => rejectSumDialog({ id: d.day_id, value: d.value.value, board: d.value.board, place: d.resort_name, time: d.date, user: u?.name }, done));
    bind("suspend", () => suspendDialog(u, () => renderCase(key, fromUser)));
  }

  // Höjdkurvan som i appen (AltitudeChart): tonad fyllnad, hela dagen tunn och tonad, åken i full färg,
  // prick och höjd på det högsta åkets topp (curve.hi = [från, till] i index).
  function drawAltitude(d) {
    const box = document.getElementById("alt-chart");
    if (!box) return;
    const a = d.curve.alt.map(Number), n = a.length, W = Math.max(240, box.clientWidth), H = 170, L = 48, B = 8;
    const lo = Math.min(...a), hi = Math.max(lo + 1, ...a);
    const T = 8 + (H - 16) * 0.155 / 1.155; // luft över översta linjen så höjden får plats
    const x = (i) => L + (i / (n - 1)) * (W - L - 6);
    const y = (v) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
    const grid = [0, 1, 2, 3].map((k) => lo + (hi - lo) * k / 3);
    const pts = (from, to) => a.slice(from, to + 1).map((v, i) => `${x(from + i)},${y(v)}`).join(" ");
    // Åken: från toppen vid starten ner till botten.
    const t0 = Date.parse(d.curve.start), step = (d.curve.step || 60) * 1000;
    const parts = (d.runs || []).map((r) => {
      let s = Math.round((Date.parse(r.time) - t0) / step);
      if (!(s >= 0 && s < n - 1)) return null;
      while (s > 0 && a[s - 1] > a[s]) s--;
      let e = Math.min(n - 1, s + Math.max(1, Math.ceil((r.seconds || 0) * 1000 / step)));
      while (e < n - 1 && a[e + 1] < a[e]) e++;
      return [s, e];
    }).filter(Boolean);
    if (!parts.length && Array.isArray(d.curve.hi) && d.curve.hi.length === 2) parts.push(d.curve.hi);
    let dot = "";
    if (Array.isArray(d.curve.hi) && d.curve.hi.length === 2) {
      let p = Math.max(0, Math.min(n - 1, d.curve.hi[0]));
      for (let i = p; i <= Math.min(n - 1, d.curve.hi[1]); i++) if (a[i] > a[p]) p = i;
      const cx = Math.min(Math.max(x(p), L + 6), W - 6), cy = y(a[p]);
      const label = `${Math.round(a[p]).toLocaleString("sv-SE")} möh`;
      const tx = Math.min(Math.max(cx, L + label.length * 3.2), W - label.length * 3.2);
      dot = `<circle cx="${cx}" cy="${cy}" r="3.75" fill="#fff" stroke="#0FB5A5" stroke-width="2.5"/>
      <text x="${tx}" y="${cy - 10}" text-anchor="middle" font-size="12" font-weight="700" fill="#5B6685">${label}</text>`;
    }
    box.innerHTML = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
      <defs><linearGradient id="alt-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0FB5A5" stop-opacity="0.34"/><stop offset="1" stop-color="#0FB5A5" stop-opacity="0"/></linearGradient></defs>
      ${grid.map((v) => `<line x1="${L}" x2="${W}" y1="${y(v)}" y2="${y(v)}" stroke="#E3E8F2"/><text x="0" y="${y(v) + 4}" font-size="11" fill="#5B6685">${Math.round(v).toLocaleString("sv-SE")} m</text>`).join("")}
      <polygon fill="url(#alt-fill)" points="${x(0)},${y(lo)} ${pts(0, n - 1)} ${x(n - 1)},${y(lo)}"/>
      <polyline fill="none" stroke="#0FB5A5" stroke-opacity="0.4" stroke-width="1.5" stroke-linejoin="round" points="${pts(0, n - 1)}"/>
      ${parts.map(([s, e]) => `<polyline fill="none" stroke="#0FB5A5" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" points="${pts(s, e)}"/>`).join("")}
      ${dot}
    </svg>`;
  }

  // Samma vinterkarta som i appen (MapTiler Winter, bygger på OpenStreetMap). Ritas med MapTilers egen
  // kartmotor (vendor/maptiler-leaflet.js), så att MapTiler räknar ett besök som en session i stället för
  // fyra anrop per kartruta (14 dec). Saknas motorn används bildrutorna som förut.
  function winterLayer(map) {
    // Egen nyckel (Åk admin), låst till henrikhedvall-design.github.io. Appen har en annan.
    const key = "2JmfdFkSjOwNyc7yp53S";
    if (window.akMaptiler) {
      // Kartmotorn skriver själv ut en längre källtext: utan "Leaflet" framför ryms den på en rad.
      map.attributionControl.setPrefix(false);
      return new akMaptiler.MaptilerLayer({ apiKey: key, style: "winter-v2", language: akMaptiler.Language.STYLE_LOCK });
    }
    return L.tileLayer(`https://api.maptiler.com/maps/winter-v2/256/{z}/{x}/{y}@2x.png?key=${key}`, {
      maxZoom: 18,
      attribution: '<a href="https://www.maptiler.com/copyright/" target="_blank">© MapTiler</a> <a href="https://www.openstreetmap.org/copyright" target="_blank">© OpenStreetMap</a>',
    });
  }

  function drawSumMap(d) {
    const map = L.map("map", { zoomControl: true, scrollWheelZoom: true, touchZoom: true, attributionControl: true });
    winterLayer(map).addTo(map);
    const line = L.polyline(trackSegments(d.track), { color: "#0B1533", weight: 3, opacity: 0.8 }).addTo(map);
    for (const t of d.tours || []) {
      if (Array.isArray(t.pts) && t.pts.length > 1) L.polyline(t.pts, { color: "#0FB5A5", weight: 4, dashArray: "6 4" }).addTo(map);
    }
    map.fitBounds(line.getBounds(), { padding: [20, 20] });
    const size = document.getElementById("map-size");
    if (size) size.onclick = () => {
      const card = size.closest(".map-card");
      const big = card.classList.toggle("expanded");
      size.textContent = big ? "Mindre karta" : "Större karta";
      map.invalidateSize();
      map.fitBounds(line.getBounds(), { padding: [20, 20] });
    };
  }

  function rejectSumDialog(ev, done) {
    const reasons = ["Åkte i lift, skoter eller bil", "Orimligt värde", "Höjden stämmer inte med kartan", "Annat"];
    dialog(`
      <h2>Avvisa summan?</h2>
      <p>${esc(ev.board || "")} ${esc(ev.value || "")}. Välj ett skäl. Det skickas till ${esc(firstName(ev.user))} som en notis i appen.</p>
      <div class="options"></div>
      <div class="preview"><b>${esc(firstName(ev.user))} får</b><span id="preview"></span></div>
      <div class="dialog-btns"><button class="btn btn-outline" id="cancel">Avbryt</button><button class="btn btn-red" id="go">Avvisa</button></div>`,
    (back, close) => {
      const preview = () => {
        const r = get();
        back.querySelector("#preview").textContent = `Din fallhöjd godkändes inte. ${day(ev.time)} i ${ev.place}: ${r ? dot(lower(r)) : "…"}`;
      };
      const get = reasonPicker(back, reasons, preview);
      preview();
      back.querySelector("#cancel").onclick = close;
      back.querySelector("#go").onclick = async () => {
        const reason = get();
        if (!reason) return toast("Skriv ett skäl");
        try { await api("reject_sum", { day_id: ev.id, reason }); close(); toast("Avvisat"); await done(); } catch (e) { toast(e.message); }
      };
    });
  }

  // Som withoutRepeat i appen: hopp före 4 dec har landningen två gånger i kurvan (en bit upprepas exakt).
  // Bara en bit med en stöt över 2 g och minst tre olika värden, så att nollor i luften aldrig kortas.
  function withoutRepeat(t) {
    for (let len = Math.min(20, Math.floor(t.length / 2)); len >= 3; len--) {
      for (let i = 0; i + 2 * len <= t.length; i++) {
        const block = t.slice(i, i + len);
        if (Math.max(...block) <= 2 || new Set(block).size < 3) continue;
        if (block.every((v, k) => v === t[i + len + k])) return t.slice(0, i).concat(t.slice(i + len));
      }
    }
    return t;
  }

  // G-kraftskurvan ritas som i appen (GForceChart): blått band där g är lägst under lufttiden, skala minst 4 g.
  function drawG(e) {
    const box = document.getElementById("g-chart");
    if (!box) return;
    const t = withoutRepeat(e.g_trace.map(Number)), W = Math.max(240, box.clientWidth), H = 150, L = 30, T = 8, B = 8;
    // Fritt fall: den bit, lika lång som lufttiden, där summan av g är lägst.
    let best = -1;
    // 50 värden per sekund från 9 dec, 25 förut: kurvan är 1,1 s längre än lufttiden (som gTraceRate i appen).
    const rate = t.length / ((e.airtime || 0) + 1.1) > 37.5 ? 50 : 25;
    let n = Math.round((e.airtime || 0) * rate);
    // Som i appen: kurvan börjar 0,6 s före upphoppet och slutar 0,5 s efter landningen. Stämmer längden
    // ritas bandet där lufttiden mättes, annars där g är lägst (äldre kurvor).
    const start = Math.round(0.6 * rate);
    // Hopp vars lufttid förlängts till smällen (22 dec) har en kurva som är upp till 0,2 s kortare.
    const extra = t.length - ((e.airtime || 0) + 1.1) * rate;
    // Volter vars start flyttats till före ett skak (22 dec): g är redan nära 0 där den tidigare starten hamnar.
    const early = start + Math.round(extra);
    if (n >= 1 && t.length >= 3 && t.length <= n) {
      // Som i appen: hoppet började före kurvans första punkt (rättat efter film). Bandet går från början till landningen.
      let hit = t.indexOf(Math.max(...t));
      while (hit > 0 && t[hit - 1] > 0.6) hit--;
      if (hit > 0) { best = 0; n = hit; }
    } else if (n >= 1 && rate === 50 && extra < -3 && extra >= -26 && early + n <= t.length && t.slice(early, early + 3).every((v) => v < 0.4)) {
      best = early;
    } else if (n >= 1 && extra <= 3 && extra >= (rate === 50 ? -11 : -3) && start + n <= t.length) {
      best = start;
    } else if (n >= 1 && t.length > n) {
      let sum = t.slice(0, n).reduce((a, b) => a + b, 0), bestSum = sum;
      best = 0;
      for (let i = 1; i <= t.length - n; i++) { sum += t[i + n - 1] - t[i - 1]; if (sum < bestSum - 1e-9) { best = i; bestSum = sum; } }
    }
    // Som i appen: hopp sparade före 7 dec kan sakna landningsstöten i kurvan, så toppen efter landningen
    // lyfts till landningens g och stämmer med siffran under.
    if (best >= 0 && e.landing_g != null && best + n < t.length) {
      let peak = best + n;
      for (let i = peak; i < t.length; i++) if (t[i] > t[peak]) peak = i;
      if (t[peak] < e.landing_g) t[peak] = Number(e.landing_g);
    }
    // Siffran under kurvan är aldrig lägre än toppen efter bandet (hopp före 4 dec sparade för låg landnings-g).
    const after = best >= 0 && best + n < t.length ? Math.max(...t.slice(best + n)) : null;
    const landing = Math.max(Number(e.landing_g ?? 0), after ?? (e.landing_g == null ? Math.max(...t) : 0));
    const label = document.getElementById("g-landing");
    if (label) label.textContent = `Landning ${num(landing, 1)} g`;
    // Som i appen: upp till 8 g visas 0, 1, 2 och sedan varannan, högre skalor går i jämna steg om 5 g (10 över 20 g).
    const max = Math.max(...t);
    const top = max <= 8 ? Math.max(4, Math.ceil(max / 2) * 2) : max <= 20 ? Math.ceil(max / 5) * 5 : Math.ceil(max / 10) * 10;
    const marks = top <= 4 ? [0, 1, 2, 4] : top <= 8 ? [0, 1] : [];
    if (top > 4 && top <= 8) for (let v = 2; v <= top; v += 2) marks.push(v);
    if (top > 8) for (let v = 0; v <= top; v += top <= 20 ? 5 : 10) marks.push(v);
    const x = (i) => L + (i / (t.length - 1)) * (W - L), y = (g) => T + (1 - Math.min(g, top) / top) * (H - T - B);
    const band = best < 0 ? "" : `<rect class="g-band" x="${x(best).toFixed(1)}" y="${T}" width="${(x(Math.min(best + n, t.length - 1)) - x(best)).toFixed(1)}" height="${H - T - B}"/>`;
    box.innerHTML = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="G-kraft under hoppet">${band}
      ${marks.map((m) => `<line class="g-grid" x1="${L}" x2="${W}" y1="${y(m).toFixed(1)}" y2="${y(m).toFixed(1)}"/><text class="g-tick" x="0" y="${(y(m) + 3.5).toFixed(1)}">${m} g</text>`).join("")}
      <polyline class="g-line" points="${t.map((g, i) => `${x(i).toFixed(1)},${y(g).toFixed(1)}`).join(" ")}"/></svg>`;
  }

  // "Tidigare 1:a" bara när åket slår veckans etta; annars är det bara veckans etta på orten.
  // Listan är den här veckans, så äldre åk får ingen sådan rad.
  function firstLine(e) {
    const f = e.previous_first;
    if (!f || Date.now() - new Date(e.time).getTime() > 7 * 86400000) return null;
    const beats = f.value != null && e.value > f.value;
    return `${beats ? "Tidigare 1:a" : "Veckans 1:a"} i ${e.resort_name}: ${f.value_text}`;
  }

  const firstName = (name) => String(name || "").split(" ")[0];

  function estimate(e) {
    const t = e.airtime || e.value;
    const g = 9.81;
    // Som appen (Scoring.height): högsta punkten över linjen mellan upphopp och landning.
    const h = (g * t * t) / 8;
    const parts = [`ca ${h.toFixed(1).replace(".", ",")} m högt`];
    // Som appen (Scoring.length, Henrik 18 dec): av farten vid upphoppet går g·t/2 uppåt, resten framåt
    // (minst jump_forward_min_share av farten), och jump_length_trim räknas av det (rampens broms, luftmotstånd).
    // Gränserna kommer från servern med "me"; 0,97 och 0,6 är reserv.
    if (e.takeoff_speed_kmh) {
      const lim = (state.me && state.me.limits) || {};
      const trim = lim.jump_length_trim > 0 ? lim.jump_length_trim : 0.97;
      const floor = lim.jump_forward_min_share > 0 ? lim.jump_forward_min_share : 0.6;
      const v = e.takeoff_speed_kmh / 3.6, up = (g * t) / 2;
      const forward = Math.max(Math.sqrt(Math.max(v * v - up * up, 0)), floor * v);
      parts.push(`ca ${Math.round(forward * trim * t)} m långt`);
    }
    return parts.join(" · ");
  }

  function trackSegments(track) {
    const segments = [];
    let current = [];
    let prev = null;
    for (const p of track) {
      if (prev && L.latLng(prev).distanceTo(L.latLng(p)) > 200) {
        if (current.length > 1) segments.push(current);
        current = [];
      }
      current.push(p);
      prev = p;
    }
    if (current.length > 1) segments.push(current);
    return segments;
  }

  function drawMap(e) {
    if (!window.L) return;
    // Zooma med + och −, scrollhjulet eller nyp, och dra för att flytta.
    const map = L.map("map", { zoomControl: true, scrollWheelZoom: true, touchZoom: true, attributionControl: true }).setView([e.lat, e.lon], 15);
    winterLayer(map).addTo(map);
    if (Array.isArray(e.track) && e.track.length > 1) {
      // En linje per åk: där punkterna ligger mer än 200 m isär börjar ett nytt åk, så att liften
      // mellan åken inte ritas (samma regel som appen, mapSegments).
      L.polyline(trackSegments(e.track), { color: "#0B1533", weight: 3, opacity: 0.8 }).addTo(map);
    }
    const color = { speed: "#FF5B3A", jump: "#20B4F0", rotation: "#8D6BFF" }[e.category] || "#2D5BFF";
    L.circleMarker([e.lat, e.lon], { radius: 10, color: "#fff", weight: 3, fillColor: color, fillOpacity: 1 })
      .addTo(map).bindTooltip(e.value_text, { permanent: true, direction: "right", offset: [12, 0] });
    const size = document.getElementById("map-size");
    if (size) size.onclick = () => {
      const card = size.closest(".map-card");
      const big = card.classList.toggle("expanded");
      size.textContent = big ? "Mindre karta" : "Större karta";
      map.invalidateSize();
      map.setView([e.lat, e.lon], map.getZoom());
    };
  }

  // MARK: Dialoger

  function dialog(html, bindFn) {
    const back = document.createElement("div");
    back.className = "backdrop";
    back.innerHTML = `<div class="dialog" role="dialog">${html}</div>`;
    document.body.appendChild(back);
    const close = () => back.remove();
    back.onclick = (ev) => { if (ev.target === back) close(); };
    document.addEventListener("keydown", function esc(ev) { if (ev.key === "Escape") { close(); document.removeEventListener("keydown", esc); } });
    bindFn(back, close);
  }

  function reasonPicker(back, reasons, onChange) {
    let chosen = 0;
    const opts = back.querySelector(".options");
    const draw = () => {
      opts.innerHTML = reasons.map((r, i) => `
        <div class="option ${i === chosen ? "on" : ""}" data-i="${i}"><span class="radio"></span>
          <div style="flex:1">${esc(r)}${r === "Annat" ? `<small>Skriv ett eget skäl</small>${i === chosen ? '<textarea id="own" placeholder="Skäl"></textarea>' : ""}` : ""}</div>
        </div>`).join("");
      opts.querySelectorAll(".option").forEach((o) => (o.onclick = (ev) => {
        if (ev.target.tagName === "TEXTAREA") return;
        chosen = Number(o.dataset.i);
        draw();
        const own = back.querySelector("#own");
        if (own) own.focus();
        onChange();
      }));
      const own = back.querySelector("#own");
      if (own) own.oninput = onChange;
    };
    draw();
    return () => (reasons[chosen] === "Annat" ? (back.querySelector("#own")?.value || "").trim() : reasons[chosen]);
  }

  const thing = (c) => (c === "jump" ? "Ditt hopp" : c === "speed" ? "Din maxfart" : "Din rotation");

  function rejectDialog(ev, done) {
    const reasons = ["Åkte i lift eller bil", "Orimligt värde", "Värdet stämmer inte med sensordatan", "Olämplig video eller bild", "Annat"];
    dialog(`
      <h2>Avvisa ${esc(lower(ev.title || ""))}?</h2>
      <p>Välj ett skäl. Det skickas till ${esc(firstName(ev.user))} som en notis i appen.</p>
      <div class="options"></div>
      <div class="preview"><b>${esc(firstName(ev.user))} får</b><span id="preview"></span></div>
      <div class="dialog-btns"><button class="btn btn-outline" id="cancel">Avbryt</button><button class="btn btn-red" id="go">Avvisa</button></div>`,
    (back, close) => {
      const preview = () => {
        const r = get();
        back.querySelector("#preview").textContent = `${thing(ev.category)} ${ev.value} i ${ev.place} godkändes inte: ${r ? dot(lower(r)) : "…"}`;
      };
      const get = reasonPicker(back, reasons, preview);
      preview();
      back.querySelector("#cancel").onclick = close;
      back.querySelector("#go").onclick = async () => {
        const reason = get();
        if (!reason) return toast("Skriv ett skäl");
        try { await api("reject", { event_id: ev.id, reason }); close(); toast("Avvisat"); await done(); } catch (e) { toast(e.message); }
      };
    });
  }

  function suspendDialog(u, done) {
    const reasons = ["Fusk, till exempel åk i lift eller bil", "Olämpliga videor eller bilder", "Trakasserier", "Annat"];
    let days = 30;
    dialog(`
      <h2>Stäng av ${esc(u.name)}?</h2>
      <p>${esc(firstName(u.name))} kan inte spela in, synas på topplistor eller ladda upp något så länge avstängningen gäller.</p>
      <div class="label">Skäl</div>
      <div class="options"></div>
      <div class="label">Hur länge</div>
      <div class="durations">${[[7, "7 dagar"], [30, "30 dagar"], [null, "Tills vidare"]].map(([d, t]) => `<button class="chip ${d === days ? "on" : ""}" data-days="${d}">${t}</button>`).join("")}</div>
      <div class="dialog-btns"><button class="btn btn-outline" id="cancel">Avbryt</button><button class="btn btn-red" id="go">Stäng av i 30 dagar</button></div>`,
    (back, close) => {
      const get = reasonPicker(back, reasons, () => {});
      back.querySelectorAll("[data-days]").forEach((b) => (b.onclick = () => {
        days = b.dataset.days === "null" ? null : Number(b.dataset.days);
        back.querySelectorAll("[data-days]").forEach((x) => x.classList.toggle("on", x === b));
        back.querySelector("#go").textContent = days ? `Stäng av i ${days} dagar` : "Stäng av tills vidare";
      }));
      back.querySelector("#cancel").onclick = close;
      back.querySelector("#go").onclick = async () => {
        const reason = get();
        if (!reason) return toast("Skriv ett skäl");
        try { await api("suspend", { user_id: u.id, reason, days }); close(); toast("Avstängd"); await done(); } catch (e) { toast(e.message); }
      };
    });
  }

  function removeRecordDialog(u, records, done) {
    const reasons = ["Fusk upptäckt i efterhand", "Fel i mätningen", "Annat"];
    let pick = 0;
    dialog(`
      <h2 id="ttl"></h2>
      <p>Åket är redan godkänt och ligger på topplistan. Det tas bort från alla topplistor och placeringarna under flyttas upp.</p>
      ${records.length > 1 ? `<div class="label">Vilket rekord?</div><div class="durations">${records.map((r, i) => `<button class="chip ${i === 0 ? "on" : ""}" data-pick="${i}">${esc(r.text)}</button>`).join("")}</div>` : ""}
      <div class="options"></div>
      <div class="preview"><b>${esc(firstName(u.name))} får</b><span id="preview"></span></div>
      <div class="dialog-btns"><button class="btn btn-outline" id="cancel">Avbryt</button><button class="btn btn-red" id="go">Ta bort från topplistan</button></div>`,
    (back, close) => {
      const names = { speed: "maxfart", jump: "lufttid", rotation: "rotation" };
      const preview = () => {
        const r = records[pick];
        back.querySelector("#ttl").textContent = `Ta bort ${names[r.category]} ${r.text}?`;
        const reason = get();
        back.querySelector("#preview").textContent = `${thing(r.category)} ${r.text} i ${r.resort} har tagits bort från topplistan: ${reason ? dot(lower(reason)) : "…"}`;
      };
      const get = reasonPicker(back, reasons, preview);
      back.querySelectorAll("[data-pick]").forEach((b) => (b.onclick = () => {
        pick = Number(b.dataset.pick);
        back.querySelectorAll("[data-pick]").forEach((x) => x.classList.toggle("on", x === b));
        preview();
      }));
      preview();
      back.querySelector("#cancel").onclick = close;
      back.querySelector("#go").onclick = async () => {
        const reason = get();
        if (!reason) return toast("Skriv ett skäl");
        try { await api("remove_record", { event_id: records[pick].id, reason }); close(); toast("Borttaget från topplistan"); await done(); } catch (e) { toast(e.message); }
      };
    });
  }

  function deleteUserDialog(u, done) {
    const word = u.name.toUpperCase();
    dialog(`
      <h2>Radera ${esc(u.name)} och all data?</h2>
      <p>Kontot, alla åk, sensordata, foton, videor, rekord och rapporter raderas för alltid. Det går inte att ångra. Gör det bara när personen själv har bett om det.</p>
      <ul class="lose">
        <li>• ${u.days.length} skiddagar med sensordata</li>
        <li>• ${u.days.reduce((s, d) => s + d.media, 0)} foton och videor</li>
        <li>• ${["speed", "jump", "rotation"].filter((c) => u.bests[c]).length} rekord på topplistor</li>
        <li>• Profil och profilbild</li>
      </ul>
      <div class="label">Skriv ${esc(word)} för att bekräfta</div>
      <input class="field" id="confirm" autocomplete="off" style="margin-bottom:16px">
      <div class="dialog-btns"><button class="btn btn-outline" id="cancel">Avbryt</button><button class="btn btn-red" id="go" disabled>Radera för alltid</button></div>`,
    (back, close) => {
      const input = back.querySelector("#confirm");
      const go = back.querySelector("#go");
      input.focus();
      input.oninput = () => { go.disabled = input.value.trim().toUpperCase() !== word; };
      back.querySelector("#cancel").onclick = close;
      go.onclick = async () => {
        try { await api("delete_user", { user_id: u.id, confirm: input.value }); close(); toast("Användaren är raderad"); await done(); } catch (e) { toast(e.message); }
      };
    });
  }

  function confirmDialog({ title, text, confirm, action }) {
    dialog(`<h2>${esc(title)}</h2><p>${esc(text)}</p>
      <div class="dialog-btns"><button class="btn btn-outline" id="cancel">Avbryt</button><button class="btn btn-red" id="go">${esc(confirm)}</button></div>`,
    (back, close) => {
      back.querySelector("#cancel").onclick = close;
      back.querySelector("#go").onclick = async () => { try { await action(); close(); } catch (e) { toast(e.message); } };
    });
  }

  // MARK: Användare

  // Inloggningssätt. Apples dolda relay-adresser (…@privaterelay.appleid.com) visas inte,
  // de säger inget och är för långa för raden. Riktig e-post visas där den finns.
  const providerName = (p) => (p === "apple" ? "Apple" : p === "google" ? "Google" : p === "email" ? "E-post" : p || "");
  const realEmail = (u) => (u.email && !/@privaterelay\.appleid\.com$/i.test(u.email) ? u.email : "");
  function loginLine(u) {
    const p = providerName(u.provider);
    const label = p === "E-post" ? "E\u2011postinloggning" : p ? `${p}\u2011inloggning` : "";
    const mail = realEmail(u);
    return [label, mail].filter(Boolean).map((x) => ` · ${esc(x)}`).join("");
  }

  async function renderUsers() {
    loading("users");
    const res = await api("users");
    state.users = res.users;
    state.resorts = res.resorts || [];
    drawUsers();
  }

  // Åkare per appversion, nyast först (Henrik 24 dec). Följer vald ort. Demokontot räknas inte.
  function versionCard(users) {
    const count = new Map();
    for (const u of users) if (!u.demo) count.set(u.version || "", (count.get(u.version || "") || 0) + 1);
    if (![...count.keys()].some(Boolean)) return "";
    const rows = [...count].sort(([a], [b]) => (!a) - (!b) || b.localeCompare(a, "sv", { numeric: true }));
    return `<div class="card versions"><div class="label">Åkare per version</div>
      <ul>${rows.map(([v, n]) => `<li><span class="muted">${esc(v || "Okänd")}</span><strong>${n.toLocaleString("sv-SE")}</strong></li>`).join("")}</ul></div>`;
  }

  function drawUsers() {
    // Ortsfiltret: bara de som har en skiddag på vald ort. Orterna sorteras efter antal åkare.
    const riders = (id) => state.users.filter((u) => u.resorts && u.resorts[id]).length;
    const resorts = state.resorts.map((r) => ({ ...r, n: riders(r.id) })).filter((r) => r.n > 0)
      .sort((a, b) => b.n - a.n || a.name.localeCompare(b.name, "sv"));
    const resort = resorts.find((r) => r.id === state.userResort) || null;
    const all = resort ? state.users.filter((u) => u.resorts && u.resorts[resort.id]) : state.users;
    const susp = all.filter(suspended);
    const q = state.userQuery.toLowerCase();
    const shown = (state.userFilter === "suspended" ? susp : all)
      .filter((u) => !q || u.name.toLowerCase().includes(q) || (u.email || "").toLowerCase().includes(q));
    const chip = (id, label, n) => `<button class="chip ${state.userFilter === id ? "on" : ""}" data-filter="${id}">${label} <span class="n">${n.toLocaleString("sv-SE")}</span></button>`;
    const sub = resort
      ? `${all.length.toLocaleString("sv-SE")} har åkt i ${esc(resort.name)} · ${susp.length} ${susp.length === 1 ? "avstängd" : "avstängda"}`
      : `${all.length.toLocaleString("sv-SE")} användare · ${susp.length} avstängda`;
    shell("users", `
      <h1 class="page display">Användare</h1>
      <p class="sub">${sub}</p>
      <div class="toolbar"><input class="search" id="q" placeholder="Sök på namn eller e-post" value="${esc(state.userQuery)}">
        ${resorts.length ? `<label class="resort-pick"><select id="resort" aria-label="Ort">
          <option value="">Alla orter</option>${resorts.map((r) => `<option value="${esc(r.id)}" ${resort && r.id === resort.id ? "selected" : ""}>${esc(r.name)} (${r.n.toLocaleString("sv-SE")})</option>`).join("")}
        </select><span class="resort-name">${esc(resort ? resort.name : "Alla orter")}</span></label>` : ""}
        <div class="chips">${chip("all", "Alla", all.length)}${chip("suspended", "Avstängda", susp.length)}</div></div>
      ${versionCard(all)}
      <div class="table-card"><div class="table-wrap">
        ${shown.length === 0 ? '<div class="empty">Ingen användare matchar.</div>' : `
        <table class="stack users-table">
          <thead><tr><th>Användare</th><th>Inloggning</th><th>Ålder</th><th>Skiddagar</th><th>Senast aktiv</th><th>Status</th><th></th></tr></thead>
          <tbody>${shown.map((u) => `
            <tr class="clickable" data-id="${esc(u.id)}">
              <td><div class="cell-user">${avatar(u.name, u.avatar)}<div>${esc(u.name)}<div class="email">${esc(realEmail(u) || "")}</div></div></div></td>
              <td>${esc(providerName(u.provider))}</td>
              <td>${u.age} år</td>
              <td>${resort ? u.resorts[resort.id] : u.days}</td>
              <td class="muted">${lastActive(u.last_active_at)}</td>
              <td>${suspended(u) ? `<span class="tag dot suspended">Avstängd${forever(u.suspended_until) ? "" : ` ${Math.ceil((new Date(u.suspended_until) - Date.now()) / 86400000)} d`}</span>` : '<span class="tag dot active">Aktiv</span>'}</td>
              <td><div class="actions"><a class="btn btn-outline btn-small" href="#/anvandare/${esc(u.id)}">Öppna</a></div></td>
            </tr>`).join("")}
          </tbody>
        </table>`}
      </div></div>`);
    const input = document.getElementById("q");
    input.oninput = () => {
      state.userQuery = input.value;
      const pos = input.selectionStart;
      drawUsers();
      const again = document.getElementById("q");
      again.focus();
      again.setSelectionRange(pos, pos);
    };
    const pick = document.getElementById("resort");
    if (pick) pick.onchange = () => { state.userResort = pick.value; drawUsers(); };
    root.querySelectorAll("[data-filter]").forEach((b) => (b.onclick = () => { state.userFilter = b.dataset.filter; drawUsers(); }));
    root.querySelectorAll("tr[data-id]").forEach((tr) => (tr.onclick = (e) => {
      if (e.target.closest("a, button")) return;
      location.hash = `#/anvandare/${tr.dataset.id}`;
    }));
  }

  async function renderUser(id) {
    loading("users");
    let u;
    try { u = await api("user", { user_id: id }); } catch (e) {
      shell("users", `<div class="crumbs"><a href="#/anvandare">‹ Användare</a></div><div class="card empty">${esc(e.message)}</div>`);
      return;
    }
    const isSusp = suspended(u);
    const pbCard = (key, title, unit) => {
      const b = u.bests[key];
      const c = key.startsWith("fallhojd") ? "fallhojd" : key;
      if (!b) return `<div class="pb ${c}"><div class="top"><span class="ttl ${catClass(c)}">${title}</span></div><div class="v">–</div><div class="where">Inget åk än</div></div>`;
      const v = c === "rotation" ? String(Math.round(b.value)) : b.value_text.replace(/ (s|km\/h|m)$/, "");
      const est = c === "jump" ? `${estimate({ ...b, airtime: b.airtime || b.value })} · ` : "";
      return `<div class="pb ${c}"><div class="top"><span class="ttl ${catClass(c)}">${title}</span>${tag(b.status)}</div>
        <div class="v">${esc(v)}<small class="${catClass(c)}">${unit}</small></div><div class="where">${esc(est)}${esc(b.resort_name || "")} · ${day(b.time)}</div></div>`;
    };
    // Varje värde länkar till åket; klick på raden i övrigt öppnar dagens första åk.
    const cell = (x) => (x ? `<a class="run-link" href="#/ak/${esc(x.id)}">${esc(x.text)}</a>` : "–");
    const sumCell = (x) => (x ? `<a class="run-link" href="#/summa/${esc(x.day_id)}">${esc(x.text)}</a>` : "–");
    shell("users", `
      <div class="crumbs"><a href="#/anvandare">‹ Användare</a><span>/</span><span>${esc(u.name)}</span></div>
      <div class="card profile-card">
        ${avatar(u.name, u.avatar, "xl")}
        <div class="grow">
          <h1 class="display">${esc(u.name)} ${isSusp ? `<span class="tag dot suspended">Avstängd${forever(u.suspended_until) ? "" : ` till ${day(u.suspended_until)}`}</span>` : '<span class="tag dot active">Aktiv</span>'}<span class="tag info">Ålder 15+ bekräftad</span></h1>
          <div class="muted meta-line" style="margin-top:6px">${u.age} år · medlem sedan ${day(u.created_at)} ${new Date(u.created_at).getFullYear()} · senast aktiv ${lastActive(u.last_active_at)}${u.home_town ? ` · hemort ${esc(u.home_town)}` : ""}${loginLine(u)}</div>
          ${isSusp && u.suspended_reason ? `<div class="muted" style="margin-top:4px">Skäl: ${esc(u.suspended_reason)}</div>` : ""}
        </div>
        <div class="btns">
          ${isSusp ? '<button class="btn btn-outline" id="unsuspend">Häv avstängning</button>' : '<button class="btn btn-red-soft" id="suspend">Stäng av</button>'}
          <button class="btn btn-outline" id="delete">Radera användare</button>
        </div>
      </div>
      <div class="pb-grid">${pbCard("fallhojd_ner", "Fallhöjd ner", "m")}${pbCard("fallhojd_upp", "Fallhöjd upp", "m")}${pbCard("speed", "Fart", "km/h")}${pbCard("jump", "Lufttid", "s")}${pbCard("rotation", "Rotation", "°")}</div>
      <div class="private-note"><span class="tag private">Privat</span>Krasch är privat för användaren och visas inte här.</div>
      <div class="user-grid">
        <div class="table-card">
          <div class="label" style="padding:18px 16px 0">Senaste dagar</div>
          <div class="table-wrap">
          ${u.days.length === 0 ? '<div class="empty">Inga skiddagar än.</div>' : `
          <table>
            <thead><tr><th>Dag</th><th>Skidort</th><th>Fallhöjd</th><th>Fart</th><th>Lufttid</th><th>Rotation</th><th>Media</th><th style="text-align:right">Status</th></tr></thead>
            <tbody>${u.days.map((d) => {
              const approved = ["speed", "jump", "rotation"].map((c) => d[c] && d[c].status === "approved" ? { ...d[c], category: c, resort: d.resort_name } : null).filter(Boolean);
              const first = d.speed || d.jump || d.rotation;
              return `<tr${first ? ` class="clickable" data-run="${esc(first.id)}"` : ""}>
                <td style="white-space:nowrap"><b>${day(d.date)}</b></td><td><b>${esc(d.resort_name)}</b></td>
                <td>${sumCell(d.fallhojd)}</td><td>${cell(d.speed)}</td><td>${cell(d.jump)}</td><td>${cell(d.rotation)}</td><td>${d.media}</td>
                <td><div class="actions">${tag(d.status)}${approved.length ? `<button class="btn btn-red-soft btn-small" data-remove="${esc(d.id)}">Ta bort</button>` : ""}</div></td>
              </tr>`;
            }).join("")}</tbody>
          </table>`}
          </div>
        </div>
        <div class="card">
          <div class="label">Moderering</div>
          <div class="stats"><div class="stat red"><b>${u.moderation.rejected}</b><span>avvisade</span></div><div class="stat orange"><b>${u.moderation.reports_against}</b><span>rapporter mot</span></div><div class="stat"><b>${u.moderation.reports_made}</b><span>rapporter gjorda</span></div></div>
          <div style="font-weight:700;margin:18px 0 10px">Tidigare beslut</div>
          ${u.history.length === 0 ? '<div class="muted">Inga beslut än.</div>' : `<ul class="history">${u.history.map((h, i) => {
            const row = `<span class="dot ${h.kind === "report" ? "report" : /^Godkänd|hävd/.test(h.text) ? "ok" : ""}"></span><span class="date">${day(h.at)}</span><span>${esc(h.text)}</span>`;
            return `<li${i >= 5 ? ' class="more" hidden' : ""}>${h.event_id ? `<a class="row" href="#/ak/${esc(h.event_id)}">${row}<span class="go">›</span></a>` : `<div class="row">${row}</div>`}</li>`;
          }).join("")}</ul>${u.history.length > 5 ? `<button class="history-more" id="history-more">Visa alla (${u.history.length})</button>` : ""}`}
        </div>
      </div>
      ${(u.diagnostics ?? []).length ? `<div class="card" style="margin-top:16px">
        <div class="label">Felrapporter från appen</div>
        <ul class="history">${u.diagnostics.map((d) => `<li><div class="row"><span class="dot"></span><span class="date">${day(d.at)} ${new Date(d.at).toLocaleTimeString("sv-SE", { hour: "2-digit", minute: "2-digit" })}</span><span>${esc(d.text)}${d.version ? ` <span class="muted">· ${esc(d.version)}</span>` : ""}</span></div></li>`).join("")}</ul>
      </div>` : ""}
      ${(u.deleted_days ?? []).length ? `<div class="card" style="margin-top:16px">
        <div class="label">Raderade skiddagar</div>
        <ul class="history">${u.deleted_days.map((d) => `<li><div class="row"><span class="dot"></span><span class="date">${day(d.date)}</span><span>${esc(d.resort_name)} · ${d.runs} åk <span class="muted">· raderad ${day(d.deleted_at)}</span></span><button class="btn btn-outline btn-small" data-restore="${esc(d.id)}">Återställ</button></div></li>`).join("")}</ul>
      </div>` : ""}`);

    const reload = () => renderUser(id);
    const hm = document.getElementById("history-more");
    if (hm) hm.onclick = () => { root.querySelectorAll(".history li.more").forEach((li) => (li.hidden = false)); hm.remove(); };
    const s = document.getElementById("suspend");
    if (s) s.onclick = () => suspendDialog(u, reload);
    const us = document.getElementById("unsuspend");
    if (us) us.onclick = () => confirmDialog({
      title: `Häv avstängningen för ${u.name}?`, text: `${firstName(u.name)} kan spela in och synas på topplistor igen direkt.`, confirm: "Häv avstängning",
      action: async () => { await api("unsuspend", { user_id: u.id }); toast("Avstängningen hävd"); reload(); },
    });
    document.getElementById("delete").onclick = () => deleteUserDialog(u, async () => { location.hash = "#/anvandare"; });
    root.querySelectorAll("tr[data-run]").forEach((tr) => (tr.onclick = (ev) => {
      if (ev.target.closest("button, a")) return;
      location.hash = `#/ak/${tr.dataset.run}`;
    }));
    root.querySelectorAll("[data-restore]").forEach((b) => (b.onclick = async () => {
      b.disabled = true;
      try { await api("restore_day", { day_id: b.dataset.restore }); toast("Skiddagen återställd"); reload(); } catch (e) { toast(e.message); b.disabled = false; }
    }));
    root.querySelectorAll("[data-remove]").forEach((b) => (b.onclick = () => {
      const d = u.days.find((x) => x.id === b.dataset.remove);
      const records = ["speed", "jump", "rotation"].map((c) => d[c] && d[c].status === "approved" ? { ...d[c], category: c, resort: d.resort_name } : null).filter(Boolean);
      removeRecordDialog(u, records, reload);
    }));
  }

  // MARK: Vägar

  async function route() {
    if (!state.me) return start();
    const h = location.hash.replace(/^#\/?/, "");
    try {
      if (h.startsWith("arende/")) await renderCase(h.slice("arende/".length));
      else if (h === "anvandare") await renderUsers();
      else if (h.startsWith("anvandare/")) await renderUser(h.slice("anvandare/".length));
      else if (h.startsWith("ak/")) await renderCase(`e/${h.slice("ak/".length)}`, true);
      else if (h.startsWith("summa/")) await renderCase(`s/${h.slice("summa/".length)}`, true);
      else await renderQueue();
      refreshCount().then(() => {
        const c = root.querySelector(".nav .count");
        if (c && state.me) c.textContent = state.me.queue ?? 0;
      });
    } catch (e) {
      if (/inloggad|admins/i.test(e.message)) return signOut();
      shell("queue", `<div class="card empty">${esc(e.message)}</div>`);
    }
  }

  window.addEventListener("hashchange", route);
  if (sb) sb.auth.onAuthStateChange((event) => { if (event === "SIGNED_OUT" && state.me) { state.me = null; renderLogin(); } });
  start();
})();
