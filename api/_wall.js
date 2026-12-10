// Draws Mo's phone wallpaper: a black screen with his day on it (calls, recovery, sleep, gym, bulk, food).
// A Shortcut on the phone fetches /api/wall and sets it as the wallpaper. Read-only.
import { readFile } from 'fs/promises';
import satori from 'satori';
import { Resvg } from '@resvg/resvg-js';
import sharp from 'sharp';
import { whoopSummary } from './_whoop.js';
import { healthSummary } from './_health.js';
import { hevySummary } from './_hevy.js';
import { calendarToday } from './_cal.js';
import QUOTES from './_quotes.js';

const safe = (p) => p.catch((e) => ({ error: String((e && e.message) || e) }));
const GREEN = '#9ee6bf', AMBER = '#f0d39a', RED = '#f0a4a4', DIM = 'rgba(255,255,255,.55)', FAINT = 'rgba(255,255,255,.14)';
const rate = (r) => (r >= 0.95 ? GREEN : r >= 0.8 ? AMBER : RED);
const pad = (n) => String(n).padStart(2, '0');
const iso = (d) => d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate());
const t12 = (hm) => { if (!hm) return ''; let [h, m] = hm.split(':').map(Number); const ap = h < 12 ? 'AM' : 'PM'; h = h % 12 || 12; return h + ':' + pad(m) + ' ' + ap; };
const offMin = (off) => { const m = /^([+-])(\d\d):(\d\d)$/.exec(off || ''); return m ? (m[1] === '-' ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3])) : 0; };

export async function wallData() {
  const [whoop, food, hevy] = await Promise.all([safe(whoopSummary(8)), safe(healthSummary(9)), safe(hevySummary(30))]);
  const tz = (whoop && !whoop.error && whoop.tz_offset) || '-08:00';
  const cal = await safe(calendarToday(tz, 0));
  // "now" on Mo's own clock, read with the UTC getters
  const now = new Date(Date.now() + offMin(tz) * 6e4);
  const today = iso(now), dow = (now.getUTCDay() + 6) % 7;
  const week = [...Array(7)].map((_, i) => iso(new Date(now.getTime() + (i - dow) * 864e5)));
  const skip = /^(sleep|wake|xx|lunch|gym|food|eat|dinner|breakfast|snack|night|morning|block|busy|focus|flex|personal|commute|prayer|walk)\b|blocked|no calls before|flex block|routine|lights out/i;
  const clean = (t) => String(t || '').replace(/^[^A-Za-z0-9]+/, '').trim();
  const ev = (cal && !cal.error ? cal.events : []).map((e) => ({ ...e, title: clean(e.title) })).filter((e) => e.title && !skip.test(e.title));
  const left = ev.filter((e) => !e.past);
  const T = (food && food.targets) || {};
  const fdays = Object.fromEntries(((food && food.days) || []).map((x) => [x.date, x]));
  const gymDays = new Set(((hevy && hevy.workouts) || []).map((w) => w.date));
  ((whoop && whoop.workouts) || []).forEach((w) => { if (/weight|strength|lift|powerlift/i.test(w.sport || '')) gymDays.add(w.date); });
  const W = whoop && !whoop.error ? whoop : {};
  const bulk = (food && food.food_plan && food.food_plan.bulk) || null;
  return {
    day: now.getUTCDate(), month: now.toLocaleString('en-US', { month: 'long', timeZone: 'UTC' }), weekday: now.toLocaleString('en-US', { weekday: 'long', timeZone: 'UTC' }),
    time: t12(pad(now.getUTCHours()) + ':' + pad(now.getUTCMinutes())), dow,
    calls_left: left.length, events: left.slice(0, 3).map((e) => ({ title: e.title, time: t12(e.start) + (e.end ? ' – ' + t12(e.end) : '') })),
    recovery: (W.today && W.today.recovery) || null, strain: (W.today && W.today.strain && W.today.strain.strain) ?? null,
    sleep: (W.today && W.today.sleep) || null,
    nights: (W.sleep || []).slice(0, 7).reverse().map((s) => s.asleep_h || 0),
    gym: week.map((k, i) => ({ done: gymDays.has(k), future: i > dow, today: i === dow })), gym_goal: T.workouts_per_week || 5,
    bulk: bulk ? { lb: bulk.latest_weight_lb, start: bulk.start_weight_lb, goal: bulk.goal_weight_lb, wk: food.weekly_change_lb } : null,
    food: { cal: (fdays[today] || {}).calories || 0, pro: (fdays[today] || {}).protein || 0, cal_t: T.calories || 3000, pro_t: T.protein || 150,
      week: week.map((k) => ({ cal: (fdays[k] || {}).calories || 0, pro: (fdays[k] || {}).protein || 0 })) },
    quote: QUOTES.length ? QUOTES[(Math.floor(Date.now() / 900000) * 37) % QUOTES.length] : null, // a new one every 15 minutes
    hour: now.getUTCHours() + now.getUTCMinutes() / 60
  };
}

