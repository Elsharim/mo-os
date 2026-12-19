// Mo's fixed meal plan: 4 meals a day from Everytable, one label per container (MON 1 … SUN 4).
// One source of truth: meals are logged into the same health store as log_food, tagged with
// their slot label, so a tap on a widget and a ✅ to Brock can never log the same meal twice.
// Label numbers come from Everytable and include the sauce cups he usually skips.
import { loadHealthStore, saveHealthStore, resolveTargets } from './_health.js';

export const TZ = 'America/Los_Angeles';
export const DAY_ROLLOVER_HOUR = 4; // 1 AM late meal still counts for the day before

export const FOODS = {
  chorizo: { name: 'Chorizo Sunrise Scramble', cal: 620, pro: 37, match: /chorizo/i },
  bowl: { name: 'Southwest Chipotle Chicken Bowl', cal: 770, pro: 19, match: /southwest|chipotle/i },
  spaghetti: { name: 'Cheesy Spaghetti', cal: 780, pro: 36, match: /spaghetti/i },
  noodles: { name: 'Chili Crisp Noodles', cal: 740, pro: 38, match: /chili crisp|chili noodle/i },
  shawarma: { name: 'Chicken Shawarma', cal: 720, pro: 36, match: /shawarma/i },
  nashville: { name: 'Nashville Hot Chicken Pasta', cal: 630, pro: 33, match: /nashville/i },
  shrimp: { name: 'Fire Shrimp Pasta', cal: 650, pro: 40, match: /shrimp/i },
  salmon: { name: 'Lemon Maple Salmon', cal: 700, pro: 28, match: /salmon/i },
  cookie: { name: 'Chocolate Chip Cookie', cal: 390, pro: 6 },
  cashew: { name: 'Chocolate Chip Cashew Cookie', cal: 380, pro: 6 },
  oat: { name: 'Oatmeal Cookie', cal: 360, pro: 7 },
  grapes: { name: 'Grapes', cal: 130, pro: 0 },
  pineapple: { name: 'Pineapple', cal: 70, pro: 0 },
  juice: { name: 'Apple juice', cal: 140, pro: 0 },
  fairlife: { name: 'Fairlife protein shake', cal: 150, pro: 30 }
};

// [meal 2, meal 3, meal 4] per weekday, 0 = Sunday. Meal 1 is always scramble + juice, meal 4 always adds the shake.
const ROTATION = [
  [['bowl'], ['shrimp', 'cookie'], ['shawarma']],
  [['salmon'], ['nashville', 'cashew'], ['spaghetti']],
  [['spaghetti', 'grapes'], ['shawarma'], ['noodles', 'pineapple']],
  [['bowl'], ['shrimp', 'cookie'], ['noodles', 'pineapple']],
  [['salmon', 'grapes'], ['shrimp', 'cashew'], ['shawarma']],
  [['spaghetti', 'grapes'], ['nashville', 'cookie'], ['shawarma']],
  [['noodles'], ['nashville', 'oat'], ['shawarma']]
];
const TITLES = ['Breakfast', 'Lunch', 'Dinner', 'Late meal'];
const BASE_MIN = [11 * 60 + 15, 15 * 60, 18 * 60 + 30, 23 * 60 + 15]; // minutes after the food day's midnight
const MIN_GAP = 165; // never push two mains closer than 2h45m
const DOW = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

// ---------- time helpers (Pacific) ----------
function zoneParts(ms) {
  const p = new Intl.DateTimeFormat('en-US', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZoneName: 'shortOffset' }).formatToParts(new Date(ms));
  const g = (t) => (p.find((x) => x.type === t) || {}).value;
  const off = /GMT([+-]\d+)(?::(\d+))?/.exec(g('timeZoneName') || '') || [0, '0', '0'];
  const offMin = Number(off[1]) * 60 + Math.sign(Number(off[1]) || 1) * Number(off[2] || 0);
  return { date: `${g('year')}-${g('month')}-${g('day')}`, minutes: Number(g('hour')) * 60 + Number(g('minute')), offMin };
}
const addDays = (iso, n) => { const [y, m, d] = iso.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10); };
const dowOf = (iso) => { const [y, m, d] = iso.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)).getUTCDay(); };

