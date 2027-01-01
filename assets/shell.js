import { gameById } from './catalog.js';
import { getUser, bestOf, saveScore, leaderboard } from './db.js';

const $ = (s, r = document) => r.querySelector(s);

export function fitCanvas(canvas, maxH){
  const stage = canvas.parentElement;
  const rect = stage.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.max(240, Math.floor(rect.width));
  const h = Math.max(200, Math.floor(maxH ? Math.min(rect.height, maxH) : rect.height));
  canvas.width = Math.floor(w * dpr);
  canvas.height = Math.floor(h * dpr);
  canvas.style.width = w + 'px';
  canvas.style.height = h + 'px';
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { w, h, ctx };
}

export async function startGame(gameId, opts = {}){
  const g = gameById(gameId) || { title: 'لعبة', icon: '🎮' };
  const head = $('#ghead');
  const stage = $('#stage');
  const hintEl = $('#ghint');

  head.innerHTML = `
    <a class="gback" href="../index.html" aria-label="رجوع">→</a>
    <div class="gtitle"><i class="ico-sm">${g.svg || ''}</i><h1>${g.title}</h1></div>
    <div class="gscore"><span>النتيجة</span><b id="g-score">0</b></div>
    <div class="gbest"><span>أفضل</span><b id="g-best">0</b></div>
    <button class="gboard" id="g-board" type="button">🏆 الصدارة</button>
  `;
  if (hintEl && opts.hint) hintEl.textContent = opts.hint;

  const overlay = document.createElement('div');
  overlay.className = 'goverlay';
  overlay.hidden = true;
  stage.appendChild(overlay);

  const boardModal = document.createElement('div');
  boardModal.className = 'modal';
  boardModal.hidden = true;
  boardModal.innerHTML = `<div class="modal-card" role="dialog" aria-modal="true">
      <button class="modal-x" type="button" data-close aria-label="إغلاق">✕</button>
      <h3>🏆 أعلى النتايج — ${g.title}</h3>
      <div class="board" id="board-list"><p class="muted">بنحمّل…</p></div>
    </div>`;
  document.body.appendChild(boardModal);
  boardModal.addEventListener('click', e => {
    if (e.target === boardModal || e.target.closest('[data-close]')) boardModal.hidden = true;
  });

  const scoreEl = $('#g-score');
  const bestEl = $('#g-best');

  let best = 0;
  try { best = await bestOf(gameId); } catch { best = 0; }
  bestEl.textContent = fmt(best);

  let restartCb = null;

  const api = {
    gameId,
    get best(){ return best; },
    setScore(n){ scoreEl.textContent = fmt(n); },
    setBest(n){ best = Math.max(best, n); bestEl.textContent = fmt(best); },
    setHint(t){ if (hintEl) hintEl.textContent = t; },
    onRestart(cb){ restartCb = cb; },
    async openBoard(){ await showBoard(); },
    async finish(score, extra){
      score = Math.max(0, Math.round(score || 0));
      scoreEl.textContent = fmt(score);
      const isNew = score > best;
      let res = { guest: true, best: Math.max(best, score) };
      try { res = await saveScore(gameId, score, extra); } catch {}
      best = Math.max(best, score, res.best || 0);
      bestEl.textContent = fmt(best);
      overlay.hidden = false;
      overlay.innerHTML = `
        <div class="gcard">
          <p class="gkicker">${isNew ? '🎉 رقم جديد!' : 'خلصت الجولة'}</p>
          <div class="gbig">${fmt(score)}</div>
          <p class="gmuted">أفضل نتيجة: <b>${fmt(best)}</b></p>
          ${res.guest ? '<p class="gsmall">نتايجك محفوظة على الجهاز. <a href="../index.html#signup">اعمل حساب</a> علشان تتحفظ في كل الأجهزة وتدخل الصدارة.</p>' : ''}
          <div class="grow">
            <button class="btn btn-primary" id="g-again" type="button">العب تاني</button>
            <button class="btn btn-outline" id="g-lb" type="button">🏆 الصدارة</button>
          </div>
        </div>`;
      $('#g-again').onclick = () => { overlay.hidden = true; if (restartCb) restartCb(); };
      $('#g-lb').onclick = () => showBoard();
    }
  };

  async function showBoard(){
    boardModal.hidden = false;
    const list = $('#board-list');
    list.innerHTML = '<p class="muted">بنحمّل…</p>';
    let rows = [];
    try { rows = await leaderboard(gameId, 10); } catch {}
    const user = await getUser().catch(() => null);
    if (!rows.length) { list.innerHTML = '<p class="muted">مفيش نتايج مسجلة بعد. خليك أول واحد.</p>'; return; }
    list.innerHTML = rows.map(r => `<div class="brow"><span class="brank">${r.rank}</span><span class="bname">${escapeHtml(r.name)}</span><b>${fmt(r.best)}</b></div>`).join('')
      + (user ? '' : '<p class="gsmall">الصدارة بتاعة الحسابات. <a href="../index.html#signup">اعمل حساب</a> وادخلها.</p>');
  }
  $('#g-board').onclick = showBoard;

  window.addEventListener('resize', () => { if (opts.onResize) opts.onResize(); });
  return api;
}

function fmt(n){ return (Math.round(n || 0)).toLocaleString('ar-EG'); }
function escapeHtml(s){ return String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }

/* tiny helpers shared by games */
export const rand = (a, b) => a + Math.random() * (b - a);
export const randInt = (a, b) => Math.floor(rand(a, b + 1));
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export function tap(el, cb){
  el.addEventListener('touchstart', e => { e.preventDefault(); cb(e); }, { passive: false });
  el.addEventListener('mousedown', e => { e.preventDefault(); cb(e); });
}