// tiny element helper: satori wants every box with children to be display:flex
const h = (type, style, ...kids) => ({ type, props: { style: type === 'div' ? { display: 'flex', ...style } : style, children: kids.flat().filter((k) => k !== null && k !== undefined && k !== false) } });
const el = (type, props) => ({ type, props });

let bgCache;
const bgFile = (n) => readFile(new URL(n === 'home' ? './_bg/home.jpg' : n === 'blur' ? './_bg/bg-blur.jpg' : './_bg/bg.jpg', import.meta.url));
async function loadBg() {
  if (!bgCache) {
    const [full, blur, home] = await Promise.all([bgFile('lock'), bgFile('blur'), bgFile('home')]);
    const uri = (b) => 'data:image/jpeg;base64,' + b.toString('base64');
    bgCache = { full: uri(full), blur: uri(blur), home: uri(home) };
  }
  return bgCache;
}
// The bare backgrounds (no numbers on them): 'home' = soft blurred sky for the home screen, 'lock' = the mountain.
export const plainBg = (which) => bgFile(which === 'home' ? 'home' : 'lock');
let fonts;
async function loadFonts() {
  if (!fonts) {
    const files = [[300, new URL('./_fonts/inter-300.woff', import.meta.url)], [400, new URL('./_fonts/inter-400.woff', import.meta.url)], [600, new URL('./_fonts/inter-600.woff', import.meta.url)], [700, new URL('./_fonts/inter-700.woff', import.meta.url)]];
    fonts = await Promise.all(files.map(async ([weight, url]) => ({ name: 'Inter', weight, style: 'normal', data: await readFile(url) })));
  }
  return fonts;
}

