// MO OS widgets for Scriptable. No secrets: Mo's loader holds the key, downloads this file and calls it.
// One script, every size. Widget Parameter (long press > Edit Widget > Parameter) picks a view on ANY size:
//   food | gym | next | now | smart (what matters right now) | today | day (timeline)
//   blank = small: smart, medium: today, large: day
//   glass = a picture in the lock screen's glass look (medium: quote + calls, large: recovery, sleep, gym, bulk, food)
const URL = "https://mo-os-omega.vercel.app/api/life?view=glance";
const APP = "https://mo-os-omega.vercel.app";

module.exports = async function (KEY) {
  const hex = (h, a) => new Color(h, a == null ? 1 : a);
  const P = {
    ink: hex("#0b0b0d"), ink2: hex("#1a1411"), text: hex("#f5f5f7"), dim: hex("#ffffff", 0.55), faint: hex("#ffffff", 0.28),
    track: hex("#ffffff", 0.10), trackDark: hex("#ffffff", 0.08), orange: hex("#ff7a47"), orangeD: hex("#ff7a47"),
    green: hex("#ff7a47"), greenD: hex("#0b0b0d"), teal: hex("#ffb02e"), coral: hex("#ff7a47"), coralD: hex("#0b0b0d")
  };

  async function load() {
    try {
      const r = new Request(URL); r.headers = { Authorization: "Bearer " + KEY }; r.timeoutInterval = 12;
      const d = await r.loadJSON();
      if (d && d.date) { Keychain.set("moos_glance", JSON.stringify(d)); return d; }
    } catch (e) {}
    try { return JSON.parse(Keychain.get("moos_glance")); } catch (e) { return null; }
  }

  const fmt = (n) => Number(n || 0).toLocaleString();
  const k = (n) => (n >= 1000 ? (Math.round(n / 100) / 10).toString().replace(/\.0$/, "") + "k" : String(n));
  const t12 = (hm, short) => { if (!hm) return ""; let [h, m] = hm.split(":").map(Number); const ap = h < 12 ? "am" : "pm"; h = h % 12 || 12; return h + (m ? ":" + String(m).padStart(2, "0") : "") + (short ? "" : ap); };
  const inTxt = (m) => (m == null ? "" : m < 1 ? "now" : m < 60 ? "in " + m + "m" : "in " + Math.floor(m / 60) + "h" + (m % 60 ? " " + (m % 60) + "m" : ""));
  const firstName = (s) => String(s || "").replace(/ and Mo.*$| x Mo.*$|Mo Elsharif/gi, "").replace(/^👥\s*/, "").trim();

  function bg(w, top, bottom) { const g = new LinearGradient(); g.colors = [top, bottom]; g.locations = [0, 1]; g.startPoint = new Point(0, 0); g.endPoint = new Point(1, 1); w.backgroundGradient = g; }
  function T(stack, s, size, color, weight, opts) {
    const t = stack.addText(String(s));
    t.font = weight === "heavy" ? Font.heavyRoundedSystemFont(size) : weight === "bold" ? Font.boldRoundedSystemFont(size) : weight === "semi" ? Font.semiboldRoundedSystemFont(size) : Font.mediumRoundedSystemFont(size);
    t.textColor = color || P.text; t.lineLimit = (opts && opts.lines) || 1; if (opts && opts.min) t.minimumScaleFactor = opts.min; return t;
  }
  function label(stack, sym, s, color) {
    const r = stack.addStack(); r.layoutHorizontally(); r.centerAlignContent();
    if (sym) { const im = r.addImage(SFSymbol.named(sym).image); im.imageSize = new Size(11, 11); im.tintColor = color || P.dim; r.addSpacer(4); }
    T(r, s.toUpperCase(), 11, color || P.dim, "bold"); return r;
  }
  function ring(pct, color, track, S, lw) {
    const ctx = new DrawContext(); ctx.size = new Size(S, S); ctx.opaque = false; ctx.respectScreenScale = true;
    const r = (S - lw) / 2, cx = S / 2, cy = S / 2;
    const arc = (to, col) => { const p = new Path(), n = 120; for (let i = 0; i <= n; i++) { const a = -Math.PI / 2 + (to * i / n) * Math.PI * 2, pt = new Point(cx + r * Math.cos(a), cy + r * Math.sin(a)); i ? p.addLine(pt) : p.move(pt); } ctx.addPath(p); ctx.setStrokeColor(col); ctx.setLineWidth(lw); ctx.strokePath(); };
    arc(1, track); const v = Math.max(0, Math.min(1, pct)); if (v > 0.01) arc(v, color);
    if (v > 0.01) { const a = -Math.PI / 2 + v * Math.PI * 2, e = new Path(); e.addEllipse(new Rect(cx + r * Math.cos(a) - lw / 2, cy + r * Math.sin(a) - lw / 2, lw, lw)); ctx.addPath(e); ctx.setFillColor(color); ctx.fillPath(); const s0 = new Path(); s0.addEllipse(new Rect(cx - lw / 2, cy - r - lw / 2, lw, lw)); ctx.addPath(s0); ctx.fillPath(); }
    return ctx.getImage();
  }
  function dots(days, w, on, off, fut) {
    const n = 7, gap = 5, d = Math.min(16, (w - gap * 6) / 7), W = d * 7 + gap * 6;
    const ctx = new DrawContext(); ctx.size = new Size(W, d); ctx.opaque = false; ctx.respectScreenScale = true;
    (days || []).forEach((x, i) => { const p = new Path(); p.addEllipse(new Rect(i * (d + gap), 0, d, d)); ctx.addPath(p); ctx.setFillColor(x.gym ? on : x.future ? fut : off); ctx.fillPath(); });
    return { img: ctx.getImage(), size: new Size(W, d) };
  }
  function overlayCenter(stack, img, size, top, bottom, topSize) {
    const z = stack.addStack(); z.size = size; z.backgroundImage = img; z.layoutVertically(); z.centerAlignContent();
    z.addSpacer(); const a = z.addStack(); a.addSpacer(); T(a, top, topSize, P.text, "heavy", { min: 0.6 }); a.addSpacer();
    if (bottom) { const b = z.addStack(); b.addSpacer(); T(b, bottom, 10, P.dim, "semi"); b.addSpacer(); }
    z.addSpacer(); return z;
  }

  // ---------- small widgets ----------
  function smallFood(w, d) {
    const f = d.food; bg(w, P.ink2, P.ink);
    label(w, "fork.knife", "Food", P.orange); w.addSpacer();
    const row = w.addStack(); row.addSpacer();
    overlayCenter(row, ring(f.cal / (f.cal_target || 1), P.orange, P.trackDark, 82, 9), new Size(82, 82), k(f.cal), "of " + k(f.cal_target), 17);
    row.addSpacer(); w.addSpacer();
    const b = w.addStack(); b.centerAlignContent();
    b.addSpacer(); T(b, f.protein + "g", 13, f.protein >= f.protein_target ? P.green : P.teal, "bold"); T(b, " protein", 11, P.dim, "semi"); b.addSpacer();
  }
  function smallGym(w, d) {
    const g = d.gym; bg(w, P.ink2, P.ink);
    label(w, "dumbbell.fill", "Gym week", P.orange); w.addSpacer();
    const n = w.addStack(); n.bottomAlignContent(); T(n, g.week, 40, P.text, "heavy"); T(n, " /" + g.target, 18, hex("#ffffff", 0.6), "bold");
    T(w, g.today ? "trained today" : g.week >= g.target ? "week done" : (g.target - g.week) + " to go", 12, P.dim, "semi");
    w.addSpacer(10);
    const dd = dots(g.days, 118, P.orange, hex("#ffffff", 0.12), hex("#ffffff", 0.05)); const im = w.addImage(dd.img); im.imageSize = dd.size;
  }
  function smallNext(w, d) {
    bg(w, hex("#2a160c"), P.ink); label(w, "phone.fill", "Next call", P.orange); w.addSpacer();
    if (d.next) {
      const n = w.addStack(); n.bottomAlignContent(); T(n, t12(d.next.time, true), 34, P.text, "heavy"); T(n, d.next.time >= "12:00" ? " pm" : " am", 15, P.dim, "bold");
      T(w, firstName(d.next.title) || "Call", 13, P.text, "bold", { min: 0.7 }); w.addSpacer(6);
      T(w, inTxt(d.next.in_min) + (d.calls && d.calls.left > 1 ? " · " + d.calls.left + " left" : ""), 12, P.orange, "semi");
    } else { T(w, "Done", 38, P.text, "heavy"); T(w, "no more calls today", 12, P.dim, "semi"); w.addSpacer(); }
  }
  function smallNow(w, d) {
    bg(w, P.ink2, P.ink); label(w, "checklist", "Now", P.orange); w.addSpacer(12);
    const list = (d.now || []).slice(0, 2);
    if (!list.length) { T(w, "Nothing urgent", 15, P.text, "bold"); T(w, "you're clear 🙌", 12, P.dim, "semi"); }
    for (const t of list) { const r = w.addStack(); r.topAlignContent(); const c = r.addImage(SFSymbol.named("circle").image); c.imageSize = new Size(12, 12); c.tintColor = P.orange; r.addSpacer(7); T(r, t, 13, P.text, "semi", { lines: 2 }); w.addSpacer(10); }
    w.addSpacer();
  }
  function smart(d) {
    const mn = d.meal && d.meal.next;
    if (mn && (mn.status !== "later" || mn.in_min <= 60)) return "meal";
    const m = d.next && d.next.in_min != null ? d.next.in_min : 9999;
    if (m <= 180) return "next";
    const hr = new Date().getHours(), f = d.food, behind = f.cal < f.cal_target * Math.min(1, Math.max(0, (hr - 10) / 14)) - 400;
    if (behind) return "food";
    if (!d.gym.today && d.gym.week < d.gym.target && hr >= 10 && hr < 20) return "gym";
    return "food";
  }


  // ---------- next meal (the fridge label to grab) ----------
  const MEAL_URL = () => "scriptable:///run/" + encodeURIComponent(Script.name()) + "?meal=1";
  function mealDots(stack, slots, S) {
    const r = stack.addStack(); r.centerAlignContent();
    (slots || []).forEach((x, i) => { const c = r.addImage(SFSymbol.named(x.state === "eaten" ? "circle.fill" : x.state === "skipped" ? "xmark.circle" : "circle").image); c.imageSize = new Size(S, S); c.tintColor = x.state === "eaten" ? P.orange : P.faint; if (i < 3) r.addSpacer(4); });
  }
  function smallMeal(w, d) {
    const m = d.meal; bg(w, P.ink2, P.ink); w.url = MEAL_URL();
    if (!m) return smallFood(w, d);
    const top = w.addStack(); top.centerAlignContent(); label(top, "fork.knife", "Next meal", P.orange); top.addSpacer();
    if (!m.next) { w.addSpacer(); T(w, "All done", 26, P.text, "heavy"); T(w, fmt(m.totals.cal) + " cal · " + m.totals.pro + "g", 12, P.dim, "semi"); w.addSpacer(); mealDots(w, m.slots, 11); return; }
    const n = m.next; w.addSpacer(6);
    T(w, n.label, 28, P.text, "heavy");
    T(w, n.main, 13, P.text, "bold", { lines: 2, min: 0.8 });
    w.addSpacer();
    const b = w.addStack(); b.centerAlignContent();
    T(b, n.at_label, 13, n.status === "late" ? P.orange : n.status === "now" || n.status === "soon" ? P.orange : P.dim, "bold"); b.addSpacer(); mealDots(b, m.slots, 9);
  }
  function mediumMeal(w, d) {
    const m = d.meal; bg(w, P.ink2, P.ink); w.url = MEAL_URL();
    if (!m) return mediumToday(w, d);
    const row = w.addStack(); row.centerAlignContent();
    const L = row.addStack(); L.layoutVertically();
    const top = L.addStack(); top.centerAlignContent(); label(top, "fork.knife", m.next ? "Next meal · " + m.next.at_label : "Food", P.orange);
    L.addSpacer(4);
    if (m.next) {
      const n = m.next;
      T(L, n.label, 30, P.text, "heavy");
      T(L, n.main, 14, P.text, "bold", { min: 0.75 });
      T(L, (n.sides.length ? "+ " + n.sides.join(" + ") + " · " : "") + n.cal + " cal · " + n.pro + "g", 11, P.dim, "semi", { min: 0.7 });
      L.addSpacer(5);
      T(L, n.tip || (m.next_call && m.next_call.in_min < 240 ? "Next call " + m.next_call.at_label : "Tap when it's eaten"), 11, P.orange, "semi", { min: 0.7 });
    } else { T(L, "All 4 done", 26, P.text, "heavy"); T(L, "nice. that's the day.", 12, P.dim, "semi"); }
    row.addSpacer(10);
    const R = row.addStack(); R.layoutVertically(); R.centerAlignContent();
    const t = m.totals;
    overlayCenter(R, ring(t.cal / (t.target_cal || 1), P.orange, P.trackDark, 84, 9), new Size(84, 84), k(t.cal), "of " + k(t.target_cal), 17);
    R.addSpacer(5);
    const pr = R.addStack(); pr.addSpacer(); T(pr, t.pro + "/" + t.target_pro + "g", 11, t.pro >= t.target_pro ? P.orange : P.dim, "bold"); pr.addSpacer();
    R.addSpacer(4); const dr = R.addStack(); dr.addSpacer(); mealDots(dr, m.slots, 10); dr.addSpacer();
  }
  // Tapping a meal widget opens Scriptable on this sheet: one tap to log, half, skip or undo.
  async function mealSheet() {
    const call = async (body) => { const r = new Request(APP + "/api/life?view=meal"); r.headers = { Authorization: "Bearer " + KEY, "Content-Type": "application/json" }; r.timeoutInterval = 20; if (body) { r.method = "POST"; r.body = JSON.stringify(body); } return r.loadJSON(); };
    let v; try { v = await call(); } catch (e) { const a = new Alert(); a.title = "Can't reach MO OS"; a.message = "Try again in a minute."; a.addCancelAction("OK"); await a.present(); return; }
    if (v.error) { const a = new Alert(); a.title = "MO OS"; a.message = v.error; a.addCancelAction("OK"); await a.present(); return; }
    const t = v.totals, n = v.next, a = new Alert();
    const today = "Today " + fmt(t.cal) + " / " + fmt(t.target_cal) + " cal · " + t.pro + " / " + t.target_pro + "g";
    if (n) {
      a.title = n.label + " · " + n.main;
      a.message = (n.sides.length ? "+ " + n.sides.join(" + ") + "\n" : "") + n.cal + " cal · " + n.pro + "g protein" + (n.tip ? "\n" + n.tip : "") + "\n\n" + today;
      a.addAction("✓ Eaten"); a.addAction("Ate something else"); a.addAction("Skip this meal"); a.addAction("Undo last");
    } else { a.title = "All 4 meals done"; a.message = today; a.addAction("Undo last"); }
    a.addCancelAction("Close");
    const i = await a.present(); if (i < 0) return;
    const pick = n ? ["done", "other", "skip", "undo"][i] : "undo";
    let ate = "";
    if (pick === "other") { const o = new Alert(); o.title = "What did you eat instead?"; o.addTextField("e.g. Chipotle bowl, double chicken"); o.addAction("Save"); o.addCancelAction("Cancel"); if ((await o.present()) < 0) return; ate = o.textFieldValue(0).trim(); if (!ate) return; }
    let r; try { r = await call(pick === "other" ? { action: "other", ate } : { action: pick }); } catch (e) { r = { error: "Couldn't save. Try again." }; }
    const b = new Alert(), nv = r.view || {}, nn = nv.next, nt = nv.totals || t;
    b.title = r.error ? "Not saved" : r.logged ? "Logged " + r.logged : r.skipped ? (r.ate ? "Got it, Brock will log it" : "Skipped " + r.skipped) : r.undone ? "Undid " + r.undone : r.already ? r.message : "Done";
    b.message = r.error || ((nn ? "Next: " + nn.label + " · " + nn.main + " at " + nn.at_label : "That's all 4 today.") + "\nToday " + fmt(nt.cal) + " / " + fmt(nt.target_cal) + " cal · " + nt.pro + "g");
    b.addCancelAction("OK"); await b.present();
  }

  // ---------- medium: today ----------
  function mediumToday(w, d) {
    bg(w, P.ink2, P.ink); const f = d.food, g = d.gym;
    const top = w.addStack(); top.centerAlignContent();
    label(top, null, new Date().toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" }), P.dim); top.addSpacer(); T(top, "MO OS", 11, P.orange, "heavy");
    w.addSpacer(8);
    const row = w.addStack(); row.centerAlignContent();
    const L = row.addStack(); L.layoutVertically();
    if (d.next) {
      const a = L.addStack(); a.bottomAlignContent(); T(a, t12(d.next.time), 24, P.text, "heavy"); a.addSpacer(8);
      const chip = a.addStack(); chip.backgroundColor = hex("#ff7a47", 0.18); chip.cornerRadius = 9; chip.setPadding(3, 8, 3, 8); T(chip, inTxt(d.next.in_min), 11, P.orange, "bold");
      T(L, firstName(d.next.title) || "Call", 13, P.dim, "semi");
    } else { T(L, "Done for today", 22, P.text, "heavy"); T(L, "no more calls", 13, P.dim, "semi"); }
    row.addSpacer();
    overlayCenter(row, ring(f.cal / (f.cal_target || 1), P.orange, P.trackDark, 56, 7), new Size(56, 56), k(f.cal), "cal", 13);
    row.addSpacer(10);
    overlayCenter(row, ring(f.protein / (f.protein_target || 1), P.teal, P.trackDark, 56, 7), new Size(56, 56), f.protein + "g", "protein", 13);
    w.addSpacer();
    const b = w.addStack(); b.centerAlignContent();
    const dd = dots(g.days, 130, P.green, P.trackDark, hex("#ffffff", 0.05)); const im = b.addImage(dd.img); im.imageSize = dd.size;
    b.addSpacer(8); T(b, g.week + "/" + g.target, 12, g.week >= g.target ? P.green : P.text, "bold"); b.addSpacer();
    if (d.calls && d.calls.left) T(b, d.calls.left + (d.calls.left === 1 ? " call left" : " calls left"), 11, P.dim, "semi");
  }

  // ---------- large: your day ----------
  function largeDay(w, d) {
    bg(w, P.ink2, P.ink); const f = d.food, g = d.gym;
    const top = w.addStack(); top.topAlignContent();
    const L = top.addStack(); L.layoutVertically();
    label(L, null, new Date().toLocaleDateString([], { weekday: "long", month: "short", day: "numeric" }), P.dim); L.addSpacer(3);
    const left = (d.events || []).filter((e) => !e.past).length;
    T(L, left ? left + (left === 1 ? " thing left" : " things left") : "All done today", 24, P.text, "heavy");
    top.addSpacer();
    overlayCenter(top, ring(f.cal / (f.cal_target || 1), P.orange, P.trackDark, 54, 7), new Size(54, 54), k(f.cal), "cal", 12);
    top.addSpacer(6);
    overlayCenter(top, ring(f.protein / (f.protein_target || 1), P.teal, P.trackDark, 54, 7), new Size(54, 54), f.protein + "g", "prot", 12);
    w.addSpacer(18);

    const evs = (d.events || []).slice();
    let shown = evs.filter((e) => !e.past).slice(0, 5); const done = evs.filter((e) => e.past).slice(-Math.max(0, Math.min(2, 5 - shown.length)));
    shown = done.concat(shown);
    if (!shown.length) T(w, "Nothing on the calendar", 14, P.dim, "semi");
    const nextIdx = shown.findIndex((e) => !e.past);
    shown.forEach((e, i) => {
      const r = w.addStack(); r.centerAlignContent();
      const isNext = i === nextIdx;
      const dot = r.addImage(SFSymbol.named(e.past ? "checkmark.circle.fill" : isNext ? "circle.inset.filled" : "circle").image); dot.imageSize = new Size(13, 13); dot.tintColor = e.past ? P.faint : isNext ? P.orange : P.faint;
      r.addSpacer(9);
      const tm = T(r, t12(e.time), 13, e.past ? P.faint : isNext ? P.orange : P.text, "bold"); tm.font = Font.boldRoundedSystemFont(13);
      r.addSpacer(8); T(r, firstName(e.title) || e.title, 13, e.past ? P.faint : P.text, isNext ? "bold" : "semi", { min: 0.8 });
      if (isNext && d.next && d.next.in_min != null) { r.addSpacer(); T(r, inTxt(d.next.in_min), 11, P.orange, "bold"); }
      w.addSpacer(11);
    });
    w.addSpacer();
    const b = w.addStack(); b.centerAlignContent();
    const dd = dots(g.days, 130, P.green, P.trackDark, hex("#ffffff", 0.05)); const im = b.addImage(dd.img); im.imageSize = dd.size;
    b.addSpacer(8); T(b, "gym " + g.week + "/" + g.target, 12, g.week >= g.target ? P.green : P.dim, "bold"); b.addSpacer();
  }

  // ---------- lock screen ----------
  function lock(w, d, fam) {
    const f = d.food, g = d.gym;
    if (fam === "accessoryCircular") {
      const z = w.addStack(); z.size = new Size(64, 64); z.backgroundImage = ring(g.week / g.target, Color.white(), hex("#ffffff", 0.25), 64, 6); z.layoutVertically();
      z.addSpacer(); const a = z.addStack(); a.addSpacer(); T(a, g.week + "/" + g.target, 15, Color.white(), "heavy"); a.addSpacer();
      const b = z.addStack(); b.addSpacer(); const im = b.addImage(SFSymbol.named("dumbbell.fill").image); im.imageSize = new Size(10, 10); im.tintColor = Color.white(); b.addSpacer(); z.addSpacer(); return;
    }
    if (fam === "accessoryInline") { T(w, (d.next ? t12(d.next.time) + " " + firstName(d.next.title) + " · " : "") + k(f.cal) + " cal", 12, Color.white(), "semi"); return; }
    T(w, d.next ? t12(d.next.time) + "  " + (firstName(d.next.title) || "Call") : "No more calls", 14, Color.white(), "heavy");
    T(w, k(f.cal) + " cal · " + f.protein + "g", 12, Color.white(), "semi");
    T(w, "gym " + g.week + "/" + g.target, 12, Color.white(), "semi");
  }

  if (!config.runsInWidget && args.queryParameters && args.queryParameters.meal) { await mealSheet(); Script.complete(); return; }
  const d = await load();
  const fam = config.widgetFamily || "large";
  const param = String(args.widgetParameter || "").toLowerCase().trim();
  const w = new ListWidget(); w.url = APP; w.refreshAfterDate = new Date(Date.now() + 15 * 60 * 1000);
  // ---- "glass": native widgets. The phone draws the text itself, so it is as sharp as any Apple widget. ----
  // large = recovery, sleep, gym, bulk, food · medium = quote + next calls · small = "glass weather" / "glass coin" (or sol, eth, btc)
  const pk0 = param.replace(/[^a-z]/g, "");
  if (pk0.startsWith("glass") && !fam.startsWith("accessory")) {
    const C = { text: new Color("#ffffff"), dim: new Color("#ffffff", 0.56), faint: new Color("#ffffff", 0.14), line: new Color("#ffffff", 0.09), green: new Color("#9ee6bf"), amber: new Color("#f0d39a"), red: new Color("#f0a4a4"), orange: new Color("#ffb37a"), violet: new Color("#c9b8ff") };
    const F = (size, wt) => wt === "light" ? Font.lightSystemFont(size) : wt === "semi" ? Font.semiboldSystemFont(size) : wt === "bold" ? Font.boldSystemFont(size) : wt === "medium" ? Font.mediumSystemFont(size) : Font.regularSystemFont(size);
    const tx = (st, str, size, wt, color, lines) => { const t = st.addText(String(str)); t.font = F(size, wt); t.textColor = color || C.text; t.lineLimit = lines || 1; t.minimumScaleFactor = 0.6; return t; };
    const row = (st) => { const r = st.addStack(); r.layoutHorizontally(); return r; };
    const col = (st) => { const c = st.addStack(); c.layoutVertically(); return c; };
    const lab = (st, a, b, color, sym) => { const r = row(st); r.centerAlignContent();
      if (sym) { try { const sf = SFSymbol.named(sym); sf.applyFont(Font.semiboldSystemFont(12)); const im = r.addImage(sf.image); im.imageSize = new Size(13, 13); im.tintColor = color || C.dim; r.addSpacer(5); } catch (e) {} }
      tx(r, a.toUpperCase(), 10.5, "semi", color || C.dim); if (b) { r.addSpacer(); tx(r, b, 10.5, "medium", C.dim); } return r; };
    const canvas = (w0, h0) => { const c = new DrawContext(); c.size = new Size(w0, h0); c.opaque = false; c.respectScreenScale = true; return c; };
    const pill = (c, x, y, w0, h0, color) => { const p = new Path(); p.addRoundedRect(new Rect(x, y, Math.max(h0, w0), h0), h0 / 2, h0 / 2); c.addPath(p); c.setFillColor(color); c.fillPath(); };
    const barImg = (w0, frac, color) => { const c = canvas(w0, 5); pill(c, 0, 0, w0, 5, C.faint); if (frac > 0) pill(c, 0, 0, Math.max(5, w0 * Math.min(1, frac)), 5, color); return c.getImage(); };
    const hline = (st) => { const l = st.addStack(); l.size = new Size(0, 1); l.backgroundColor = C.line; l.addSpacer(); };
    const good = (r) => r >= 0.95 ? C.green : r >= 0.8 ? C.amber : C.red;
    const num = (n) => Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    const kind = fam === "small" ? (pk0.slice(5) || "weather") : fam === "large" ? "main" : pk0.slice(5) === "calls" ? "calls" : "top";
    const STAT = ["recovery", "sleep", "gym", "food"];
    const dataKey = fam === "small" && !STAT.includes(kind) ? kind : "main", ck = "moos_native_" + dataKey;
    let D = null;
    try { const r = new Request(APP + "/api/wall?data=" + dataKey); r.headers = { Authorization: "Bearer " + KEY }; r.timeoutInterval = 20; D = await r.loadJSON(); if (D && !D.error) Keychain.set(ck, JSON.stringify(D)); else D = null; } catch (e) {}
    if (!D) { try { D = JSON.parse(Keychain.get(ck)); } catch (e) {} }
    const g = new LinearGradient(); g.colors = [new Color("#2a2634"), new Color("#15131b")]; g.locations = [0, 1]; g.startPoint = new Point(0, 0); g.endPoint = new Point(1, 1); w.backgroundGradient = g;
    w.setPadding(16, 16, 16, 16);
    if (!D) { tx(w, "MO OS", 14, "bold", C.orange); tx(w, "can't reach it right now", 12, "regular", C.dim); }
    else if (kind === "main") {
      const CW = 170, RH = 104;
      const cell = (parent) => { const c = col(parent); c.size = new Size(CW, RH); return c; };
      const vgap = (parent) => { parent.addSpacer(8); const l = parent.addStack(); l.size = new Size(1, RH - 8); l.backgroundColor = C.line; parent.addSpacer(8); };
      // row 1: recovery | sleep
      const r1 = row(w); r1.centerAlignContent();
      const rec = cell(r1); lab(rec, "Recovery"); rec.addSpacer(8);
      const rr = row(rec); rr.centerAlignContent();
      const sc = D.recovery ? D.recovery.score : null, rcol = sc == null ? C.dim : sc >= 67 ? C.green : sc >= 34 ? C.amber : C.red;
      const RS = 64, rc = canvas(RS, RS); rc.drawImageInRect(ring((sc || 0) / 100, rcol, C.faint, RS, 6), new Rect(0, 0, RS, RS));
      rc.setFont(F(16, "bold")); rc.setTextColor(C.text); rc.setTextAlignedCenter(); rc.drawTextInRect(sc == null ? "–" : sc + "%", new Rect(0, RS / 2 - 10, RS, 22));
      const ri = rr.addImage(rc.getImage()); ri.imageSize = new Size(RS, RS); rr.addSpacer(12);
      const stats = col(rr); stats.size = new Size(CW - RS - 12, RS);
      const stat = (k, v, u) => { const r = row(stats); r.bottomAlignContent(); tx(r, k, 9.5, "medium", C.dim); r.addSpacer(); tx(r, v == null ? "–" : v, 13.5, "semi"); if (u) { r.addSpacer(2); tx(r, u, 9, "regular", C.dim); } };
      stat("STRAIN", D.strain); stats.addSpacer(); stat("HRV", D.recovery && D.recovery.hrv, "ms"); stats.addSpacer(); stat("RHR", D.recovery && D.recovery.rhr, "bpm");
      rec.addSpacer();
      vgap(r1);
      const sl = cell(r1), S = D.sleep; lab(sl, "Sleep", S && S.performance != null ? S.performance + "%" : null); sl.addSpacer(4);
      const sr = row(sl); sr.bottomAlignContent();
      const sL = col(sr); const sn = row(sL); sn.bottomAlignContent();
      tx(sn, S ? S.asleep_h : "–", 34, "light", S ? (S.asleep_h >= 7.5 ? C.green : S.asleep_h >= 6.5 ? C.amber : C.red) : C.dim); sn.addSpacer(3); tx(sn, "h", 15, "regular", C.dim);
      const t12 = (hm) => { if (!hm) return ""; let [h0, m0] = hm.split(":").map(Number); const ap = h0 < 12 ? "am" : "pm"; h0 = h0 % 12 || 12; return h0 + ":" + String(m0).padStart(2, "0") + ap; };
      sL.addSpacer(3); tx(sL, S ? t12(S.bed.time) + " – " + t12(S.woke.time) : "", 9.5, "regular", C.dim);
      sr.addSpacer();
      const nights = D.nights || [], mx = Math.max(9, ...nights), BW = 6, BG = 3, BH = 44, bc = canvas(nights.length * (BW + BG), BH);
      nights.forEach((n, i) => { const hh = Math.max(4, BH * n / mx), p = new Path(); p.addRoundedRect(new Rect(i * (BW + BG), BH - hh, BW, hh), 2, 2); bc.addPath(p); bc.setFillColor(n >= 7.5 ? C.green : n >= 6.5 ? C.amber : C.red); bc.fillPath(); });
      const bi = sr.addImage(bc.getImage()); bi.imageSize = new Size(nights.length * (BW + BG), BH);
      sl.addSpacer();
      w.addSpacer(7); hline(w); w.addSpacer(9);
      // row 2: gym | bulk
      const r2 = row(w); r2.centerAlignContent();
      const gy = cell(r2); lab(gy, "Gym this week"); gy.addSpacer(2);
      const n = D.gym.filter((x) => x.done).length, exp = D.gym_goal * (D.dow + 1) / 7;
      const gn = row(gy); gn.bottomAlignContent(); tx(gn, n, 34, "light", n >= exp - 0.5 ? C.green : n >= exp - 1.5 ? C.amber : C.red); gn.addSpacer(4); tx(gn, "/ " + D.gym_goal, 15, "regular", C.dim);
      gy.addSpacer();
      const dc = canvas(CW, 30), dd = 15, step = (CW - dd) / 6;
      D.gym.forEach((x, i) => { const missed = !x.done && !x.future && !x.today, cx = i * step; const p = new Path(); p.addEllipse(new Rect(cx + 0.75, 0.75, dd - 1.5, dd - 1.5)); dc.addPath(p);
        if (x.done || missed) { dc.setFillColor(x.done ? C.green : new Color("#f0a4a4", 0.75)); dc.fillPath(); } else { dc.setStrokeColor(new Color("#ffffff", x.today ? 0.85 : 0.24)); dc.setLineWidth(1.5); dc.strokePath(); }
        dc.setFont(F(8.5, x.today ? "bold" : "regular")); dc.setTextColor(x.today ? C.text : C.dim); dc.setTextAlignedCenter(); dc.drawTextInRect("MTWTFSS"[i], new Rect(cx - 4, 18, dd + 8, 12)); });
      const di = gy.addImage(dc.getImage()); di.imageSize = new Size(CW, 30);
      vgap(r2);
      const bu = cell(r2), Bk = D.bulk; lab(bu, "Weight"); bu.addSpacer(2);
      const bn = row(bu); bn.bottomAlignContent(); tx(bn, Bk ? Bk.lb : "–", 34, "light"); bn.addSpacer(3); tx(bn, "lb", 15, "regular", C.dim);
      bu.addSpacer();
      const bp = Bk ? Math.max(0, Math.min(1, (Bk.lb - Bk.start) / (Bk.goal - Bk.start))) : 0; const pi = bu.addImage(barImg(CW, Math.max(0.03, bp), C.green)); pi.imageSize = new Size(CW, 5);
      bu.addSpacer(5); const bl = row(bu); tx(bl, Bk ? Bk.start : "", 9.5, "regular", C.dim); bl.addSpacer(); tx(bl, Bk && Bk.wk != null ? (Bk.wk >= 0 ? "+" : "") + Bk.wk + " lb this week" : "", 9.5, "semi"); bl.addSpacer(); tx(bl, Bk ? Bk.goal : "", 9.5, "regular", C.dim);
      w.addSpacer(9); hline(w); w.addSpacer(9);
      // row 3: food
      const f = D.food, pace = Math.max(0.05, Math.min(1, (D.hour - 9) / 14)), st = (v, t) => { const r = t ? v / t : 0; return r >= pace - 0.08 ? C.green : r >= pace - 0.25 ? C.amber : C.red; };
      const done = f.week.filter((x, i) => i < D.dow && x.cal > 0), avg = (k) => Math.round(done.reduce((a, x) => a + x[k], 0) / done.length);
      lab(w, "Food today", done.length ? "week avg " + num(avg("cal")) + " · " + avg("pro") + "g" : null, C.orange); w.addSpacer(8);
      const fr = row(w); fr.bottomAlignContent();
      const LW = 208, fl = col(fr); fl.size = new Size(LW, 62);
      const frow = (name, v, t, unit) => { const r = row(fl); r.bottomAlignContent(); tx(r, name, 12.5, "semi"); r.addSpacer(); tx(r, num(v), 12.5, "bold", st(v, t)); r.addSpacer(3); tx(r, "/ " + num(t) + unit, 12.5, "regular", C.dim); fl.addSpacer(5); const im = fl.addImage(barImg(LW, v / t, st(v, t))); im.imageSize = new Size(LW, 5); };
      frow("Calories", f.cal, f.cal_t, ""); fl.addSpacer(); frow("Protein", f.pro, f.pro_t, "g");
      fr.addSpacer();
      const WB = 13, WG = 6, WH = 36, wc = canvas(7 * WB + 6 * WG, WH + 14);
      f.week.forEach((x, i) => { const r = x.cal / f.cal_t, today = i === D.dow, x0 = i * (WB + WG), fut = i > D.dow; let p = new Path(); p.addRoundedRect(new Rect(x0, 0, WB, WH), 3, 3); wc.addPath(p); wc.setFillColor(new Color("#ffffff", fut ? 0.06 : 0.13)); wc.fillPath();
        if (x.cal > 0) { const hh = Math.max(4, WH * Math.min(1, r)); p = new Path(); p.addRoundedRect(new Rect(x0, WH - hh, WB, hh), 3, 3); wc.addPath(p); wc.setFillColor(today ? st(x.cal, f.cal_t) : good(r)); wc.fillPath(); }
        wc.setFont(F(8.5, today ? "bold" : "regular")); wc.setTextColor(today ? C.text : new Color("#ffffff", fut ? 0.3 : 0.56)); wc.setTextAlignedCenter(); wc.drawTextInRect("MTWTFSS"[i], new Rect(x0 - 4, WH + 3, WB + 8, 12)); });
      const wi = fr.addImage(wc.getImage()); wi.imageSize = new Size(7 * WB + 6 * WG, WH + 14);
    } else if (kind === "top") {
      // the reminder: one serif line, centred, nothing else
      w.setPadding(10, 18, 14, 18);
      const q = (D.quote && D.quote.t) || "", L = q.length;
      w.addSpacer();
      const qr = row(w); qr.addSpacer(); const qm = qr.addText("“"); qm.font = new Font("Georgia-Bold", 30); qm.textColor = new Color("#c9b8ff", 0.8); qm.lineLimit = 1; qr.addSpacer();
      w.addSpacer(-13);
      const tr = row(w); tr.addSpacer(); const qt = tr.addText(q); qt.font = new Font("Georgia", L > 150 ? 17 : L > 105 ? 20 : L > 60 ? 23 : 27); qt.textColor = new Color("#f7f3ff"); qt.lineLimit = 5; qt.minimumScaleFactor = 0.6; qt.centerAlignText(); tr.addSpacer();
      w.addSpacer();
    } else if (kind === "calls") {
      // next calls: one call gets the whole card, two or three become a list
      w.setPadding(16, 20, 16, 20);
      const evs = (D.events || []).slice(0, 3);
      const startOf = (e) => { const m = /(\d+):(\d+)\s*(AM|PM)/i.exec(e.time || ""); if (!m) return null; const dt = new Date(); let h0 = Number(m[1]) % 12; if (/pm/i.test(m[3])) h0 += 12; dt.setHours(h0, Number(m[2]), 0, 0); return dt; };
      const until = (st, e, size) => { const dt = startOf(e); if (!dt) return; if (dt.getTime() <= Date.now()) { tx(st, "now", size, "semi", C.green); return; } tx(st, "in ", size, "medium", C.violet); const rd = st.addDate(dt); rd.applyRelativeStyle(); rd.font = F(size, "semi"); rd.textColor = C.violet; rd.lineLimit = 1; };
      const cut = (t, n) => t.length > n ? t.slice(0, n - 1).trim() + "…" : t;
      lab(w, "Next calls", evs.length ? D.calls_left + " left today" : null, C.violet, "phone.fill");
      if (!evs.length) {
        w.addSpacer(); const r = row(w); r.addSpacer(); tx(r, "All clear", 22, "semi"); r.addSpacer();
        w.addSpacer(3); const r2 = row(w); r2.addSpacer(); tx(r2, "no more calls today", 12.5, "regular", C.dim); r2.addSpacer(); w.addSpacer();
      } else if (evs.length === 1) {
        const e = evs[0]; w.addSpacer();
        const tt = tx(w, cut(e.title, 56), 21, "semi", C.text, 2); tt.minimumScaleFactor = 0.85;
        w.addSpacer(5); tx(w, e.time, 13.5, "regular", C.dim);
        w.addSpacer();
        const br = row(w); br.centerAlignContent(); const dot = br.addStack(); dot.size = new Size(7, 7); dot.cornerRadius = 3.5; dot.backgroundColor = C.violet; br.addSpacer(7); until(br, e, 13); br.addSpacer();
      } else {
        evs.forEach((e, i) => { w.addSpacer(); const r = row(w); r.centerAlignContent();
          const b = r.addStack(); b.size = new Size(3, evs.length > 2 ? 28 : 34); b.backgroundColor = i ? new Color("#ffffff", 0.2) : C.violet; b.cornerRadius = 1.5; r.addSpacer(11);
          const c = col(r); const tt = tx(c, cut(e.title, i ? 40 : 30), evs.length > 2 ? 13.5 : 15, "semi", i ? new Color("#ffffff", 0.86) : C.text); tt.minimumScaleFactor = 1; c.addSpacer(1); tx(c, e.time, evs.length > 2 ? 10.5 : 11.5, "regular", C.dim);
          r.addSpacer(); if (!i) until(r, e, 11.5); });
      }
    } else if (fam === "small" && kind === "recovery") {
      const IW = 150, sc = D.recovery ? D.recovery.score : null, rcol = sc == null ? C.dim : sc >= 67 ? C.green : sc >= 34 ? C.amber : C.red;
      lab(w, "Recovery", null, rcol, "heart.fill"); w.addSpacer(8);
      const RS = 86, rc = canvas(RS, RS); rc.drawImageInRect(ring((sc || 0) / 100, rcol, C.faint, RS, 8), new Rect(0, 0, RS, RS));
      rc.setFont(F(22, "bold")); rc.setTextColor(C.text); rc.setTextAlignedCenter(); rc.drawTextInRect(sc == null ? "–" : sc + "%", new Rect(0, RS / 2 - 14, RS, 30));
      const rr = row(w); rr.addSpacer(); const ri = rr.addImage(rc.getImage()); ri.imageSize = new Size(RS, RS); rr.addSpacer();
      w.addSpacer();
      const br = row(w); br.addSpacer(); tx(br, "HRV " + (D.recovery ? D.recovery.hrv : "–") + "  ·  RHR " + (D.recovery ? D.recovery.rhr : "–"), 10.5, "medium", C.dim); br.addSpacer();
    } else if (fam === "small" && kind === "sleep") {
      const IW = 150, S = D.sleep, col2 = S ? (S.asleep_h >= 7.5 ? C.green : S.asleep_h >= 6.5 ? C.amber : C.red) : C.dim;
      lab(w, "Sleep", S && S.performance != null ? S.performance + "%" : null, new Color("#b9b4ff"), "moon.fill"); w.addSpacer(4);
      const sn = row(w); sn.bottomAlignContent(); tx(sn, S ? S.asleep_h : "–", 42, "light", col2); sn.addSpacer(3); tx(sn, "h", 17, "regular", C.dim);
      const t12 = (hm) => { if (!hm) return ""; let [h0, m0] = hm.split(":").map(Number); const ap = h0 < 12 ? "am" : "pm"; h0 = h0 % 12 || 12; return h0 + ":" + String(m0).padStart(2, "0") + ap; };
      tx(w, S ? t12(S.bed.time) + " – " + t12(S.woke.time) : "", 10.5, "regular", C.dim);
      w.addSpacer();
      const nights = D.nights || [], mx = Math.max(9, ...nights), n7 = Math.max(1, nights.length), BG = 7, BW = (IW - BG * (n7 - 1)) / n7, BH = 40, bc = canvas(IW, BH);
      nights.forEach((n, i) => { const hh = Math.max(5, BH * n / mx), p = new Path(); p.addRoundedRect(new Rect(i * (BW + BG), BH - hh, BW, hh), 3, 3); bc.addPath(p); bc.setFillColor(n >= 7.5 ? C.green : n >= 6.5 ? C.amber : C.red); bc.fillPath(); });
      const bi = w.addImage(bc.getImage()); bi.imageSize = new Size(IW, BH);
    } else if (fam === "small" && kind === "gym") {
      const IW = 150, n = D.gym.filter((x) => x.done).length, goal = D.gym_goal || 5, exp = goal * (D.dow + 1) / 7, Bk = D.bulk, gc = n >= exp - 0.5 ? C.green : n >= exp - 1.5 ? C.amber : C.red;
      lab(w, "Gym", Bk ? Bk.lb + " lb" : null, new Color("#9fd0ff"), "dumbbell.fill");
      w.addSpacer();
      const gn = row(w); gn.centerAlignContent(); tx(gn, n, 46, "light", gc); gn.addSpacer(9);
      const gl = col(gn); tx(gl, "of " + goal, 15, "semi"); gl.addSpacer(1); tx(gl, "this week", 10.5, "regular", C.dim); gn.addSpacer();
      w.addSpacer(6);
      // one segment per session in the goal
      const SG = 4, SW0 = (IW - SG * (goal - 1)) / goal, sc0 = canvas(IW, 5);
      for (let i = 0; i < goal; i++) { const p = new Path(); p.addRoundedRect(new Rect(i * (SW0 + SG), 0, SW0, 5), 2.5, 2.5); sc0.addPath(p); sc0.setFillColor(i < n ? gc : C.faint); sc0.fillPath(); }
      const s0 = w.addImage(sc0.getImage()); s0.imageSize = new Size(IW, 5);
      w.addSpacer();
      // the week, letter inside each day
      const dd = 16, step = (IW - dd) / 6, dc = canvas(IW, dd);
      D.gym.forEach((x, i) => { const missed = !x.done && !x.future && !x.today, cx = i * step; const p = new Path(); p.addEllipse(new Rect(cx + 0.75, 0.75, dd - 1.5, dd - 1.5)); dc.addPath(p);
        if (x.done) { dc.setFillColor(C.green); dc.fillPath(); } else if (missed) { dc.setFillColor(new Color("#ffffff", 0.08)); dc.fillPath(); } else { dc.setStrokeColor(new Color("#ffffff", x.today ? 0.9 : 0.2)); dc.setLineWidth(1.5); dc.strokePath(); }
        dc.setFont(F(8.5, x.done || x.today ? "bold" : "medium")); dc.setTextColor(x.done ? new Color("#12241b") : x.today ? C.text : new Color("#ffffff", missed ? 0.35 : 0.5)); dc.setTextAlignedCenter(); dc.drawTextInRect("MTWTFSS"[i], new Rect(cx, (dd - 11) / 2, dd, 11)); });
      const di = w.addImage(dc.getImage()); di.imageSize = new Size(IW, dd);
    } else if (fam === "small" && kind === "food") {
      // two rings: calories and protein, number inside, target underneath
      const f = D.food, pace = Math.max(0.05, Math.min(1, (D.hour - 9) / 14)), st = (v, t) => { const r = t ? v / t : 0; return r >= pace - 0.08 ? C.green : r >= pace - 0.25 ? C.amber : C.red; };
      const left = Math.max(0, f.cal_t - f.cal);
      lab(w, "Food", left ? num(left) + " left" : "done", C.orange, "fork.knife");
      w.addSpacer();
      const RS = 66, rr = row(w); rr.topAlignContent();
      const one = (val, v, t, cap) => { const c = col(rr); c.size = new Size(RS, RS + 18);
        const rc = canvas(RS, RS); rc.drawImageInRect(ring(t ? v / t : 0, st(v, t), C.faint, RS, 6.5), new Rect(0, 0, RS, RS));
        rc.setFont(F(val.length > 4 ? 15 : 17, "semi")); rc.setTextColor(C.text); rc.setTextAlignedCenter(); rc.drawTextInRect(val, new Rect(0, RS / 2 - 10.5, RS, 22));
        const im = c.addImage(rc.getImage()); im.imageSize = new Size(RS, RS); c.addSpacer(5);
        const cr = row(c); cr.addSpacer(); tx(cr, cap, 10, "medium", C.dim); cr.addSpacer(); };
      one(num(f.cal), f.cal, f.cal_t, "of " + num(f.cal_t)); rr.addSpacer(); one(f.pro + "g", f.pro, f.pro_t, "of " + f.pro_t + "g");
      w.addSpacer(2);
    } else if (D.kind === "weather") {
      w.setPadding(15, 15, 15, 15);
      const r = row(w); r.centerAlignContent(); tx(r, D.place.toUpperCase(), 10, "semi", C.dim); r.addSpacer();
      const dc = canvas(14, 14), p = new Path(); p.addEllipse(new Rect(0, 0, 14, 14)); dc.addPath(p); dc.setFillColor(D.clear ? new Color(D.day ? "#f6cf7a" : "#cfd3ff") : D.cloudy ? new Color("#b9bdd0") : new Color("#8fb7ff")); dc.fillPath(); const im = r.addImage(dc.getImage()); im.imageSize = new Size(14, 14);
      w.addSpacer(2); tx(w, D.temp + "°", 50, "light"); w.addSpacer(); tx(w, D.cond, 14, "semi"); w.addSpacer(2); tx(w, "H " + D.hi + "°   L " + D.lo + "°", 12, "regular", C.dim);
    } else {
      w.setPadding(15, 15, 15, 15);
      const up = D.change >= 0, cc = up ? C.green : C.red;
      // coin logo, kept on the phone after the first download
      let logo = null; const lfm = FileManager.local(), lp = lfm.joinPath(lfm.cacheDirectory(), "moos-coin-" + D.kind + ".png");
      try { if (lfm.fileExists(lp)) logo = lfm.readImage(lp); else { const lr = new Request("https://assets.coincap.io/assets/icons/" + D.kind + "@2x.png"); lr.timeoutInterval = 10; logo = await lr.loadImage(); lfm.writeImage(lp, logo); } } catch (e) {}
      const r = row(w); r.centerAlignContent();
      if (logo) { const li = r.addImage(logo); li.imageSize = new Size(20, 20); li.cornerRadius = 10; r.addSpacer(6); }
      tx(r, D.name.toUpperCase(), 10, "semi", C.dim); r.addSpacer(); tx(r, "24h", 10, "regular", C.dim);
      w.addSpacer(4); tx(w, "$" + (D.price >= 1000 ? num(D.price) : D.price.toFixed(2)), 31, "light"); w.addSpacer(2); tx(w, (up ? "+" : "") + D.change.toFixed(2) + "%", 13, "bold", cc); w.addSpacer();
      const SW = 150, SH = 42, sc2 = canvas(SW, SH), pts = D.pts || [], lo = Math.min(...pts), hi = Math.max(...pts), pth = new Path();
      pts.forEach((v, i) => { const pt = new Point(i / (pts.length - 1) * SW, SH - 3 - (hi === lo ? 0.5 : (v - lo) / (hi - lo)) * (SH - 6)); i ? pth.addLine(pt) : pth.move(pt); });
      sc2.addPath(pth); sc2.setStrokeColor(cc); sc2.setLineWidth(2); sc2.strokePath(); const si = w.addImage(sc2.getImage()); si.imageSize = new Size(SW, SH);
    }
    if (config.runsInWidget) Script.setWidget(w); else if (fam === "large") await w.presentLarge(); else if (fam === "small") await w.presentSmall(); else await w.presentMedium();
    Script.complete(); return;
  }

  // "glass": the widget is a picture drawn by MO OS, same look as the lock screen. Medium = quote + calls, large = body + food.
  // "clear": the same cards in white on nothing, for the iPhone's Clear icon style (the phone supplies the glass).
  const pk = param.replace(/[^a-z]/g, "");
  // small size: "glass weather", "glass sol", "glass eth", "glass btc"
  if ((pk.startsWith("glass") || pk === "clear") && !fam.startsWith("accessory")) {
    const which = fam === "small" ? (pk.slice(5) || "weather") : fam === "large" ? "main" : "top", clear = pk === "clear";
    const fm = FileManager.local(), cache = fm.joinPath(fm.cacheDirectory(), "moos-" + pk + "-" + which + ".png");
    let img = null;
    try { const r = new Request(APP + "/api/wall?widget=" + which + (clear ? "&mono=1" : "")); r.headers = { Authorization: "Bearer " + KEY }; r.timeoutInterval = 20; img = await r.loadImage(); fm.writeImage(cache, img); }
    catch (e) { if (fm.fileExists(cache)) img = fm.readImage(cache); }
    w.setPadding(0, 0, 0, 0);
    if (!img) { w.setPadding(14, 14, 14, 14); T(w, "MO OS", 14, P.orange, "heavy"); T(w, "can't reach it right now", 12, P.dim, "semi"); }
    else if (clear) { const i = w.addImage(img); i.applyFillingContentMode(); i.centerAlignImage(); }
    else { w.backgroundColor = new Color("#000000"); w.backgroundImage = img; }
    if (config.runsInWidget) Script.setWidget(w); else if (fam === "large") await w.presentLarge(); else if (fam === "small") await w.presentSmall(); else await w.presentMedium();
    Script.complete(); return;
  }
  if (!d) { bg(w, P.ink2, P.ink); w.setPadding(14, 14, 14, 14); T(w, "MO OS", 14, P.orange, "heavy"); T(w, "can't reach it right now", 12, P.dim, "semi"); }
  else if (fam.startsWith("accessory")) lock(w, d, fam);
  else {
    // the Parameter works on every size: food, gym, next, now, smart, today, day
    const one = { food: smallMeal, meal: smallMeal, eat: smallMeal, gym: smallGym, next: smallNext, now: smallNow };
    const p = param.replace(/[^a-z]/g, "");
    if ((p === "meal" || p === "eat" || p === "food") && fam === "medium") { w.setPadding(16, 18, 16, 18); mediumMeal(w, d); }
    else if (one[p] || p === "smart" || (fam === "small" && !p)) {
      w.setPadding(fam === "small" ? 16 : 20, fam === "small" ? 16 : 22, fam === "small" ? 16 : 20, fam === "small" ? 16 : 22);
      one[one[p] ? p : smart(d)](w, d);
    } else if (p === "today" || (fam === "medium" && p !== "day")) { w.setPadding(16, 18, 16, 18); mediumToday(w, d); }
    else { w.setPadding(20, 20, 18, 20); largeDay(w, d); }
  }

  if (config.runsInWidget) Script.setWidget(w);
  else if (fam === "small") await w.presentSmall(); else if (fam === "medium") await w.presentMedium(); else await w.presentLarge();
  Script.complete();
};