// The food day and the minutes since its midnight (1:30 AM = 25*60+30 on the day before).
export function foodClock(ms = Date.now()) {
  const z = zoneParts(ms);
  if (z.minutes < DAY_ROLLOVER_HOUR * 60) return { date: addDays(z.date, -1), minutes: z.minutes + 1440, offMin: z.offMin };
  return { date: z.date, minutes: z.minutes, offMin: z.offMin };
}
// Wall-clock ms for a minute of a food day.
function msAt(date, minutes, offMin) { const [y, m, d] = date.split('-').map(Number); return Date.UTC(y, m - 1, d) + minutes * 6e4 - offMin * 6e4; }
export function clock12(ms) {
  return new Intl.DateTimeFormat('en-US', { timeZone: TZ, hour: 'numeric', minute: '2-digit' }).format(new Date(ms)).replace(':00', '');
}
export const tzOffsetString = (offMin) => (offMin < 0 ? '-' : '+') + String(Math.floor(Math.abs(offMin) / 60)).padStart(2, '0') + ':' + String(Math.abs(offMin) % 60).padStart(2, '0');

// ---------- the plan ----------
export function planFor(date) {
  const dow = dowOf(date), r = ROTATION[dow];
  const sets = [['chorizo', 'juice'], r[0], r[1], [...r[2], 'fairlife']];
  return sets.map((keys, i) => {
    const items = keys.map((k) => ({ key: k, ...FOODS[k] }));
    return {
      n: i + 1, label: `${DOW[dow]} ${i + 1}`, title: TITLES[i], main: items[0].name, main_key: keys[0],
      sides: items.slice(1).map((x) => x.name), items: items.map(({ match, ...x }) => x),
      cal: items.reduce((a, x) => a + x.cal, 0), pro: items.reduce((a, x) => a + x.pro, 0)
    };
  });
}

// Which slots are done: tagged entries first, then plain log_food entries that name the slot's main
// (so a meal Brock logged the old way still counts and the widget never offers it again).
export function slotStates(date, day, skips) {
  const plan = planFor(date), foods = (day && day.foods) || [], used = new Set();
  return plan.map((s) => {
    const tagged = foods.filter((f) => f.slot === s.label);
    if (tagged.length) {
      tagged.forEach((f) => used.add(f));
      const portion = tagged[0].portion != null ? tagged[0].portion : 1;
      return { ...s, state: 'eaten', at: tagged[0].at, portion, by: 'tap' };
    }
    const sk = skips && skips[s.label];
    if (sk && typeof sk === 'object' && sk.ate) return { ...s, state: 'other', at: sk.at, ate: sk.ate };
    if (sk) return { ...s, state: 'skipped', at: typeof sk === 'object' ? sk.at : sk };
    const re = FOODS[s.main_key].match;
    const hit = foods.find((f) => !f.slot && !used.has(f) && re && re.test(f.name || ''));
    if (hit) { used.add(hit); return { ...s, state: 'eaten', at: hit.at, portion: 1, by: 'log' }; }
    return { ...s, state: 'todo' };
  });
}

// Target time per slot: the base schedule, pushed later when earlier meals ran late,
// so a late wake-up shifts the whole day instead of stacking meals.
export function slotTimes(date, states, offMin) {
  let prev = null;
  return states.map((s, i) => {
    let m = BASE_MIN[i];
    if (prev != null) m = Math.max(m, prev + MIN_GAP);
    if (s.state === 'eaten' && s.at) { const c = foodClock(Date.parse(s.at)); prev = c.date === date ? c.minutes : m; }
    else prev = m;
    return Math.min(m, 25 * 60 + 15);
  });
}

