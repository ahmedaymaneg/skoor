import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';

const SUPABASE_URL = 'https://elfjzpajmokgkpyzpvou.supabase.co';
const SUPABASE_KEY = 'sb_publishable_CAGzqxQeql9DIq7o4gn2wQ_ZpQZrfXd';

export const sb = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
});

const GUEST_KEY = 'skoor.guest.v1';

/* ---------- guest progress (this device only) ---------- */
export function guestAll(){
  try { return JSON.parse(localStorage.getItem(GUEST_KEY) || '{}'); } catch { return {}; }
}
function guestWrite(obj){
  try { localStorage.setItem(GUEST_KEY, JSON.stringify(obj)); } catch {}
}
export function guestBest(gameId){
  const g = guestAll()[gameId];
  return g && typeof g.best === 'number' ? g.best : 0;
}
export function guestRecord(gameId, score){
  const all = guestAll();
  const cur = all[gameId] || { best: 0, plays: 0 };
  cur.best = Math.max(cur.best || 0, Math.round(score));
  cur.plays = (cur.plays || 0) + 1;
  all[gameId] = cur;
  guestWrite(all);
  return cur.best;
}

/* ---------- session ---------- */
export async function getUser(){
  const { data } = await sb.auth.getSession();
  return (data && data.session && data.session.user) || null;
}
export function onAuth(cb){ sb.auth.onAuthStateChange((_e, s) => cb((s && s.user) || null)); }

export async function signUp(email, password, name){
  const { data, error } = await sb.auth.signUp({
    email, password,
    options: { data: { display_name: (name || '').trim() || email.split('@')[0] } }
  });
  if (error) throw error;
  if (!data.session) {
    const { error: e2 } = await sb.auth.signInWithPassword({ email, password });
    if (e2) throw new Error('اتعمل الحساب. محتاج تأكيد الإيميل قبل الدخول.');
  }
  const u = (data.user) || null;
  if (u) { try { await ensureProfile(u); } catch {} }
  return u;
}
export async function signIn(email, password){
  const { data, error } = await sb.auth.signInWithPassword({ email, password });
  if (error) throw error;
  if (data.user) { try { await ensureProfile(data.user); } catch {} }
  return data.user;
}
export async function signOut(){ await sb.auth.signOut(); }

export async function ensureProfile(user){
  const name = (user.user_metadata && user.user_metadata.display_name) || (user.email || '').split('@')[0];
  await sb.from('profiles').upsert({ id: user.id, display_name: name }, { onConflict: 'id', ignoreDuplicates: true });
}

/* ---------- progress ---------- */
export async function fetchMyProgress(){
  const user = await getUser();
  if (!user) return {};
  const { data, error } = await sb.from('progress').select('game_id,best,plays').eq('user_id', user.id);
  if (error) return {};
  const out = {};
  for (const r of data) out[r.game_id] = { best: r.best, plays: r.plays };
  return out;
}

export async function bestOf(gameId){
  const user = await getUser();
  if (!user) return guestBest(gameId);
  const { data } = await sb.from('progress').select('best').eq('user_id', user.id).eq('game_id', gameId).maybeSingle();
  return (data && data.best) || 0;
}

export async function saveScore(gameId, score, extra){
  score = Math.max(0, Math.round(Number(score) || 0));
  const user = await getUser();
  if (!user) return { guest: true, best: guestRecord(gameId, score) };
  const { data: cur } = await sb.from('progress').select('best,plays,extra')
    .eq('user_id', user.id).eq('game_id', gameId).maybeSingle();
  const row = {
    user_id: user.id,
    game_id: gameId,
    best: Math.max(score, (cur && cur.best) || 0),
    plays: ((cur && cur.plays) || 0) + 1,
    extra: Object.assign({}, (cur && cur.extra) || {}, extra || {}),
    updated_at: new Date().toISOString()
  };
  const { error } = await sb.from('progress').upsert(row, { onConflict: 'user_id,game_id' });
  if (error) return { guest: false, best: row.best, error: error.message };
  return { guest: false, best: row.best };
}

export async function leaderboard(gameId, limit = 10){
  const { data, error } = await sb.from('progress')
    .select('best,updated_at,profiles(display_name)')
    .eq('game_id', gameId).gt('best', 0)
    .order('best', { ascending: false }).limit(limit);
  if (error) return [];
  return (data || []).map((r, i) => ({
    rank: i + 1,
    best: r.best,
    name: (r.profiles && r.profiles.display_name) || 'لاعب'
  }));
}

/* ---------- guest -> account ---------- */
export async function migrateGuest(){
  const user = await getUser();
  if (!user) return 0;
  const all = guestAll();
  let moved = 0;
  for (const gameId of Object.keys(all)) {
    const g = all[gameId] || {};
    if (!g.best && !g.plays) continue;
    const { data: cur } = await sb.from('progress').select('best,plays')
      .eq('user_id', user.id).eq('game_id', gameId).maybeSingle();
    const row = {
      user_id: user.id,
      game_id: gameId,
      best: Math.max(g.best || 0, (cur && cur.best) || 0),
      plays: (g.plays || 0) + ((cur && cur.plays) || 0),
      extra: {},
      updated_at: new Date().toISOString()
    };
    const { error } = await sb.from('progress').upsert(row, { onConflict: 'user_id,game_id' });
    if (!error) moved++;
  }
  if (moved) { try { localStorage.removeItem(GUEST_KEY); } catch {} }
  return moved;
}
