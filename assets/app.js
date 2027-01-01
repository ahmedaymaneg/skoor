import { GAMES } from './catalog.js';
import {
  sb, getUser, onAuth, signIn, signUp, signOut,
  fetchMyProgress, guestAll, migrateGuest
} from './db.js';

const $ = (s, r = document) => r.querySelector(s);
const grid = $('#grid');
const chips = $('#chips');
const emptyEl = $('#empty');
const countEl = $('#games-count');
const btnAccount = $('#btn-account');

let state = { tag: 'الكل', q: '', bests: {}, user: null };

/* ---------- catalog render ---------- */
function bestFor(id){
  const b = state.bests[id];
  return (b && b.best) || 0;
}
function cardHTML(g){
  const best = bestFor(g.id);
  const bestTxt = best > 0 ? 'أفضل: ' + best.toLocaleString('ar-EG') : 'لسه ملعبتش';
  return `<a class="card ${g.grad}" href="${g.path}" data-id="${g.id}">
    <div class="card-art"><span class="card-ico">${g.svg}</span></div>
    <span class="card-play">العب ▸</span>
    <div class="card-body">
      <h3>${g.title}</h3>
      <p class="card-desc">${g.desc}</p>
      <div class="card-meta">
        <span class="tag">${g.tag}</span>
        <span class="best${best > 0 ? '' : ' none'}">${bestTxt}</span>
      </div>
    </div>
  </a>`;
}
function renderGrid(){
  const q = state.q.trim();
  const list = GAMES.filter(g =>
    (state.tag === 'الكل' || g.tag === state.tag) &&
    (!q || g.title.includes(q) || g.desc.includes(q) || g.tag.includes(q))
  );
  grid.innerHTML = list.map(cardHTML).join('');
  emptyEl.hidden = list.length > 0;
  countEl.textContent = list.length.toLocaleString('ar-EG') + ' لعبة';
}
function renderChips(){
  const tags = ['الكل', ...Array.from(new Set(GAMES.map(g => g.tag)))];
  chips.innerHTML = tags.map(t =>
    `<button class="chip${t === state.tag ? ' active' : ''}" type="button" data-tag="${t}">${t}</button>`
  ).join('');
}
chips.addEventListener('click', e => {
  const b = e.target.closest('.chip'); if (!b) return;
  state.tag = b.dataset.tag; renderChips(); renderGrid();
});
$('#q').addEventListener('input', e => { state.q = e.target.value; renderGrid(); });

/* ---------- my scores ---------- */
function renderMyScores(){
  const sec = $('#my-scores'), box = $('#scorelist');
  const rows = GAMES.filter(g => bestFor(g.id) > 0);
  if (!rows.length) { sec.hidden = true; return; }
  sec.hidden = false;
  box.innerHTML = rows.map(g =>
    `<div class="scorerow"><span><i class="ico-sm">${g.svg}</i> ${g.title}</span><b>${bestFor(g.id).toLocaleString('ar-EG')}</b></div>`
  ).join('');
}

/* ---------- account UI ---------- */
function renderAccount(){
  const u = state.user;
  if (u) {
    const name = (u.user_metadata && u.user_metadata.display_name) || (u.email || '').split('@')[0];
    btnAccount.className = 'user-chip';
    btnAccount.innerHTML = `<span class="avatar">${(name || '؟').trim().charAt(0)}</span><span>${name}</span>`;
    btnAccount.dataset.mode = 'profile';
  } else {
    btnAccount.className = 'btn btn-ghost';
    btnAccount.textContent = 'دخول';
    btnAccount.dataset.mode = 'login';
  }
}

async function refreshBests(){
  const local = guestAll();
  const map = {};
  for (const g of GAMES) {
    const l = local[g.id];
    if (l && l.best) map[g.id] = { best: l.best, plays: l.plays || 0 };
  }
  if (state.user) {
    const remote = await fetchMyProgress();
    for (const k of Object.keys(remote)) {
      const cur = map[k] || { best: 0, plays: 0 };
      map[k] = { best: Math.max(cur.best, remote[k].best), plays: (cur.plays || 0) + (remote[k].plays || 0) };
    }
  }
  state.bests = map;
  renderGrid(); renderMyScores();
}

/* ---------- modals ---------- */
const authModal = $('#auth-modal');
const profileModal = $('#profile-modal');
let authMode = 'login';

function openModal(m){ m.hidden = false; document.body.style.overflow = 'hidden'; }
function closeModals(){
  authModal.hidden = true; profileModal.hidden = true;
  document.body.style.overflow = '';
  $('#auth-msg').textContent = '';
  $('#auth-msg').className = 'form-msg';
}
document.addEventListener('click', e => {
  if (e.target.closest('[data-close]')) closeModals();
  if (e.target.classList && e.target.classList.contains('modal')) closeModals();
  if (e.target.closest('[data-open-signup]')) { e.preventDefault(); openAuth('signup'); }
});
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeModals(); });

