// Anmeldung bei Spotify (Authorization Code mit PKCE, ohne eigenen Server). Nötig nur für ganze Songs.
import { SPOTIFY_CLIENT_ID } from './config.js';
const RECHTE = 'streaming user-read-email user-read-private user-modify-playback-state user-read-playback-state';
const lies = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
export const adresse = () => location.origin + location.pathname.replace(/index\.html$/, '');
export const clientId = () => localStorage.getItem('clientId') || SPOTIFY_CLIENT_ID;
export const setzeClientId = id => { id && id !== SPOTIFY_CLIENT_ID ? localStorage.setItem('clientId', id) : localStorage.removeItem('clientId'); };
export const angemeldet = () => !!lies('spotify')?.refresh;
export function abmelden() { localStorage.removeItem('spotify'); }

const b64 = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export async function anmelden() {
  const geheim = b64(crypto.getRandomValues(new Uint8Array(48))), state = b64(crypto.getRandomValues(new Uint8Array(12)));
  const probe = b64(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(geheim)));
  localStorage.setItem('anmeldung', JSON.stringify({ geheim, state, id: clientId() }));
  location.assign('https://accounts.spotify.com/authorize?' + new URLSearchParams({ client_id: clientId(), response_type: 'code', redirect_uri: adresse(), scope: RECHTE, code_challenge_method: 'S256', code_challenge: probe, state }));
}
// Nach der Rückkehr von Spotify. Gibt null zurück, wenn es nichts zu tun gab, sonst {ok} oder {fehler}.
export async function rueckkehr() {
  const q = new URLSearchParams(location.search);
  if (!q.has('code') && !q.has('error')) return null;
  history.replaceState(null, '', adresse());
  const a = lies('anmeldung');
  localStorage.removeItem('anmeldung');
  if (q.has('error')) return { fehler: 'Du hast die Anmeldung bei Spotify abgebrochen.' };
  if (!a || a.state !== q.get('state')) return { fehler: 'Das hat nicht geklappt. Verbinde dich noch mal mit Spotify.' };
  try { await hole({ grant_type: 'authorization_code', code: q.get('code'), redirect_uri: adresse(), client_id: a.id, code_verifier: a.geheim }, a.id); return { ok: true }; }
  catch { return { fehler: 'Spotify hat die Anmeldung abgelehnt. Prüfe die Client-ID und die Redirect-Adresse.' }; }
}
async function hole(daten, id) {
  const r = await fetch('https://accounts.spotify.com/api/token', { method: 'POST', body: new URLSearchParams(daten) });
  if (!r.ok) { const e = new Error('token'); e.status = r.status; throw e; }
  const t = await r.json(), alt = lies('spotify');
  localStorage.setItem('spotify', JSON.stringify({ zugang: t.access_token, refresh: t.refresh_token || alt?.refresh, bis: Date.now() + t.expires_in * 1000, id }));
  return t.access_token;
}
let laeuft = null;
export async function zugang() {
  const t = lies('spotify');
  if (!t) throw new Error('abgemeldet');
  if (t.bis - Date.now() > 60000) return t.zugang;
  return laeuft ??= hole({ grant_type: 'refresh_token', refresh_token: t.refresh, client_id: t.id }, t.id)
    .catch(e => { if (e.status >= 400 && e.status < 500) abmelden(); throw e; }).finally(() => { laeuft = null; });
}