export async function renderWall(d, opts = {}) {
  // widget = one home screen widget instead of the whole lock screen: 'top' (medium: quote + calls) or 'main' (large: the rest)
  const wd = opts.widget === 'top' || opts.widget === 'main' ? opts.widget : null;
  const W = wd ? 1176 : Math.min(2000, Math.max(600, Number(opts.w) || 1320));
  const H = wd ? (wd === 'top' ? 549 : 1173) : // measured on Mo's phone: the large widget is square, 392pt at 3x
    Math.min(4000, Math.max(1200, Number(opts.h) || 2868));
  const full = opts.layout !== 'compact'; // full = every card, for a small lock screen clock. compact fits under the tall clock.
  // packed = the lock screen: every card ends above the line where the music player and notifications start (about 597 of 874)
  const packed = !wd && full && !opts.top;
  const s = wd ? W / 364 : W / 402, px = (n) => Math.round(n * s);
  const top = wd ? 0 : px(Number(opts.top) || 0);
  const gap = px(packed ? 10 : 10), side = wd ? 0 : px(16), colW = Math.floor((W - 2 * side - gap) / 2), fullW = W - 2 * side;
  const P = px(packed ? 13 : full ? 15 : 13), B = Math.max(1, px(0.5));
  // satori sizes are content-box, so take padding and border off the outer size
  const mono = !!(wd && opts.mono); // white on clear, for the iPhone's Clear icon style: the phone supplies the glass
  const glass = opts.bg !== 'black';
  const tint = mono ? 'rgba(255,255,255,.07)' : !glass ? 'linear-gradient(160deg,#18181b,#0b0b0d)' : wd ? 'linear-gradient(165deg,rgba(255,255,255,.10),rgba(0,0,0,.34))' : 'linear-gradient(165deg,rgba(255,255,255,.09),rgba(0,0,0,.46))';
  const card = (w, hgt, ...kids) => ({ w, hgt, inner: h('div', { width: w - 2 * P - 2 * B, height: hgt - 2 * P - 2 * B, flexDirection: 'column', padding: P, borderRadius: px(24), background: tint, border: B + 'px solid rgba(255,255,255,' + (glass ? '.17' : '.10') + ')' }, ...kids) });
  const label = (t, color = DIM, right = null) => h('div', { justifyContent: 'space-between', fontSize: px(10.5), fontWeight: 600, letterSpacing: px(0.4), color }, h('div', {}, t.toUpperCase()), right ? h('div', { color: DIM, fontWeight: 400 }, right) : null);
  const big = (t, color, unit, size = 40) => h('div', { alignItems: 'baseline', fontSize: px(size), fontWeight: 300, letterSpacing: -px(1.2), lineHeight: 1.05, color, marginTop: px(2) }, h('div', {}, String(t)), unit ? h('div', { fontSize: px(size * 0.42), color: DIM, letterSpacing: 0, marginLeft: px(3) }, unit) : null);
  const rowH = wd ? px(120) : px(packed ? 96 : full ? 106 : 98);

  // calls
  const evs = d.events.slice(0, packed && d.calls_left <= 1 ? 1 : 2);
  const calls = card(fullW, wd ? px(82) : px(packed ? 70 : full ? 84 : 80),
    h('div', { flex: 1, alignItems: 'center', marginTop: packed ? -px(4) : 0 },
      // no date here: the phone already shows it above the clock
      h('div', { flexDirection: 'column', width: px(84), justifyContent: 'center' },
        h('div', { fontSize: px(packed ? 30 : 34), fontWeight: 300, lineHeight: 1, letterSpacing: -px(1) }, String(d.calls_left)),
        h('div', { fontSize: px(10.5), color: DIM, marginTop: px(packed ? 5 : 4) }, d.calls_left === 1 ? 'call left' : 'calls left')),
      h('div', { flexDirection: 'column', flex: 1, justifyContent: 'center' },
        evs.length ? evs.map((e, i) => h('div', { marginTop: i ? px(5) : 0, alignItems: 'stretch' },
          h('div', { width: px(2.5), borderRadius: px(2), background: i === 0 ? '#c9b8ff' : 'rgba(255,255,255,.25)', marginRight: px(8) }),
          h('div', { flexDirection: 'column', width: px(240) },
            h('div', { fontSize: px(12), fontWeight: 600, lineHeight: 1.2 }, e.title.length > 34 ? e.title.slice(0, 33).trim() + '…' : e.title),
            h('div', { fontSize: px(10), color: DIM, lineHeight: 1.2 }, e.time))))
          : h('div', { fontSize: px(13), color: DIM }, 'Nothing left today'))));

  // recovery ring
  const rec = d.recovery, score = rec ? rec.score : null, rc = score == null ? DIM : score >= 67 ? GREEN : score >= 34 ? AMBER : RED;
  const R = px(full ? 27 : 23), SW = px(5.5), box = 2 * R + SW + 2, C = 2 * Math.PI * R;
  const ring = h('div', { position: 'relative', width: box, height: box, alignItems: 'center', justifyContent: 'center' },
    el('svg', { width: box, height: box, viewBox: `0 0 ${box} ${box}`, style: { position: 'absolute', top: 0, left: 0 }, children: [
      el('circle', { cx: box / 2, cy: box / 2, r: R, fill: 'none', stroke: 'rgba(255,255,255,0.14)', strokeWidth: SW }),
      el('circle', { cx: box / 2, cy: box / 2, r: R, fill: 'none', stroke: rc, strokeWidth: SW, strokeLinecap: 'round', strokeDasharray: `${C * (score || 0) / 100} ${C}`, transform: `rotate(-90 ${box / 2} ${box / 2})` })] }),
    h('div', { fontSize: px(full ? 16 : 14), fontWeight: 700 }, score == null ? '–' : score + '%'));
  const stat = (k, v, u) => h('div', { flexDirection: 'column', marginBottom: px(4) }, h('div', { fontSize: px(8.5), color: DIM, letterSpacing: px(0.4) }, k), h('div', { alignItems: 'baseline', fontSize: px(14), fontWeight: 600 }, h('div', {}, v == null ? '–' : String(v)), u ? h('div', { fontSize: px(9), color: DIM, fontWeight: 400, marginLeft: px(2) }, u) : null));
  // one line per number; sleep has its own card, so it is not repeated here
  const srow = (k, v, u) => h('div', { justifyContent: 'space-between', alignItems: 'baseline', width: px(74), marginBottom: px(5) }, h('div', { fontSize: px(9), color: DIM, letterSpacing: px(0.4) }, k), h('div', { alignItems: 'baseline', fontSize: px(13.5), fontWeight: 600 }, h('div', {}, v == null ? '–' : String(v)), u ? h('div', { fontSize: px(8.5), color: DIM, fontWeight: 400, marginLeft: px(2) }, u) : null));
  const recovery = card(colW, rowH, label('Recovery'),
    h('div', { flex: 1, alignItems: 'center', justifyContent: 'space-between', marginTop: px(3) }, ring,
      full ? h('div', { flexDirection: 'column', marginTop: px(5) }, srow('STRAIN', d.strain), srow('HRV', rec && rec.hrv, 'ms'), srow('RHR', rec && rec.rhr, 'bpm'))
        : h('div', {}, h('div', { flexDirection: 'column', marginRight: px(8) }, stat('STRAIN', d.strain), stat('HRV', rec && rec.hrv, 'ms')), h('div', { flexDirection: 'column' }, stat('RHR', rec && rec.rhr, 'bpm'), stat('SLEEP', d.sleep && d.sleep.asleep_h, 'h')))));

  // sleep (full layout only)
  const sl = d.sleep, maxN = Math.max(9, ...d.nights);
  const sleep = full && card(colW, rowH, label('Sleep', DIM, sl && sl.performance != null ? sl.performance + '%' : null),
    h('div', { flex: 1, justifyContent: 'space-between' },
      h('div', { flexDirection: 'column' }, big(sl ? sl.asleep_h : '–', sl ? (sl.asleep_h >= 7.5 ? GREEN : sl.asleep_h >= 6.5 ? AMBER : RED) : DIM, 'h'),
        h('div', { fontSize: px(8.5), color: DIM, marginTop: px(2), whiteSpace: 'nowrap' }, sl ? t12(sl.bed.time).replace(/ (A|P)M/, (m) => m.trim().toLowerCase()) + ' – ' + t12(sl.woke.time).replace(/ (A|P)M/, (m) => m.trim().toLowerCase()) : '')),
      h('div', { alignItems: 'flex-end', height: px(46), alignSelf: 'flex-end' }, d.nights.map((n) => h('div', { width: px(6), height: Math.max(px(3), Math.round(px(46) * n / maxN)), borderRadius: px(2), marginLeft: px(3), background: n >= 7.5 ? GREEN : n >= 6.5 ? AMBER : RED })))));

  // gym (the compact layout also carries the weight)
  const n = d.gym.filter((x) => x.done).length, exp = d.gym_goal * (d.dow + 1) / 7, b = d.bulk;
  const gym = card(colW, rowH, label('Gym this week', DIM, !full && b ? b.lb + ' lb' : null),
    big(n, n >= exp - 0.5 ? GREEN : n >= exp - 1.5 ? AMBER : RED, '/ ' + d.gym_goal, packed ? 28 : full ? 40 : 30),
    h('div', { marginTop: 'auto', justifyContent: 'space-between' }, d.gym.map((x, i) => {
      const missed = !x.done && !x.future && !x.today, bw = x.done || missed ? 0 : px(1.5), D = px(14);
      return h('div', { flexDirection: 'column', alignItems: 'center' },
        h('div', { width: D - 2 * bw, height: D - 2 * bw, borderRadius: px(8), background: x.done ? GREEN : missed ? 'rgba(240,164,164,.75)' : 'transparent', border: bw + 'px solid ' + (x.today ? 'rgba(255,255,255,.8)' : 'rgba(255,255,255,.22)') }),
        h('div', { fontSize: px(8.5), marginTop: px(3), color: x.today ? '#fff' : DIM, fontWeight: x.today ? 700 : 400 }, 'MTWTFSS'[i]));
    })));

  // bulk (full layout only)
  const bp = b ? Math.max(0, Math.min(1, (b.lb - b.start) / (b.goal - b.start))) : 0;
  const bulk = full && card(colW, rowH, label('Weight'),
    big(b ? b.lb : '–', '#fff', 'lb', packed ? 28 : 40),
    h('div', { flexDirection: 'column', marginTop: 'auto' },
      h('div', { height: px(6), borderRadius: px(6), background: FAINT }, h('div', { width: Math.max(px(6), Math.round((colW - 2 * P) * bp)), height: px(6), borderRadius: px(6), background: GREEN })),
      h('div', { justifyContent: 'space-between', fontSize: px(9.5), color: DIM, marginTop: px(4) }, h('div', {}, b ? String(b.start) : ''), h('div', { color: '#fff', fontWeight: 600 }, b && b.wk != null ? (b.wk >= 0 ? '+' : '') + b.wk + ' lb this week' : ''), h('div', {}, b ? String(b.goal) : ''))));

  // food: today's two bars on the left, the week on the right
  const f = d.food, paceNow = Math.max(0.05, Math.min(1, (d.hour - 9) / 14));
  const st = (v, g) => { const r = g ? v / g : 0; return r >= paceNow - 0.08 ? GREEN : r >= paceNow - 0.25 ? AMBER : RED; };
  const barW = px(196);
  const bar = (name, v, g, unit, mt) => h('div', { flexDirection: 'column', marginTop: mt, width: barW },
    h('div', { justifyContent: 'space-between', fontSize: px(11.5) }, h('div', { fontWeight: 600 }, name), h('div', {}, h('div', { fontWeight: 700, color: st(v, g) }, Math.round(v).toLocaleString('en-US')), h('div', { color: DIM, marginLeft: px(3) }, '/ ' + g.toLocaleString('en-US') + unit))),
    h('div', { height: px(5), borderRadius: px(5), background: FAINT, marginTop: px(4) }, v > 0 ? h('div', { width: Math.max(px(5), Math.round(barW * Math.min(1, v / g))), height: px(5), borderRadius: px(5), background: st(v, g) }) : null));
  const done = f.week.filter((x, i) => i < d.dow && x.cal > 0), avg = (k) => Math.round(done.reduce((a, x) => a + x[k], 0) / done.length);
  const food = card(fullW, wd ? px(103) : px(packed ? 96 : 96), label('Food today', '#ffb37a', done.length ? 'week avg ' + avg('cal').toLocaleString('en-US') + ' · ' + avg('pro') + 'g' : null),
    h('div', { flex: 1, justifyContent: 'space-between', alignItems: 'flex-end', marginTop: packed ? px(8) : 0 },
      h('div', { flexDirection: 'column' }, bar('Calories', f.cal, f.cal_t, '', 0), bar('Protein', f.pro, f.pro_t, 'g', px(packed ? 9 : 7))),
      h('div', {}, f.week.map((x, i) => { const r = x.cal / f.cal_t, today = i === d.dow; return h('div', { flexDirection: 'column', alignItems: 'center', width: px(13), marginLeft: px(6), opacity: i > d.dow ? 0.45 : 1 },
        h('div', { width: px(13), height: px(34), borderRadius: px(3), background: 'rgba(255,255,255,.12)', alignItems: 'flex-end', overflow: 'hidden' }, x.cal > 0 ? h('div', { width: px(13), height: Math.round(px(34) * Math.min(1, r)), background: today ? st(x.cal, f.cal_t) : rate(r) }) : null),
        h('div', { fontSize: px(8.5), marginTop: px(2), color: today ? '#fff' : DIM, fontWeight: today ? 700 : 400 }, 'MTWTFSS'[i])); }))));

  const fcol = (name, v, g, unit) => { const cw = Math.floor((fullW - 2 * P - 2 * B - px(20)) / 2); return h('div', { flexDirection: 'column', width: cw },
    h('div', { justifyContent: 'space-between', alignItems: 'baseline' }, h('div', { fontSize: px(11), color: DIM }, name),
      h('div', { alignItems: 'baseline' }, h('div', { fontSize: px(17), fontWeight: 600, color: st(v, g) }, Math.round(v).toLocaleString('en-US')), h('div', { fontSize: px(10), color: DIM, marginLeft: px(3) }, '/ ' + g.toLocaleString('en-US') + unit))),
    h('div', { height: px(4), borderRadius: px(4), background: FAINT, marginTop: px(8) }, v > 0 ? h('div', { width: Math.max(px(4), Math.round(cw * Math.min(1, v / g))), height: px(4), borderRadius: px(4), background: st(v, g) }) : null)); };
  const foodP = packed && card(fullW, px(84), label('Food today', '#ffb37a', done.length ? 'week avg ' + avg('cal').toLocaleString('en-US') + ' · ' + avg('pro') + 'g' : null),
    h('div', { marginTop: 'auto', justifyContent: 'space-between' }, fcol('Calories', f.cal, f.cal_t, ''), fcol('Protein', f.pro, f.pro_t, 'g')));

  // vitals strip (lock screen only): recovery and sleep in one slim line, the least important, so it sits last
  const sleepCol = sl ? (sl.asleep_h >= 7.5 ? GREEN : sl.asleep_h >= 6.5 ? AMBER : RED) : DIM;
  const vcell = (k, v, u, color = '#fff') => h('div', { flexDirection: 'column', alignItems: 'flex-start' },
    h('div', { fontSize: px(8.5), fontWeight: 600, color: DIM, letterSpacing: px(0.4) }, k),
    h('div', { alignItems: 'baseline', marginTop: px(2) }, h('div', { fontSize: px(18), fontWeight: 500, color }, v == null ? '–' : String(v)), u ? h('div', { fontSize: px(9), color: DIM, marginLeft: px(2) }, u) : null));
  const vitals = packed && card(fullW, px(60),
    h('div', { flex: 1, alignItems: 'center', justifyContent: 'space-between' },
      vcell('RECOVERY', score == null ? null : score + '%', null, rc), vcell('SLEEP', sl && sl.asleep_h, 'h' + (sl && sl.performance != null ? '  ' + sl.performance + '%' : ''), sleepCol),
      vcell('HRV', rec && rec.hrv, 'ms'), vcell('RHR', rec && rec.rhr, 'bpm'), vcell('STRAIN', d.strain)));

  // quote (full layout only)
  const qt = d.quote && d.quote.t, QC = { Reminder: '#ffd29a', Affirmation: '#b9f5d0', Kickstarter: '#9fd0ff', Manifest: '#e3c9ff', Identity: '#ffb8d2' };
  const quote = full && qt ? card(fullW, px(78),
    h('div', { fontSize: px(9), fontWeight: 600, letterSpacing: px(0.4), color: QC[d.quote.c] || DIM }, String(d.quote.c || 'Reminder').toUpperCase()),
    h('div', { flex: 1, alignItems: 'center', fontSize: px(qt.length > 110 ? 11 : qt.length > 70 ? 12.5 : 14.5), fontWeight: 600, lineHeight: 1.25, color: '#f3ecff' }, qt)) : null;

  // lay the cards out by hand so each one knows where it sits: the glass is the blurred picture lined up behind it
  const bg = glass && !mono ? await loadBg() : null;
  const placed = [];
  // lock screen: the quote is plain text in the sky under the clock, the cards start below the peak
  const quoteText = !wd && full && qt;
  let y = wd ? 0 : opts.top ? top : px(packed && quoteText ? 242 : quoteText ? 322 : full ? 234 : 462);
  if (quoteText) placed.push(h('div', { position: 'absolute', left: px(34), top: px(205), width: W - 2 * px(34), justifyContent: 'center', textAlign: 'center', fontSize: px(qt.length > 110 ? 10.5 : qt.length > 70 ? 11.5 : 13), fontWeight: 600, lineHeight: 1.3, color: 'rgba(255,255,255,.9)', textShadow: `0 ${px(1)}px ${px(6)}px rgba(0,0,0,.55)` }, qt));
  // home screen widgets sit on the blurred home picture, cut from roughly where the widget lives on the page (pt on a 440 wide screen)
  const SLOT = { main: [24, 96], top: [24, 512] }; // measured on Mo's phone: large on top, medium under it
  const wx = wd ? SLOT[wd][0] * 3 : 0, wy = wd ? SLOT[wd][1] * 3 : 0;
  const put = (c, x) => placed.push(h('div', { position: 'absolute', left: x, top: y, width: c.w, height: c.hgt, borderRadius: px(24), overflow: 'hidden', ...(mono ? {} : { boxShadow: `0 ${px(8)}px ${px(22)}px rgba(0,0,0,.30)` }),
    ...(bg && !wd ? { backgroundImage: `url(${bg.blur})`, backgroundSize: `${W}px ${H}px`, backgroundPosition: `-${x}px -${y}px`, backgroundRepeat: 'no-repeat' } : {}) }, c.inner));
  const line = (a, b2) => { if (!a) return; put(a, side); if (b2) put(b2, side + colW + gap); y += a.hgt + gap; };
  if (packed) { if (!quoteText) line(quote); line(calls); line(gym, bulk); line(food); line(vitals); }
  if (wd === 'top') { line(quote); line(calls); }
  else if (wd === 'main') { line(recovery, sleep); line(gym, bulk); line(food); }
  else if (!packed) { if (!quoteText) line(quote); line(calls); if (full) { line(recovery, sleep); line(gym, bulk); } else line(recovery, gym); line(food); }
  const tree = h('div', { position: 'relative', width: W, height: H, ...(mono ? {} : { backgroundColor: '#000' }), color: '#fff', fontFamily: 'Inter',
    ...(bg ? { backgroundImage: `url(${wd ? bg.home : bg.full})`, backgroundSize: wd ? '1320px 2868px' : `${W}px ${H}px`, backgroundPosition: `-${wx}px -${wy}px`, backgroundRepeat: 'no-repeat' } : {}) },
    wd && bg ? h('div', { position: 'absolute', left: 0, top: 0, width: W, height: H, backgroundColor: 'rgba(0,0,0,.12)' }) : null, ...placed);
  let svg = await satori(tree, { width: W, height: H, fonts: await loadFonts() });
  if (mono) {
    // every colour becomes white; only how solid it is carries meaning
    svg = svg.replace(/#(9ee6bf|f0d39a|f0a4a4|ffb37a|c9b8ff|ffd29a|b9f5d0|9fd0ff|e3c9ff|ffb8d2|f3ecff)/gi, '#ffffff').replace(/rgba\(240,\s*164,\s*164,\s*\.75\)/g, 'rgba(255,255,255,.75)');
    return Buffer.from(new Resvg(svg, { fitTo: { mode: 'width', value: W } }).render().asPng());
  }
  const png = new Resvg(svg, { fitTo: { mode: 'width', value: W } }).render().asPng();
  if (wd) return Buffer.from(png); // widgets stay lossless so small text is sharp
  return sharp(png).jpeg({ quality: 90, chromaSubsampling: '4:4:4' }).toBuffer();
}

// ---- small home screen widgets in the same glass look: weather and a coin ----
const WX = { 0: 'Clear', 1: 'Mostly clear', 2: 'Partly cloudy', 3: 'Cloudy', 45: 'Fog', 48: 'Fog', 51: 'Drizzle', 53: 'Drizzle', 55: 'Drizzle', 61: 'Rain', 63: 'Rain', 65: 'Heavy rain', 71: 'Snow', 73: 'Snow', 75: 'Snow', 80: 'Showers', 81: 'Showers', 82: 'Showers', 95: 'Storm', 96: 'Storm', 99: 'Storm' };
const PLACE = { name: 'Los Angeles', lat: 34.0422, lon: -118.3293 }; // change when Mo moves
const COINS = { sol: 'Solana', eth: 'Ethereum', btc: 'Bitcoin' };
const getJson = async (u) => { const r = await fetch(u, { headers: { 'User-Agent': 'mo-os' } }); if (!r.ok) throw new Error('fetch ' + r.status); return r.json(); };

export const isSmallWidget = (k) => k === 'weather' || k === 'coin' || !!COINS[k];

export async function renderSmall(kind) {
  if (kind === 'coin') kind = 'sol'; // Bitcoin has its own widget in the same stack now
  const W = 552, H = 552, s = W / 184, px = (n) => Math.round(n * s), P = px(15), B = Math.max(1, px(0.5));
  let kids;
  if (kind === 'weather') {
    const j = await getJson(`https://api.open-meteo.com/v1/forecast?latitude=${PLACE.lat}&longitude=${PLACE.lon}&current=temperature_2m,weather_code,is_day&daily=temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=1`);
    const c = j.current, code = c.weather_code, day = !!c.is_day, clear = code <= 1;
    const dot = clear ? (day ? '#f6cf7a' : '#cfd3ff') : code <= 3 ? '#b9bdd0' : '#8fb7ff';
    kids = [
      h('div', { justifyContent: 'space-between', alignItems: 'center' }, h('div', { fontSize: px(11), fontWeight: 600, letterSpacing: px(0.4), color: DIM }, PLACE.name.toUpperCase()),
        h('div', { width: px(16), height: px(16), borderRadius: px(8), background: dot })),
      h('div', { fontSize: px(52), fontWeight: 300, letterSpacing: -px(2), lineHeight: 1.05, marginTop: px(4) }, Math.round(c.temperature_2m) + '°'),
      h('div', { flexDirection: 'column', marginTop: 'auto' },
        h('div', { fontSize: px(14), fontWeight: 600 }, clear && day ? 'Sunny' : (WX[code] || 'Weather')),
        h('div', { fontSize: px(12), color: DIM, marginTop: px(2) }, 'H ' + Math.round(j.daily.temperature_2m_max[0]) + '°   L ' + Math.round(j.daily.temperature_2m_min[0]) + '°'))];
  } else {
    const sym = kind.toUpperCase();
    const [st, candles] = await Promise.all([getJson(`https://api.exchange.coinbase.com/products/${sym}-USD/stats`), getJson(`https://api.exchange.coinbase.com/products/${sym}-USD/candles?granularity=3600`)]);
    const last = Number(st.last), open = Number(st.open), ch = (last - open) / open * 100, up = ch >= 0, col = up ? GREEN : RED;
    const pts = candles.slice(0, 25).map((c) => c[4]).reverse(), lo = Math.min(...pts), hi = Math.max(...pts), cw = W - 2 * P - 2 * B, chh = px(40);
    const path = pts.map((v, i) => (i ? 'L' : 'M') + (i / (pts.length - 1) * cw).toFixed(1) + ' ' + (chh - (hi === lo ? 0.5 : (v - lo) / (hi - lo)) * (chh - px(4)) - px(2)).toFixed(1)).join(' ');
    const money = last >= 1000 ? Math.round(last).toLocaleString('en-US') : last.toFixed(2);
    kids = [
      h('div', { justifyContent: 'space-between', alignItems: 'center' }, h('div', { fontSize: px(11), fontWeight: 600, letterSpacing: px(0.4), color: DIM }, COINS[kind].toUpperCase()), h('div', { fontSize: px(10.5), color: DIM }, '24h')),
      h('div', { fontSize: px(money.length > 6 ? 30 : 36), fontWeight: 300, letterSpacing: -px(1), lineHeight: 1.1, marginTop: px(6) }, '$' + money),
      h('div', { fontSize: px(13), fontWeight: 700, color: col, marginTop: px(3) }, (up ? '+' : '') + ch.toFixed(2) + '%'),
      h('div', { marginTop: 'auto' }, el('svg', { width: cw, height: chh, viewBox: `0 0 ${cw} ${chh}`, children: [el('path', { d: path, fill: 'none', stroke: col, strokeWidth: px(2), strokeLinecap: 'round', strokeLinejoin: 'round' })] }))];
  }
  const bg = await loadBg(), SL = { weather: [24, 96] }, pos = SL[kind] || [24, 304];
  const tree = h('div', { position: 'relative', width: W, height: H, color: '#fff', fontFamily: 'Inter', backgroundColor: '#000', backgroundImage: `url(${bg.home})`, backgroundSize: '1320px 2868px', backgroundPosition: `-${pos[0] * 3}px -${pos[1] * 3}px`, backgroundRepeat: 'no-repeat' },
    h('div', { position: 'absolute', left: 0, top: 0, width: W, height: H, backgroundColor: 'rgba(0,0,0,.12)' }),
    h('div', { position: 'absolute', left: 0, top: 0, width: W - 2 * P - 2 * B, height: H - 2 * P - 2 * B, padding: P, flexDirection: 'column', borderRadius: px(26), background: 'linear-gradient(165deg,rgba(255,255,255,.10),rgba(0,0,0,.34))', border: B + 'px solid rgba(255,255,255,.17)' }, ...kids));
  const svg = await satori(tree, { width: W, height: H, fonts: await loadFonts() });
  return Buffer.from(new Resvg(svg, { fitTo: { mode: 'width', value: W } }).render().asPng());
}

// ---- the same numbers as plain data, for widgets the phone draws itself ----
export async function smallData(kind) {
  if (kind === 'coin') kind = 'sol';
  if (kind === 'weather') {
    const j = await getJson(`https://api.open-meteo.com/v1/forecast?latitude=${PLACE.lat}&longitude=${PLACE.lon}&current=temperature_2m,weather_code,is_day&daily=temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=1`);
    const c = j.current, clear = c.weather_code <= 1, day = !!c.is_day;
    return { kind, place: PLACE.name, temp: Math.round(c.temperature_2m), cond: clear && day ? 'Sunny' : (WX[c.weather_code] || 'Weather'), hi: Math.round(j.daily.temperature_2m_max[0]), lo: Math.round(j.daily.temperature_2m_min[0]), day, clear, cloudy: c.weather_code > 1 && c.weather_code <= 3 };
  }
  if (!COINS[kind]) throw new Error('unknown widget');
  const sym = kind.toUpperCase();
  const [st, candles] = await Promise.all([getJson(`https://api.exchange.coinbase.com/products/${sym}-USD/stats`), getJson(`https://api.exchange.coinbase.com/products/${sym}-USD/candles?granularity=3600`)]);
  const last = Number(st.last), open = Number(st.open);
  return { kind, name: COINS[kind], price: last, change: (last - open) / open * 100, pts: candles.slice(0, 25).map((c) => c[4]).reverse() };
}
