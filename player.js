// Spielt einen Song, ohne ihn anzuzeigen. Zwei Wege mit derselben Bedienung:
//  voll:  Web Playback SDK von Spotify, ganzer Song, braucht Anmeldung mit Premium
//  probe: eingebetteter Player von Spotify, 30 Sekunden, ohne Anmeldung
import { angemeldet, zugang, abmelden } from './konto.js';

const hoerer = new Set();
export const player = {
  zustand: 'leer', text: '', pos: 0, dauer: 0, id: null, art: 'probe',
  hoere(f) { hoerer.add(f); },
  async lade(id, { sofort = true } = {}) {
    const nr = ++versuch;
    this.stopp();
    versuch = nr;
    this.id = id;
    setze('laedt', { pos: 0, dauer: 0 });
    if (!navigator.onLine) return setze('fehler', { text: 'Du bist offline. Für die Musik brauchst du Internet.' });
    clearTimeout(wecker);
    wecker = setTimeout(() => { if (nr === versuch && this.zustand === 'laedt') setze('fehler', { text: 'Spotify antwortet nicht. Prüfe deine Internetverbindung und versuch es noch mal.' }); }, 15000);
    this.art = angemeldet() ? 'voll' : 'probe';
    try { await (this.art === 'voll' ? ladeVoll(id, nr, sofort) : ladeProbe(id, nr, sofort)); }
    catch (e) { if (nr === versuch) setze('fehler', { text: e.satz || 'Spotify lädt nicht. Prüfe deine Internetverbindung oder schalte deinen Werbeblocker aus.' }); }
  },
  taste() {
    if (this.zustand === 'spielt') return this.pause();
    if (this.zustand === 'ende' || this.zustand === 'fehler') return this.lade(this.id);
    if (this.art === 'voll') { sdk?.activateElement?.(); return this.zustand === 'bereit' ? starteVoll(this.id, versuch) : sdk?.resume(); }
    this.zustand === 'bereit' ? regler?.play() : regler?.resume();
  },
  pause() { this.art === 'voll' ? sdk?.pause() : regler?.pause(); },
  stopp() {
    versuch++;
    clearTimeout(endeWecker); clearTimeout(wecker);
    if (this.zustand === 'spielt' || this.zustand === 'laedt') this.pause();
    this.zustand = 'leer';
  },
  // Muss aus einem Tipp heraus aufgerufen werden: Danach darf die Seite von selbst Ton abspielen.
  wecke() { if (angemeldet()) baueSdk().then(() => sdk?.activateElement?.()).catch(() => {}); else ladeSkript('https://open.spotify.com/embed/iframe-api/v1', 'onSpotifyIframeApiReady').catch(() => {}); },
};
let versuch = 0, wecker = 0, endeWecker = 0;
const GESPERRT = { text: 'Dieser Song ist auf Spotify hier nicht verfügbar.', gesperrt: true };
function setze(zustand, rest = {}) { Object.assign(player, { zustand, text: '', gesperrt: false }, rest); hoerer.forEach(f => f(player)); }
function stand(pos, dauer, pausiert) {
  clearTimeout(endeWecker);
  const rest = dauer - pos;
  if (pausiert && dauer && rest < 700) return setze('ende', { pos: dauer, dauer });
  setze(pausiert ? 'pause' : 'spielt', { pos, dauer });
  // Das Ende meldet Spotify nicht immer. Kommt nach der letzten Sekunde nichts mehr, ist es vorbei.
  if (!pausiert && dauer && rest < 2500) endeWecker = setTimeout(() => setze('ende', { pos: dauer, dauer }), rest + 700);
}

const skripte = {};
export function ladeSkript(src, rueckruf) {
  return skripte[src] ??= new Promise((ok, nein) => {
    const s = document.createElement('script');
    if (rueckruf) window[rueckruf] = ok; else s.onload = () => ok();
    s.src = src; s.async = true;
    s.onerror = () => { delete skripte[src]; s.remove(); nein(new Error(src)); };
    document.head.append(s);
  });
}

/* ---------- 30 Sekunden ---------- */
let regler = null, gestartet = false, brauchtTipp = false, bereitFuer = 0, sofortP = true;
async function ladeProbe(id, nr, sofort) {
  gestartet = false; sofortP = sofort;
  const api = await ladeSkript('https://open.spotify.com/embed/iframe-api/v1', 'onSpotifyIframeApiReady');
  if (nr !== versuch) return;
  const uri = 'spotify:track:' + id;
  if (regler) return regler.loadUri(uri);
  api.createController(document.getElementById('player'), { uri, width: 300, height: 80 }, c => {
    regler = c;
    const r = document.querySelector('#fenster iframe');
    r.title = 'Verdeckter Spotify-Player'; r.tabIndex = -1;
    c.addListener('ready', bereit);
    c.addListener('playback_update', e => {
      const d = e.data;
      if (player.art !== 'probe' || player.zustand === 'leer') { if (!d.isPaused) c.pause(); return; }
      if (d.playingURI && d.playingURI !== 'spotify:track:' + player.id) return;
      if (!d.isPaused && !d.isBuffering && d.playingURI) gestartet = true;
      if (gestartet) stand(d.position, d.duration, d.isPaused);
      else if (d.isPaused && d.duration && player.zustand === 'laedt') { const nr = versuch; setTimeout(() => blockiert(nr), 1000); }
    });
    c.addListener('error', () => { if (player.art === 'probe' && player.zustand !== 'leer') setze('fehler', GESPERRT); });
  });
}
function bereit() {
  if (bereitFuer === versuch || gestartet || player.zustand !== 'laedt') return;
  const nr = bereitFuer = versuch;
  if (!sofortP || brauchtTipp) return setze('bereit');
  regler.play();
  // Manche Browser (vor allem auf dem iPhone) verlangen erst einen Tipp auf die Taste.
  // Dann den Player frisch laden, damit Spotifys Werbetafel nicht über seiner Taste liegt.
  setTimeout(() => blockiert(nr), 9000);
}
function blockiert(nr) {
  if (nr !== versuch || gestartet || brauchtTipp || player.zustand !== 'laedt') return;
  brauchtTipp = true;
  regler.loadUri('spotify:track:' + player.id);
  setTimeout(() => { if (nr === versuch && !gestartet && player.zustand === 'laedt') setze('bereit'); }, 900);
}

