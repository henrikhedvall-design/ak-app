// Exempeldata när adminsidan inte är kopplad till servern (config.js tom). Samma form som serverfunktionen admin.
(function () {
  const ago = (min) => new Date(Date.now() - min * 60000).toISOString();
  const today = (h, m) => { const d = new Date(); d.setHours(h, m, 0, 0); return d.toISOString(); };
  const track = [];
  for (let i = 0; i <= 30; i++) {
    const t = i / 30;
    track.push([63.4285 + (63.3995 - 63.4285) * t, 13.0905 + (13.079 - 13.0905) * t - Math.sin(t * Math.PI * 4) * 0.0015]);
  }

  const rows = [
    { type: "sum", key: "s/d9", user_id: "u1", name: "Oskar Berg", value: "68,9 km/h", category: "speed", board: "Fart · Snitt", signal: "Snitt 68,9 km/h", place: "Åre", time: ago(3 * 60), status: "under_review", since: ago(3 * 60) },
    { type: "sum", key: "s/d8", user_id: "u2", name: "Leo Sund", value: "48 200 m", category: "fallhojd", board: "Fallhöjd · Ner", signal: "Fallhöjd ner 48 200 m", place: "Sälen", time: ago(5 * 60), status: "under_review", since: ago(5 * 60) },
    { type: "record", key: "e/1", case_no: 1042, user_id: "u1", name: "Oskar Berg", value: "1,84 s", category: "jump", board: "Lufttid", signal: "Ny 1:a i Åre den här veckan", place: "Åre", time: today(18, 2), status: "under_review", since: ago(12) },
    { type: "record", key: "e/2", case_no: 1041, user_id: "u2", name: "Leo Sund", value: "142,4 km/h", category: "speed", board: "Fart", signal: "Fuskkontrollen misstänker bil: över 120 km/h", place: "Sälen", time: today(17, 47), status: "stopped", since: ago(25) },
    { type: "report", key: "r/media/m3", case_no: 1040, user_id: "u3", name: "Maja Ek", value: "Video", category: "rotation", board: "Rotation", signal: "3 rapporter: olämpligt innehåll", place: "Åre", time: today(17, 30), status: "hidden", since: ago(42) },
    { type: "report", key: "r/media/m4", case_no: 1039, user_id: "u4", name: "Ida Norén", value: "Foto", category: "jump", board: "Lufttid", signal: "Bildfiltret: möjlig nakenhet, 82 %", place: "Vemdalen", time: today(17, 5), status: "hidden", since: ago(60) },
    { type: "record", key: "e/5", case_no: 1038, user_id: "u5", name: "Elsa Holm", value: "1080°", category: "rotation", board: "Rotation", signal: "PB +360° på en dag", place: "Åre", time: today(16, 51), status: "under_review", since: ago(70) },
    { type: "record", key: "e/6", case_no: 1037, user_id: "u5", name: "Elsa Holm", value: "94,8 km/h", category: "speed", board: "Fart", signal: "Ny 1:a i Åre den här veckan", place: "Åre", time: today(16, 20), status: "under_review", since: ago(120) },
    { type: "report", key: "r/avatar/u7", case_no: 1036, user_id: "u7", name: "Kalle Persson", value: "Profilbild", category: null, board: null, signal: "1 rapport: stötande bild", place: "Sälen", time: today(15, 58), status: "visible", since: ago(130) },
    { type: "record", key: "e/8", case_no: 1035, user_id: "u8", name: "Nils Åberg", value: "6,26 s", category: "jump", board: "Lufttid", signal: "Fuskkontrollen: lufttid utan höjdskillnad", place: "Hemavan", time: today(15, 12), status: "stopped", since: ago(180) },
  ];

  const users = [
    ["u1", "Oskar Berg", "95ps7m7m69@privaterelay.appleid.com", "apple", 16, 12, ago(20), null],
    ["u5", "Elsa Holm", "elsa.holm@gmail.com", "apple", 24, 31, ago(90), null],
    ["u3", "Maja Ek", "maja.ek.skidor.och.snowboard@exempelmail.com", "email", 19, 8, ago(60), null],
    ["u2", "Leo Sund", "leo.sund@gmail.com", "google", 17, 5, ago(2 * 1440), new Date(Date.now() + 20 * 86400000).toISOString()],
    ["u4", "Ida Norén", "ida.noren@hotmail.com", "google", 28, 14, ago(1440), null],
    ["u8", "Nils Åberg", "nils.a@icloud.com", "apple", 15, 3, ago(5 * 1440), new Date(Date.now() + 4 * 86400000).toISOString()],
    ["u7", "Kalle Persson", "kalle.p@gmail.com", "google", 21, 9, ago(1440), null],
  ].map(([id, name, email, provider, age, days, last, susp], i) => ({ id, name, email, provider, age, days, last_active_at: last, suspended_until: susp, avatar: null,
    version: ["1.1.1", "1.1", "1.1", "1.0.4", "1.0.4", "1.0.2", null][i % 7], resorts: i % 3 === 0 ? { are: days } : i % 3 === 1 ? { are: Math.ceil(days / 2), salen: Math.floor(days / 2) || 1 } : { salen: days } }));
  const resorts = [{ id: "are", name: "Åre/Duved" }, { id: "salen", name: "Sälen" }];

  // Summa i kön Summor: dagens kurva, åk och turer (samma form som serverns loadDaySum).
  function sumFor(row) {
    const alt = Array.from({ length: 80 }, (_, i) => 380 + Math.max(0, Math.sin(i / 3)) * 600 + (i % 7) * 10);
    return {
      report: null, event: null, media: [],
      sum: {
        day_id: row.key.slice(2), user_id: row.user_id, date: row.time, resort_id: "are", resort_name: row.place,
        fall_ner: 48200, fall_upp: 180, run_s: 15000, run_m: 287000, airtime: 4.2, spin_halves: 4, flips: 1, highest_run: 980,
        status: "under_review", signal: row.signal, decision_reason: null, track, post_hidden: false,
        value: { value: row.value, board: row.board },
        day: [{ day_id: "d1", category: "fallhojd", board: "Fallhöjd", text: "48 200 m" }, { id: "s1", category: "speed", board: "Fart", text: "92,4 km/h", status: "approved" }, { id: "j1", category: "jump", board: "Lufttid", text: "1,84 s", status: "under_review" }],
        curve: { start: today(9, 0), step: 300, alt, hi: [24, 29] },
        runs: [{ time: today(11, 0), drop: 980, meters: 2100, seconds: 1500 }, { time: today(12, 35), drop: 640, meters: 1800, seconds: 1500 }],
        tours: [{ time: today(13, 10), gain: 180, seconds: 2400, steps: 3120, pts: track.slice(10, 20) }],
      },
      user: { id: row.user_id, name: row.name, age: 17, created_at: "2026-11-03T10:00:00Z", avatar: null, suspended_until: null, runs: 42, days: 12, records: 3, rejected: 1 },
    };
  }

  function caseFor(key) {
    const row = rows.find((r) => r.key === key) || (key.startsWith("s/") ? rows.find((r) => r.key === "s/d8") : rows[0]);
    if (row.type === "sum") return sumFor(row);
    const isReport = row.type === "report";
    const shown = isReport ? { jump: "1,26 s", speed: "84,8 km/h", rotation: "540°" }[row.category] : row.value;
    const event = row.category ? {
      day: [{ day_id: "d1", category: "fallhojd", board: "Fallhöjd", text: "12 480 m" }, { id: "s1", category: "speed", board: "Fart", text: "92,4 km/h", status: "approved" }, { id: "e-" + row.case_no, category: "jump", board: "Lufttid", text: "1,84 s", status: "under_review" }, { id: "r1", category: "rotation", board: "Rotation", text: "720°", status: "approved" }],
      id: "e-" + row.case_no, case_no: row.case_no, category: row.category, board: row.board,
      title: { jump: "Lufttid", speed: "Fart", rotation: "Rotation" }[row.category] + " " + shown,
      value_text: shown, value: parseFloat(shown.replace(",", ".")), airtime: row.category === "jump" ? 1.8 : 1.1,
      jump_drop: 3.2, takeoff_speed_kmh: 38,
      g_trace: row.category === "speed" ? null : [1.1, 0.9, 1.4, 1.2, 0.8, 1.6, 1.3, 1.0, ...Array.from({ length: 45 }, (_, i) => [0.1, 0.05, 0.08, 0.06, 0.07][i % 5]), 5.1, 2.2, 1.4, 0.9, 1.2, 1.0, 1.1], landing_g: 5.1, day_drop_m: 4280, lat: track[12][0], lon: track[12][1], time: row.time, created_at: row.since,
      status: isReport ? "approved" : row.status, signal: row.signal,
      checks: [
        { name: "Rimligt värde", ok: true, text: "Värdet är rimligt" },
        { name: "Under inspelningen", ok: true, text: "Hände under en inspelning" },
        { name: "Plats", ok: true, text: "I Åre" },
        { name: "Sensordata", ok: row.status !== "stopped", text: row.status === "stopped" ? row.signal.replace("Fuskkontrollen: ", "").replace("Fuskkontrollen ", "") : "Stämmer med sensordatan" },
        { name: "Personbästa", ok: false, text: "PB +64 %" },
      ],
      checks_summary: row.status === "stopped" ? "Fuskkontroll: 3 av 5 ok." : "Fuskkontroll: 4 av 5 ok.",
      resort_name: row.place, track,
      previous_first: { name: "Ebba Lund", value: 1.68, value_text: "1,68 s" }, previous_pb: "1,13 s",
    } : null;
    return {
      report: isReport ? { kind: row.key.split("/")[1], target: row.key.split("/")[2], case_no: row.case_no, user_id: row.user_id,
        items: [{ reason: "Olämpligt innehåll", created_at: ago(50), by: "Wilma Sjö" }, { reason: "Olämpligt innehåll", created_at: ago(45), by: "Hugo Lind" }] } : null,
      event,
      media: row.category ? [{ id: "m1", kind: row.value === "Foto" ? "photo" : "video", url: null, poster: null, duration: 14, created_at: ago(10), filter_status: row.value === "Foto" ? "flagged" : "ok", filter_label: "möjlig nakenhet", filter_score: 0.82, hidden: false }] : [],
      user: { id: row.user_id, name: row.name, age: 16, created_at: "2026-11-03T10:00:00Z", avatar: null, suspended_until: null, runs: 42, days: 12, records: 3, rejected: 1 },
    };
  }

  function user(id) {
    const u = users.find((x) => x.id === id) || users[0];
    const d = (n, h) => { const x = new Date(Date.now() - n * 86400000); x.setHours(h || 10); return x.toISOString(); };
    return {
      ...u, home_town: "Åre", created_at: "2026-11-03T10:00:00Z", suspended_reason: null,
      bests: {
        fallhojd_ner: { day_id: "d1", value: 12480, value_text: "12 480 m", status: "approved", resort_name: "Åre", time: d(2) },
        fallhojd_upp: { day_id: "d3", value: 640, value_text: "640 m", status: "approved", resort_name: "Storulvån", time: d(5) },
        speed: { id: "s1", value: 92, value_text: "92,4 km/h", status: "approved", resort_name: "Åre", time: d(2) },
        jump: { id: "j1", value: 1.8, value_text: "1,84 s", status: "under_review", airtime: 1.8, jump_drop: 3.2, resort_name: "Åre", time: d(2) },
        rotation: { id: "r1", value: 540, value_text: "540°", status: "approved", resort_name: "Åre", time: d(2) },
      },
      days: [
        { id: "d1", fallhojd: { day_id: "d1", text: "12 480 m", status: "approved" }, date: d(2), resort_name: "Åre", speed: { id: "s1", text: "92,4 km/h", status: "approved" }, jump: { id: "j1", text: "1,84 s", status: "under_review" }, rotation: { id: "r1", text: "720°", status: "approved" }, media: 3, status: "under_review" },
        { id: "d2", fallhojd: { day_id: "d2", text: "9 870 m", status: "approved" }, date: d(3), resort_name: "Åre", speed: { id: "s2", text: "79,3 km/h", status: "approved" }, jump: { id: "j2", text: "0,97 s", status: "approved" }, rotation: { id: "r2", text: "360°", status: "approved" }, media: 1, status: "approved" },
        { id: "d3", fallhojd: { day_id: "d3", text: "3 120 m", status: "approved" }, date: d(5), resort_name: "Storulvån", speed: { id: "s3", text: "64,8 km/h", status: "approved" }, jump: { id: "j3", text: "1,13 s", status: "approved" }, rotation: null, media: 0, status: "approved" },
        { id: "d4", fallhojd: { day_id: "d4", text: "8 450 m", status: "approved" }, date: d(12), resort_name: "Åre", speed: { id: "s4", text: "131,7 km/h", status: "rejected" }, jump: null, rotation: null, media: 0, status: "rejected" },
      ],
      moderation: { rejected: 1, reports_against: 2, reports_made: 1 },
      history: [
        { kind: "decision", text: "Godkänd: Fart 92,4 km/h + 6 äldre.", at: d(2), event_id: "s1" },
        { kind: "decision", text: "Godkänd: Rotation 720°.", at: d(2), event_id: "s1" },
        { kind: "report", text: "Rapport från Maja Ek om lufttid 1,8 s. Ligger i granskningskön.", at: d(2) },
        { kind: "decision", text: "Godkänd: Fart 79,3 km/h.", at: d(3), event_id: "s1" },
        { kind: "decision", text: "Godkänd: Lufttid 0,97 s + 2 äldre.", at: d(3), event_id: "s1" },
        { kind: "decision", text: "Godkänd: Fart 64,8 km/h.", at: d(5), event_id: "s1" },
        { kind: "decision", text: "Godkänd: Lufttid 1,13 s.", at: d(5), event_id: "s1" },
        { kind: "decision", text: "Avvisad: Fart 131,7 km/h. Fart i liften, inte i backen.", at: d(12), event_id: "s1" },
      ],
      deleted_days: [
        { id: "x1", date: d(0, 9), resort_name: "Åre", runs: 14, events: 9, deleted_at: d(0, 16) },
      ],
    };
  }

  window.AK_DEMO = async function (action, body) {
    await new Promise((r) => setTimeout(r, 120));
    switch (action) {
      case "me": return { email: "admin@exempel.se", name: "Henrik H", queue: rows.length };
      case "queue": return { rows };
      case "case": return caseFor(body.key);
      case "users": return { users, resorts };
      case "user": return user(body.user_id);
      default: return { ok: true };
    }
  };
})();
