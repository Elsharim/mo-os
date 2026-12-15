import {recordActivity,activitySummary} from './_activity.js';
import {insights} from './_insights.js';
import {claimToken,fetchAccounts,preview,mapRows,latestRows,ingest,summary} from './_bridge.js';
import {withEvidence, identity, mergeAccounts, upsertSubscriptions, todayLA, day} from './_ledger.js';
const revisions = new WeakMap();
// Money: daily snapshots of Mo's accounts (balances by account + currency) and
// monthly income / spend, pushed by Grok from his Plaid connection (log_money).
// Stored encrypted in Firestore (poppy/osmoney:Mo) with a server-only secret.
import { webcrypto, createHash } from 'crypto';
import { estimateTax, TAX_2026 } from './_tax.js';

const subtle = (globalThis.crypto || webcrypto).subtle;
const rand = (n) => (globalThis.crypto || webcrypto).getRandomValues(new Uint8Array(n));
const API_KEY = process.env.FIREBASE_API_KEY || 'AIzaSyCYCt9-opphzCOSInAaPnrGIBN8M6kWW-Y';
const DOC_URL = 'https://firestore.googleapis.com/v1/projects/poppy-sales/databases/(default)/documents/poppy/osmoney:Mo';
const KEEP_DAYS = 400;
const TYPES = ['cash', 'savings', 'investment', 'crypto', 'tax', 'credit', 'loan', 'other'];