/* ---------- Ganzer Song ---------- */
let sdk = null, geraet = null, sdkVersprechen = null, takt = 0;
const satz = t => Object.assign(new Error(t), { satz: t });
function baueSdk() {
  return sdkVersprechen ??= (async () => {
    await ladeSkript('https://sdk.scdn.co/spotify-player.js', 'onSpotifyWebPlaybackSDKReady');
    await new Promise((ok, nein) => {
      sdk = new Spotify.Player({ name: 'Songkarten', volume: 1, getOAuthToken: f => zugang().then(f).catch(() => nein(satz('Deine Spotify-Anmeldung ist abgelaufen. Verbinde dich auf der Startseite neu.'))) });
      sdk.addListener('ready', e => { geraet = e.device_id; ok(); });
      sdk.addListener('not_ready', () => { geraet = null; });
      sdk.addListener('initialization_error', () => nein(satz('In diesem Browser laufen keine ganzen Songs. Trenne Spotify auf der Startseite, um Hörproben zu hören.')));
      sdk.addListener('authentication_error', () => { abmelden(); nein(satz('Spotify hat die Anmeldung abgelehnt. Verbinde dich auf der Startseite neu.')); });
      sdk.addListener('account_error', () => nein(satz('Für ganze Songs brauchst du Spotify Premium.')));
      sdk.addListener('playback_error', () => { if (player.art === 'voll' && player.zustand !== 'leer') setze('fehler', GESPERRT); });
      sdk.addListener('autoplay_failed', () => { if (player.art === 'voll') setze('bereit'); });
      sdk.addListener('player_state_changed', standVoll);
      sdk.connect().then(da => da || nein(satz('Keine Verbindung zu Spotify. Versuch es noch mal.')));
    });
  })().catch(e => { sdkVersprechen = null; sdk?.disconnect?.(); sdk = geraet = null; throw e; });
}
async function ladeVoll(id, nr, sofort) {
  await baueSdk();
  if (nr !== versuch) return;
  if (!sofort) return setze('bereit');
  await starteVoll(id, nr);
}
async function starteVoll(id, nr) {
  if (player.zustand === 'bereit') setze('laedt', { pos: 0, dauer: 0 });
  if (!geraet) { sdkVersprechen = null; await baueSdk(); }
  let r;
  for (let i = 0; i < 4; i++) {
    r = await fetch('https://api.spotify.com/v1/me/player/play?device_id=' + encodeURIComponent(geraet), { method: 'PUT', headers: { Authorization: 'Bearer ' + await zugang(), 'Content-Type': 'application/json' }, body: JSON.stringify({ uris: ['spotify:track:' + id] }) });
    if (nr !== versuch) return;
    if (r.ok) break;
    if (![404, 429, 500, 502, 503].includes(r.status)) break; // 404: Spotify kennt das neue Abspielgerät noch nicht
    await new Promise(f => setTimeout(f, r.status === 429 ? 1000 * Math.min(8, +r.headers.get('Retry-After') || 2) : 700));
  }
  if (nr !== versuch || r.ok) return;
  setze('fehler', { text: r.status === 403 ? 'Dieses Spotify-Konto ist nicht freigeschaltet. Es braucht Premium und einen Eintrag unter „User Management“.' : r.status === 401 ? 'Deine Spotify-Anmeldung ist abgelaufen. Verbinde dich auf der Startseite neu.' : 'Spotify spielt den Song gerade nicht ab. Versuch es noch mal.' });
}
function standVoll(z) {
  clearInterval(takt);
  if (player.art !== 'voll' || !z) return;
  const t = z.track_window?.current_track, unser = t && (t.id === player.id || t.linked_from?.id === player.id);
  if (player.zustand === 'leer') { if (!z.paused) sdk.pause(); return; }
  if (!unser) {
    // Nach unserem Song würde Spotify mit ähnlicher Musik weitermachen. Das wollen wir nicht.
    if ((z.track_window?.previous_tracks || []).some(p => p.id === player.id || p.linked_from?.id === player.id)) { if (!z.paused) sdk.pause(); setze('ende', { pos: player.dauer }); }
    return;
  }
  if (z.paused && z.position === 0 && player.zustand === 'laedt') return;
  if (z.paused && z.position === 0 && player.zustand === 'spielt') return setze('ende', { pos: z.duration, dauer: z.duration });
  stand(z.position, z.duration, z.paused);
  if (!z.paused) { const ab = Date.now() - z.position; takt = setInterval(() => player.zustand === 'spielt' && player.art === 'voll' ? stand(Math.min(Date.now() - ab, z.duration), z.duration, false) : clearInterval(takt), 1000); }
}