// Not calls: blocks, sleep, meals, gym. Anything over 3 hours is a block, not a call.
const busyRe = /^busy$|sleep|lights out|^focus|do not book|block|\bfood\b|lunch|dinner|breakfast|\beat\b|meal|gym|workout|break/i;
const isCall = (e) => e.start_iso && !busyRe.test(e.title || '') && (!e.end_iso || Date.parse(e.end_iso) - Date.parse(e.start_iso) <= 3 * 36e5);
// Move the meal off a call: eat before it when there is room, otherwise right after it (chaining back-to-back calls).
export function fitAroundCalls(atMs, nowMs, events) {
  const evs = (events || []).filter(isCall)
    .map((e) => ({ title: e.title, s: Date.parse(e.start_iso), e: e.end_iso ? Date.parse(e.end_iso) : Date.parse(e.start_iso) + 30 * 6e4 }))
    .filter((e) => e.e > nowMs).sort((a, b) => a.s - b.s);
  let t = Math.max(atMs, nowMs), reason = null, pushed = false;
  for (const ev of evs) {
    if (t + 20 * 6e4 <= ev.s) break; // 20 minutes to eat before this call
    if (t >= ev.e) continue;
    if (!pushed && ev.s - nowMs >= 25 * 6e4 && ev.s - atMs <= 75 * 6e4) { t = nowMs; reason = `Call at ${clock12(ev.s)}. Eat before it.`; break; }
    t = ev.e; pushed = true; reason = `After your ${clock12(ev.s)} call.`;
  }
  return { at: t, reason };
}

export function buildMealView({ date, day, skips, targets, nowMs = Date.now(), events = [] }) {
  const clock = foodClock(nowMs);
  const states = slotStates(date, day, skips);
  const mins = slotTimes(date, states, clock.offMin);
  const slots = states.map((s, i) => ({ ...s, target_at: new Date(msAt(date, mins[i], clock.offMin)).toISOString(), target_label: clock12(msAt(date, mins[i], clock.offMin)) }));
  const cal = Math.round((day && day.calories) || 0), pro = Math.round((day && day.protein) || 0);
  const left = slots.filter((s) => s.state === 'todo');
  const T = resolveTargets(targets);
  const next0 = left[0] || null;
  let next = null;
  if (next0) {
    const target = Date.parse(next0.target_at);
    const fit = date === clock.date ? fitAroundCalls(target, nowMs, events) : { at: target, reason: null };
    const inMin = Math.round((fit.at - nowMs) / 6e4);
    const late = Math.round((nowMs - target) / 6e4);
    const status = late > 90 ? 'late' : inMin <= 0 ? 'now' : inMin <= 45 ? 'soon' : 'later';
    next = {
      slot: next0.n, label: next0.label, title: next0.title, main: next0.main, sides: next0.sides, cal: next0.cal, pro: next0.pro,
      at: new Date(fit.at).toISOString(), at_label: inMin <= 0 ? 'Now' : clock12(fit.at), in_min: Math.max(0, inMin), status,
      tip: fit.reason || null
    };
  }
  const evs = (events || []).filter((e) => isCall(e) && Date.parse(e.start_iso) > nowMs).sort((a, b) => Date.parse(a.start_iso) - Date.parse(b.start_iso));
  const nc = evs[0];
  return {
    date, day_name: DAY_NAMES[dowOf(date)],
    next,
    next_call: nc ? { title: nc.title, at_label: clock12(Date.parse(nc.start_iso)), in_min: Math.round((Date.parse(nc.start_iso) - nowMs) / 6e4) } : null,
    slots: slots.map(({ main_key, ...s }) => s),
    totals: {
      cal, pro, target_cal: Math.round(T.calories), target_pro: Math.round(T.protein),
      planned_left_cal: left.reduce((a, s) => a + s.cal, 0), planned_left_pro: left.reduce((a, s) => a + s.pro, 0),
      projected_cal: cal + left.reduce((a, s) => a + s.cal, 0), projected_pro: pro + left.reduce((a, s) => a + s.pro, 0)
    },
    done: slots.filter((s) => s.state === 'eaten' || s.state === 'other').length,
    behind: slots.filter((s) => s.state === 'todo' && Date.parse(s.target_at) + 90 * 6e4 < nowMs).length,
    note: 'Label numbers from Everytable, sauce cups included.'
  };
}

// ---------- store actions ----------
function pickSlot(date, day, skips, slot) {
  const states = slotStates(date, day, skips);
  if (slot != null && slot !== '') {
    const n = Number(String(slot).replace(/\D/g, '').slice(-1));
    const s = states.find((x) => x.n === n);
    if (!s) throw new Error('Slot must be 1 to 4 (or a label like THU 2).');
    return s;
  }
  const s = states.find((x) => x.state === 'todo');
  if (!s) throw new Error('All 4 meals are already done today.');
  return s;
}
const cleanDate = (date) => (/^\d{4}-\d{2}-\d{2}$/.test(date || '') ? date : foodClock().date);