async function key() {
  return subtle.importKey('raw', createHash('sha256').update('money:' + (process.env.WHOOP_STORE_SECRET || '')).digest(), { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
}
async function load() {
  const r = await fetch(`${DOC_URL}?key=${API_KEY}`);
  if (r.status === 404) return { days: {}, months: {}, settings: {} };
  if (!r.ok) throw new Error('store read ' + r.status);
  const doc = await r.json();
  const v = ((doc.fields || {}).v || {}).stringValue;
  if (!v) throw Error('Missing encrypted record');
  const [iv, ct] = v.split(':').map((x) => new Uint8Array(Buffer.from(x, 'base64')));
  const s = JSON.parse(new TextDecoder().decode(await subtle.decrypt({ name: 'AES-GCM', iv }, await key(), ct)));
  s.days = s.days || {}; s.months = s.months || {}; s.settings = s.settings || {};
  revisions.set(s,doc.updateTime);
  return s;
}
async function save(obj) {
  if(!process.env.WHOOP_STORE_SECRET) throw Error('Missing encryption configuration');
  const iv = rand(12);
  const ct = await subtle.encrypt({ name: 'AES-GCM', iv }, await key(), new TextEncoder().encode(JSON.stringify(obj)));
  const v = Buffer.from(iv).toString('base64') + ':' + Buffer.from(new Uint8Array(ct)).toString('base64');
  const condition = revisions.has(obj) ? 'updateTime='+encodeURIComponent(revisions.get(obj)) : 'exists=false';
  if(v.length>1000000) throw Error('Money record too large');
  const r = await fetch(`${DOC_URL}?key=${API_KEY}&updateMask.fieldPaths=v&currentDocument.${condition}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ fields: { v: { stringValue: v } } }) });
  if (!r.ok) throw new Error('store write ' + r.status);
}
const num = (x) => { if (x == null || x === '') return null; const n = parseFloat(String(x).replace(/[^0-9.-]/g, '')); return Number.isFinite(n) ? n : null; };
const r2 = (n) => Math.round(n * 100) / 100;

// FX to CAD. Cached per day; falls back to the last known or a rough default.
const FX_DEFAULT = { CAD: 1, USD: 1.37, EUR: 1.5, GBP: 1.75 };
async function fxToCad(s) {
  const today = new Date().toISOString().slice(0, 10);
  if (s.fx && s.fx.date === today) return s.fx.rates;
  try {
    const r = await fetch('https://api.frankfurter.app/latest?from=CAD');
    const j = await r.json();
    if (!j.rates?.USD) throw new Error('Missing USD rate');
    const rates = { CAD: 1 };
    for (const [c, v] of Object.entries(j.rates || {})) rates[c] = 1 / v;
    s.fx = { date: today, rates };
    return rates;
  } catch (_) { return (s.fx && s.fx.rates) || FX_DEFAULT; }
}

export async function logMoney(a) {
  a = withEvidence(a);
  const date = day(a.date || todayLA(),todayLA());
  const s = await load();
  const latest = Object.keys(s.days).sort().at(-1);
  const previous = s.days[latest]?.accounts || [];
  if(a.subscriptions?.length){
    s.subscriptions=upsertSubscriptions(s.subscriptions,a.subscriptions,previous,date);
    if(!a.accounts?.length){
      await save(s);
      return {subscriptions:s.subscriptions.length, balances_changed:false};
    }
  }
  if(latest && date<latest) throw Error('Use the latest snapshot or a newer date');
  const rates = await fxToCad(s);
  const updates = (Array.isArray(a.accounts) ? a.accounts : []).map((x) => {
    const cur = String(x.currency || 'CAD').toUpperCase();
    const bal = x.balance;
    if(!Number.isFinite(bal)||!x.name?.trim()||!(/^[A-Z]{3}$/).test(cur)||!(rates[cur]||FX_DEFAULT[cur])) throw Error('Check account, currency and numeric balance');
    let type = TYPES.includes(String(x.type || '').toLowerCase()) ? String(x.type).toLowerCase() : 'other';
    if (/\btax\b/i.test(String(x.name || ''))) type = 'tax'; // his tax reserve, not an investment
    return {
      source:x.source, balance_date:x.balance_date, statement:x.statement, new_account:x.new_account,
      name: String(x.name || 'Account').slice(0, 80), institution: String(x.institution || '').slice(0, 60),
      type, currency: cur, balance: r2(bal), cad: r2(bal * (rates[cur] || FX_DEFAULT[cur] || 1))
    };
  });
  // Only the connected source may replace a mapped balance. Statement details
  // can still be attached independently without changing the observed amount.
  for(const [i,row] of updates.entries()){
    const old=previous.find(x=>identity(x)===identity(row));
    if(old&&s.bank?.links?.some(m=>m.target===identity(old))){
      updates[i]={...old,statement:row.statement||old.statement};
    }
  }
  const accounts = mergeAccounts(previous,updates,date);
  if(a.external_activity)recordActivity(s,updates,a.external_activity,date);
  if (!updates.length) throw new Error('Give at least one account with a balance.');
  // liabilities count against net worth
  const nw = accounts.reduce((t, x) => t + (x.type === 'credit' || x.type === 'loan' ? -Math.abs(x.cad) : x.cad), 0);
  s.days[date] = { accounts, net_worth_cad: r2(nw), updated: new Date().toISOString() };
  const keys = Object.keys(s.days).sort();
  keys.slice(0, Math.max(0, keys.length - KEEP_DAYS)).forEach((k) => delete s.days[k]);
  const ym = date.slice(0, 7);
  const m = (s.months[ym] = s.months[ym] || {});
  if (num(a.income_month_cad) != null) m.income = r2(num(a.income_month_cad));
  if (num(a.spent_month_cad) != null) m.spent = r2(num(a.spent_month_cad));
  if (Array.isArray(a.top_spending)) m.top = a.top_spending.slice(0, 8).map((x) => ({ category: String(x.category || '').slice(0, 40), cad: r2(num(x.cad) || 0) }));
  if (a.note) m.note = String(a.note).slice(0, 300);
  await save(s);
  return { date, net_worth_cad: s.days[date].net_worth_cad, accounts: accounts.length, month: { ym, ...m } };
}

export async function removeMoneyDay(date) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '')) throw new Error('date must be YYYY-MM-DD');
  const s = await load();
  const had = !!s.days[date]; delete s.days[date]; await save(s);
  return { removed: had, date };
}

export async function setMoneySettings(t) {
  const s = await load();
  for (const k of ['monthly_burn_cad', 'tax_rate', 'runway_goal_months', 'deductions_cad']) if (num(t[k]) != null) s.settings[k] = num(t[k]);
  await save(s);
  return s.settings;
}

export async function moneySummary(days = 90, fullBank = false) {
  const s = await load();
  const keys = Object.keys(s.days).sort();
  const latestKey = keys[keys.length - 1];
  const latest = latestKey ? s.days[latestKey] : null;
  if (latest) latest.accounts = (latest.accounts || []).map((x) => (/\btax\b/i.test(x.name || '') ? { ...x, type: 'tax' } : x));
  const hist = keys.slice(-Math.min(400, days)).map((k) => ({ date: k, net_worth_cad: s.days[k].net_worth_cad }));
  const ym = todayLA().slice(0, 7);
  const month = s.months[ym] || {};
  const months = Object.keys(s.months).sort().slice(-12).map((k) => ({ month: k, ...s.months[k] }));
  const set = { tax_rate: 0.3, ...s.settings };
  const byType = {};
  (latest ? latest.accounts : []).forEach((x) => { byType[x.type] = r2((byType[x.type] || 0) + x.cad); });
  const liquid = (byType.cash || 0) + (byType.savings || 0);
  // what a month costs him: his setting, else the average of full months logged
  const spentMonths = months.filter((m) => m.month !== ym && m.spent != null).slice(-3);
  const burn = set.monthly_burn_cad || (spentMonths.length ? r2(spentMonths.reduce((a, m) => a + m.spent, 0) / spentMonths.length) : null);
  const burnFrom = set.monthly_burn_cad ? 'set' : spentMonths.length ? 'avg' : null;
  const prevKey = keys.filter((k) => k <= new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10)).pop();
  const tax = taxPicture(s, byType.tax || 0);
  if(fullBank) await fxToCad(s);
  return {
    tax,
    fx: { date: s.fx?.date || null, rates: { ...FX_DEFAULT, ...(s.fx?.rates || {}) }, estimated: !s.fx?.rates?.USD },
    as_of: latestKey || null,
    net_worth_cad: latest ? latest.net_worth_cad : null,
    change_30d_cad: latest && prevKey ? r2(latest.net_worth_cad - s.days[prevKey].net_worth_cad) : null,
    bank_feed:summary(s,fullBank),
    external_activity:activitySummary(s,latest?.accounts||[],fullBank),
    insights:insights(s,latest?.accounts||[]),
    subscriptions: s.subscriptions || [],
    accounts: (latest?.accounts||[]).map(x=>({...x, source:x.source||'unknown',balance_date:x.balance_date||null,
      ...(x.type==='credit'?{trend:hist.flatMap(h=>{
        const row=s.days[h.date].accounts.find(y=>identity(y)===identity(x));
        return row?[[h.date,row.balance]]:[];
      })}:{})})),
    by_type_cad: byType,
    liquid_cad: r2(liquid),
    runway_months: liquid && burn ? Math.round((liquid / burn) * 10) / 10 : null,
    burn_cad: burn, burn_from: burnFrom,
    this_month: { month: ym, income_cad: month.income ?? null, spent_cad: month.spent ?? null, saved_pct: month.income && month.spent != null ? Math.round(((month.income - month.spent) / month.income) * 100) : null, top_spending: month.top || [] },
    months,
    settings: set,
    tax_set_aside_cad: month.income ? r2(month.income * set.tax_rate) : null,
    tax_reserve_cad: byType.tax || 0,
    history: hist,
    note: latest ? undefined : 'No money data yet. Connect a read-only feed or verify an account observation.'
  };
}

// Poppy payouts (gross, usually USD, once a month). Converted to CAD at the
// Bank-of-Canada-style daily rate for the payout date (frankfurter.app), cached.
async function fxOn(date, cur) {
  if (cur === 'CAD') return 1;
  try {
    const r = await fetch(`https://api.frankfurter.app/${date}?from=${cur}&to=CAD`);
    const j = await r.json();
    return (j.rates && j.rates.CAD) || null;
  } catch (_) { return null; }
}
export async function logPayout(a) {
  const date = /^\d{4}-\d{2}-\d{2}$/.test(a.date || '') ? a.date : null;
  const amount = num(a.amount);
  if (!date || amount == null) throw new Error('Need date (YYYY-MM-DD) and amount.');
  const cur = String(a.currency || 'USD').toUpperCase().slice(0, 3);
  const s = await load();
  s.payouts = s.payouts || [];
  const rate = (await fxOn(date, cur)) || FX_DEFAULT[cur] || 1;
  const rec = { date, amount: r2(amount), currency: cur, cad: r2(amount * rate), rate: Math.round(rate * 10000) / 10000, period: String(a.period || '').slice(0, 40), source: String(a.source || 'Poppy').slice(0, 40) };
  // same date = replace (re-logging a corrected amount)
  s.payouts = s.payouts.filter((p) => p.date !== date).concat(rec).sort((x, y) => x.date.localeCompare(y.date));
  await save(s);
  return rec;
}
export async function removePayout(date) {
  const s = await load();
  const before = (s.payouts || []).length;
  s.payouts = (s.payouts || []).filter((p) => p.date !== date);
  await save(s);
  return { removed: before - s.payouts.length };
}

// The tax picture for the current year: income so far, projected, estimated
// tax, what should be set aside by today vs what is in the tax reserve.
export function taxPicture(s, reserveCad) {
  const year = new Date().getFullYear();
  const set = { tax_rate: 0.3, deductions_cad: 0, ...(s.settings || {}) };
  const pays = (s.payouts || []).filter((p) => p.date.startsWith(String(year)));
  const ytd = r2(pays.reduce((t, p) => t + p.cad, 0));
  // one payout a month, paid around month end (sometimes the first days of the next
  // month), so a payout in the first week counts for the month before
  const periodMonth = (p) => { const d = new Date(p.date + 'T12:00'); if (d.getDate() <= 7) d.setMonth(d.getMonth() - 1); return d.toISOString().slice(0, 7); };
  const paidMonths = new Set(pays.map(periodMonth));
  const monthsLeft = Math.max(0, 12 - pays.length);
  const recent = pays.slice(-3);
  const avgRecent = recent.length ? recent.reduce((t, p) => t + p.cad, 0) / recent.length : 0;
  const projected = r2(ytd + monthsLeft * avgRecent);
  const net = Math.max(0, projected - (set.deductions_cad || 0));
  const est = estimateTax(net);
  const share = projected ? ytd / projected : 0;
  const shouldHave = r2(est.total * share);
  const reserve = r2(reserveCad || 0);
  const nextPay = pays.length ? pays[pays.length - 1].cad : avgRecent;
  return {
    year, payouts: pays, payouts_count: pays.length,
    // months whose payout should have landed by now but isn't logged
    missing_months: Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, '0')}`).filter((m) => !paidMonths.has(m) && m < new Date().toISOString().slice(0, 7)),
    ytd_income_cad: ytd, avg_recent_payout_cad: r2(avgRecent), months_left: monthsLeft, projected_income_cad: projected,
    deductions_cad: set.deductions_cad || 0,
    estimate: est,
    should_have_set_aside_cad: shouldHave, reserve_cad: reserve, gap_cad: r2(reserve - shouldHave),
    set_aside_pct: est.effective_rate ? Math.ceil(est.effective_rate) : null,
    set_aside_next_payout_cad: r2(nextPay * (est.effective_rate / 100)),
    deadlines: TAX_2026.deadlines
  };
}

export async function bankAction(action,body={}){
  const s=await load();
  if(action==='disconnect'){
    delete s.bank;
    await save(s);
    return {status:'off'};
  }
  if(action==='connect'){
    if(s.bank)throw Error('Already configured');
    const access=await claimToken(body.token);
    s.bank={access,status:'mapping',links:[]};
    await save(s);
    return bankAction('preview');
  }
  const b=s.bank;
  if(!b)return {status:'off'};
  if(action==='preview'){
    if(b.links.length)throw Error('Already mapped');
    const options=preview(await fetchAccounts(b.access));
    return {status:'mapping',options,targets:latestRows(s).map(x=>({target:identity(x),name:x.name,type:x.type,currency:x.currency}))};
  }
  async function apply(data){
    if(data.accounts.some(a=>a.currency!=='CAD'))await fxToCad(s);
    const fresh=s.fx?.date===new Date().toISOString().slice(0,10);
    ingest(s,data,fresh?s.fx.rates:{CAD:1});
  }
  if(action==='map'){
    if(b.links.length)throw Error('Already mapped');
    const data=await fetchAccounts(b.access);
    b.links=mapRows(body.links,latestRows(s),preview(data));
    await apply(data);
  }else if(action==='sync'){
    if(!b.links.length||Date.now()-Date.parse(b.attempt)<3600000)return summary(s);
    let data;
    try{data=await fetchAccounts(b.access);}
    catch(e){b.status=e.message==='reconnect'?'reconnect':'unavailable';}
    if(data)await apply(data);
  }else throw Error('Unknown operation');
  b.attempt=new Date().toISOString();
  await save(s);
  return summary(s);
}