function setAuthMode(mode){
  authMode = mode;
  document.querySelectorAll('.tab').forEach(t => t.classList.toggle('active', t.dataset.tab === mode));
  document.querySelectorAll('[data-only-signup]').forEach(el => { el.hidden = mode !== 'signup'; });
  $('#auth-submit').textContent = mode === 'signup' ? 'اعمل الحساب' : 'دخول';
  $('#f-pass').setAttribute('autocomplete', mode === 'signup' ? 'new-password' : 'current-password');
  $('#auth-msg').textContent = ''; $('#auth-msg').className = 'form-msg';
}
function openAuth(mode){ setAuthMode(mode || 'login'); openModal(authModal); setTimeout(() => $('#f-email').focus(), 50); }

document.querySelectorAll('.tab').forEach(t => t.addEventListener('click', () => setAuthMode(t.dataset.tab)));

btnAccount.addEventListener('click', async () => {
  if (state.user) {
    const name = (state.user.user_metadata && state.user.user_metadata.display_name) || state.user.email;
    $('#prof-name').textContent = name;
    const rows = GAMES.filter(g => bestFor(g.id) > 0);
    $('#prof-scores').innerHTML = rows.length
      ? rows.map(g => `<div class="scorerow"><span><i class="ico-sm">${g.svg}</i> ${g.title}</span><b>${bestFor(g.id).toLocaleString('ar-EG')}</b></div>`).join('')
      : '<p class="muted">لسه ملعبتش حاجة. ابدأ من فوق.</p>';
    openModal(profileModal);
  } else {
    openAuth('login');
  }
});

$('#btn-logout').addEventListener('click', async () => {
  await signOut();
  state.user = null; renderAccount(); await refreshBests(); closeModals();
});

$('#auth-form').addEventListener('submit', async e => {
  e.preventDefault();
  const msg = $('#auth-msg');
  const email = $('#f-email').value.trim();
  const pass = $('#f-pass').value;
  const name = $('#f-name').value.trim();
  msg.className = 'form-msg';
  if (!email || !pass) { msg.textContent = 'اكتب الإيميل وكلمة السر.'; msg.className = 'form-msg err'; return; }
  if (authMode === 'signup' && pass.length < 6) { msg.textContent = 'كلمة السر ٦ حروف على الأقل.'; msg.className = 'form-msg err'; return; }
  const btn = $('#auth-submit');
  btn.disabled = true; btn.textContent = 'لحظة…';
  try {
    if (authMode === 'signup') { await signUp(email, pass, name); }
    else { await signIn(email, pass); }
    const u = await getUser();
    state.user = u;
    const moved = u ? await migrateGuest() : 0;
    renderAccount(); await refreshBests(); closeModals();
    if (moved) { /* progress moved silently */ }
  } catch (err) {
    msg.textContent = arabicError(err && err.message);
    msg.className = 'form-msg err';
  } finally {
    btn.disabled = false; btn.textContent = authMode === 'signup' ? 'اعمل الحساب' : 'دخول';
  }
});

function arabicError(m){
  const s = String(m || '');
  if (/Invalid login credentials/i.test(s)) return 'الإيميل أو كلمة السر غلط.';
  if (/already registered|already exists/i.test(s)) return 'الإيميل ده معمول بيه حساب قبل كده. جرّب تدخل.';
  if (/Password should be at least/i.test(s)) return 'كلمة السر قصيرة. ٦ حروف على الأقل.';
  if (/Unable to validate email|invalid email/i.test(s)) return 'اكتب إيميل صحيح.';
  if (/Email not confirmed/i.test(s)) return 'الإيميل لسه متأكدش.';
  if (/rate limit|too many/i.test(s)) return 'محاولات كتير. استنى دقيقة وجرب تاني.';
  if (/fetch|network|Failed/i.test(s)) return 'في مشكلة في الاتصال. جرّب تاني.';
  return 'حصلت مشكلة. جرّب تاني.';
}

/* ---------- boot ---------- */
(async function init(){
  renderChips(); renderGrid(); renderAccount();
  const u = await getUser();
  state.user = u; renderAccount();
  await refreshBests();
  if (location.hash === '#login') openAuth('login');
  if (location.hash === '#signup') openAuth('signup');
  onAuth(async (_user) => {
    const cur = await getUser();
    const changed = (!!cur) !== (!!state.user);
    state.user = cur; renderAccount();
    if (changed) await refreshBests();
  });
})();
