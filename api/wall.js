// GET /api/wall -> JPEG wallpaper of Mo's day for his phone lock screen. Read-only.
// Auth: Bearer or ?key= with a read-only widget key. ?layout=compact fits under the tall clock; ?w= ?h= ?top= adjust the size.
import { timingSafeEqual } from 'crypto';
import { wallData, renderWall, plainBg, renderSmall, isSmallWidget, smallData } from './_wall.js';

export const config = { maxDuration: 30 };
function eq(a, b) { const x = Buffer.from(String(a || '')), y = Buffer.from(String(b || '')); return y.length > 0 && x.length === y.length && timingSafeEqual(x, y); }

export default async function handler(req, res) {
  // the bare background pictures carry no data, so they need no key
  if (req.query.plain) {
    try { res.setHeader('Content-Type', 'image/jpeg'); res.setHeader('Cache-Control', 'public, max-age=300'); res.status(200).send(await plainBg(String(req.query.plain))); }
    catch (e) { res.status(500).json({ error: String((e && e.message) || e) }); }
    return;
  }
  const h = String(req.headers.authorization || '');
  const tok = h.startsWith('Bearer ') ? h.slice(7).trim() : String(req.query.key || '');
  if (!(eq(tok, process.env.WIDGET_TOKEN) || eq(tok, process.env.MOOS_WIDGET_TOKEN))) { res.status(401).json({ error: 'Unauthorized' }); return; }
  // plain numbers for widgets the phone draws itself: ?data=main | weather | coin | sol | eth | btc
  if (req.query.data) {
    try { const k = String(req.query.data); res.setHeader('Cache-Control', 'no-store'); res.status(200).json(k === 'main' ? await wallData() : await smallData(k)); }
    catch (e) { res.status(500).json({ error: String((e && e.message) || e) }); }
    return;
  }
  try {
    const img = isSmallWidget(String(req.query.widget || '')) ? await renderSmall(String(req.query.widget)) : await renderWall(await wallData(), { w: req.query.w, h: req.query.h, top: req.query.top, layout: req.query.layout, bg: req.query.bg, widget: req.query.widget, mono: req.query.mono });
    res.setHeader('Content-Type', img[0] === 0x89 ? 'image/png' : 'image/jpeg'); res.setHeader('Cache-Control', 'no-store');
    res.status(200).send(img);
  } catch (e) { res.status(500).json({ error: String((e && e.message) || e) }); }
}