export async function mealView({ date, events } = {}) {
  const s = await loadHealthStore();
  const d = cleanDate(date);
  return buildMealView({ date: d, day: s.days[d], skips: (s.meal_skips || {})[d], targets: s.targets, events });
}

export async function mealDone({ date, slot, portion, by } = {}) {
  const s = await loadHealthStore();
  const d = cleanDate(date);
  const day = (s.days[d] = s.days[d] || {});
  const skips = ((s.meal_skips = s.meal_skips || {})[d] = s.meal_skips[d] || {});
  const pick = pickSlot(d, day, skips, slot);
  if (pick.state === 'eaten') return { already: true, label: pick.label, message: `${pick.label} is already logged.`, view: buildMealView({ date: d, day, skips, targets: s.targets }) };
  delete skips[pick.label];
  const p = Math.min(1, Math.max(0.1, Number(portion) || 1));
  const at = new Date().toISOString();
  day.foods = day.foods || [];
  for (const it of pick.items) {
    const f = { name: it.name, calories: Math.round(it.cal * p), protein: Math.round(it.pro * p), carbs: 0, fat: 0, estimated: false, slot: pick.label, portion: p, by: String(by || 'widget').slice(0, 20), at };
    day.foods.push(f);
    day.calories = (day.calories || 0) + f.calories;
    day.protein = (day.protein || 0) + f.protein;
  }
  day.updated = at;
  await saveHealthStore(s);
  return { logged: pick.label, portion: p, cal: Math.round(pick.cal * p), pro: Math.round(pick.pro * p), view: buildMealView({ date: d, day, skips, targets: s.targets }) };
}

// ate = he ate something else instead (Brock logs the real food with log_food).
export async function mealSkip({ date, slot, ate } = {}) {
  const s = await loadHealthStore();
  const d = cleanDate(date);
  const day = s.days[d] || {};
  const skips = ((s.meal_skips = s.meal_skips || {})[d] = s.meal_skips[d] || {});
  const pick = pickSlot(d, day, skips, slot);
  if (pick.state === 'eaten') throw new Error(`${pick.label} is logged as eaten. Undo it first.`);
  const what = String(ate || '').trim().slice(0, 200);
  skips[pick.label] = what ? { at: new Date().toISOString(), ate: what } : new Date().toISOString();
  const keys = Object.keys(s.meal_skips).sort();
  keys.slice(0, Math.max(0, keys.length - 60)).forEach((k) => delete s.meal_skips[k]);
  await saveHealthStore(s);
  return { skipped: pick.label, ate: what || undefined, main: pick.main, view: buildMealView({ date: d, day, skips, targets: s.targets }) };
}

// Undo a slot (or the latest done one): removes its tapped entries, or clears a skip.
export async function mealUndo({ date, slot } = {}) {
  const s = await loadHealthStore();
  const d = cleanDate(date);
  const day = s.days[d] || {};
  const skips = ((s.meal_skips = s.meal_skips || {})[d] = s.meal_skips[d] || {});
  const states = slotStates(d, day, skips);
  let target;
  if (slot != null && slot !== '') target = states.find((x) => x.n === Number(String(slot).replace(/\D/g, '').slice(-1)));
  else target = states.filter((x) => x.state !== 'todo').sort((a, b) => String(b.at || '').localeCompare(String(a.at || '')))[0];
  if (!target || target.state === 'todo') throw new Error('Nothing to undo.');
  if (target.state === 'skipped' || target.state === 'other') { delete skips[target.label]; await saveHealthStore(s); return { undone: target.label, was: 'skipped', view: buildMealView({ date: d, day, skips, targets: s.targets }) }; }
  if (target.by === 'log') throw new Error(`${target.label} was logged through Brock as "${target.main}". Remove it there with remove_food.`);
  const gone = (day.foods || []).filter((f) => f.slot === target.label);
  day.foods = (day.foods || []).filter((f) => f.slot !== target.label);
  for (const f of gone) { day.calories = Math.max(0, (day.calories || 0) - (f.calories || 0)); day.protein = Math.max(0, (day.protein || 0) - (f.protein || 0)); }
  day.updated = new Date().toISOString();
  await saveHealthStore(s);
  return { undone: target.label, was: 'eaten', view: buildMealView({ date: d, day, skips, targets: s.targets }) };
}
