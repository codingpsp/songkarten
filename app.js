import { player } from './player.js';
import { angemeldet, anmelden, abmelden, rueckkehr, clientId, setzeClientId, adresse } from './konto.js';
import { scanne, stoppeKamera, kameraAn, lampe } from './scan.js';
import { eroeffne, trete, neuerCode } from './netz.js';
import { ladeSkript } from './player.js';
import * as R from './runde.js';

const $ = id => document.getElementById(id);
const lies = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const merke = (k, v) => localStorage.setItem(k, JSON.stringify(v));
function h(art, eig = {}, ...kinder) {
  const [tag, ...kl] = art.split('.'), e = document.createElement(tag);
  if (kl.length) e.className = kl.join(' ');
  for (const [k, v] of Object.entries(eig)) if (k in e && k !== 'style') e[k] = v; else if (v != null) e.setAttribute(k, v);
  e.append(...kinder.filter(k => k != null && k !== false));
  return e;
}
const SEITEN = ['start', 'beitritt', 'scan', 'lobby', 'spiel'];
let K = null; // alle Karten: [Band, Titel, Jahr, Spotify-ID, Festivaljahr, Bühne]
const ladeKarten = async () => K ??= await (await fetch('daten/karten.json')).json();
const ich = lies('ich') || { id: crypto.randomUUID?.() || String(Math.random()).slice(2), name: '' };

let modus = null;            // null, 'karte' (gedruckt), 'host' oder 'gast'
let r = null, s = null;      // r: vollständiger Stand (nur Host), s: meine Ansicht
let netz = null, musik = { zustand: 'leer', pos: 0, dauer: 0, text: '' };
let blick = null, zweifelt = false, zslot = null, gespielt = 0, gesetztSeit = 0;

/* ---------- Seiten ---------- */
let wach = null;
const haltWach = async () => { try { wach = await navigator.wakeLock?.request('screen'); } catch { wach = null; } };
function zeige(name) {
  for (const x of SEITEN) $(x).hidden = x !== name;
  if (document.body.dataset.seite !== name) scrollTo(0, 0);
  document.body.dataset.seite = name;
  if (name !== 'spiel') stimmung('');
  if (name === 'start') { wach?.release?.().catch(() => {}); wach = null; malStart(); } else if (!wach) haltWach();
}
// Beim Aufdecken wird der ganze Bildschirm grün oder rot.
function stimmung(s) {
  document.body.classList.toggle('gut', s === 'gut'); document.body.classList.toggle('schlecht', s === 'schlecht');
  document.querySelector('meta[name=theme-color]').content = s === 'gut' ? '#006450' : s === 'schlecht' ? '#8c1c13' : '#0b0b0a';
}
function melde(text, wo = 'meldung') { $(wo).textContent = text || ''; $(wo).hidden = !text; }
function band(text) { $('band').textContent = text || ''; $('band').hidden = !text; }
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { wach = null; if (kameraAn()) { stoppeKamera(); zeige('start'); } }
  else if (document.body.dataset.seite !== 'start') haltWach();
});
function malStart() {
  $('spotifyknopf').textContent = angemeldet() ? 'Spotify verbunden' : 'Ganze Songs hören';
  const alt = lies('letzte');
  const frisch = alt && Date.now() - alt.um < 6 * 3600e3;
  $('weiterspielen').hidden = !frisch;
  $('eroeffnen').className = frisch ? 'neben' : 'haupt';
  if (frisch) $('weiterspielen').textContent = `Spiel ${alt.code} fortsetzen`;
}

/* ---------- Gedruckte Karten ---------- */
async function kameraKarte() {
  melde('');
  player.stopp(); player.wecke();
  modus = 'karte';
  zeige('scan');
  try { await scanne(k => { if (k.raum) return oeffneBeitritt('gast', k.raum); spieleKarte(k.id); }); }
  catch (e) { modus = null; zeige('start'); melde(e.satz || 'Die Kamera lässt sich nicht öffnen. Versuch es noch mal.'); }
}
function spieleKarte(id) { modus = 'karte'; verdecke(); zeige('spiel'); player.lade(id); }
function verdecke() { $('loesung').replaceChildren(); $('spiel').classList.remove('offen'); }
// Die Auflösung ist eine frische Songkarte von Spotify. Der verdeckte Player läuft weiter.
function deckeAuf() {
  const f = h('iframe', { src: 'https://open.spotify.com/embed/track/' + player.id, width: 300, height: 80, title: 'Titel und Band', tabIndex: -1 });
  $('loesung').replaceChildren(f, h('a', { href: 'https://open.spotify.com/track/' + player.id, target: '_blank', rel: 'noopener', 'aria-label': 'Song auf Spotify öffnen' }));
  $('spiel').classList.add('offen');
}
let sicher = 0;
function knopfZeigen() {
  const b = h('button.neben', { onclick() {
    if ($('spiel').classList.contains('offen')) { verdecke(); b.textContent = 'Auflösen'; return; }
    if (!b.classList.contains('sicher')) { b.classList.add('sicher'); b.textContent = 'Wirklich auflösen?'; clearTimeout(sicher); sicher = setTimeout(() => { b.classList.remove('sicher'); b.textContent = 'Auflösen'; }, 4000); return; }
    clearTimeout(sicher); b.classList.remove('sicher'); deckeAuf(); b.textContent = 'Verdecken';
  } }, 'Auflösen');
  b.id = 'zeigen';
  return b;
}

/* ---------- Runde: Host ---------- */
let leise = 0;
async function werdeHost(alt) {
  await ladeKarten();
  modus = 'host';
  if (alt) { r = alt; r.spieler.forEach((x, i) => { x.da = i === 0; }); }
  else { r = R.neueRunde(neuerCode()); R.beitreten(r, ich.id, ich.name, K); }
  gespielt = 0;
  blick = null; zweifelt = false;
  geaendert();
  band('Dein Spiel wird vorbereitet …');
  try {
    netz = await eroeffne(r.code, {
      nachricht(id, d) {
        if (d.t === 'hallo') {
          const neu = R.beitreten(r, id, d.name, K);
          if (!neu) return netz?.sende(id, { t: 'voll' });
          geaendert(); netz?.sende(id, { t: 'musik', m: musik });
        } else if (d.t === 'tat' && d.a) { if (R.tat(r, id, { ...d.a, gratis: false }, K)) geaendert(); }
        else if (d.t === 'taste' && R.aktiv(r)?.id === id && player.zustand !== 'bereit') player.taste();
        else if (d.t === 'tschuess') weg(id, true);
      },
      weg: id => weg(id, false),
      lage(da) {
        clearTimeout(leise);
        if (da) band(''); else leise = setTimeout(() => { if (modus === 'host' && r?.phase === 'lobby') band('Die Verbindung wird erneuert. Mitspielen geht gleich wieder …'); }, 6000);
      },
    });
    if (modus !== 'host') { netz.schliesse(); netz = null; return; }
    geaendert();
  } catch {
    if (modus !== 'host') return;
    if (r.phase === 'lobby' && r.spieler.length < 2) { verlasse(); melde('Das Spiel lässt sich gerade nicht öffnen. Prüfe deine Internetverbindung und versuch es noch mal.'); }
    else band('Keine Verbindung zu den anderen. Prüfe dein Internet und lade die App neu.');
  }
}
function weg(id, ganz) {
  const x = r?.spieler.find(x => x.id === id);
  if (!x) return;
  if (ganz && r.phase === 'lobby') r.spieler = r.spieler.filter(y => y !== x); else x.da = false;
  geaendert();
}
function geaendert() {
  s = R.sicht(r);
  merke('letzte', { code: r.code, rolle: 'host', um: Date.now(), r });
  netz?.anAlle({ t: 'stand', s });
  if (r.phase === 'lauscht' && r.nr !== gespielt) { gespielt = r.nr; player.lade(K[r.karte][3]); }
  if (r.phase === 'ende' || r.phase === 'lobby') player.stopp();
  neuerStand();
}

/* ---------- Runde: Gast ---------- */
async function werdeGast(code) {
  await ladeKarten();
  modus = 'gast'; s = null; blick = null; zweifelt = false;
  band(`Spiel ${code} wird gesucht …`);
  let gefunden = false;
  netz = await trete(code, () => ({ t: 'hallo', id: ich.id, name: ich.name }), {
    nachricht(d) {
      if (modus !== 'gast') return;
      if (d.t === 'stand') { if (!gefunden) { gefunden = true; merke('letzte', { code, rolle: 'gast', um: Date.now() }); } band(''); s = d.s; neuerStand(); }
      else if (d.t === 'musik') { musik = d.m; malMusik(); }
      else if (d.t === 'voll') { verlasse(); melde('Dieses Spiel ist schon voll.'); }
      else if (d.t === 'schluss') { localStorage.removeItem('letzte'); verlasse(); melde('Das Spiel wurde beendet.'); }
    },
    lage(l) {
      if (l === 'da' || modus !== 'gast') return;
      if (l === 'kein-raum' && !gefunden) { netz?.schliesse(); netz = null; modus = null; band(''); zeige('beitritt'); return melde(`Kein Spiel mit dem Code ${code} gefunden. Prüfe den Code oder frag nach, ob das Spiel noch offen ist.`, 'formmeldung'); }
      band(l === 'sucht' && !gefunden ? `Spiel ${code} wird gesucht …` : 'Verbindung unterbrochen. Gleich bist du wieder drin …');
    },
  });
}
function tue(a) {
  if (modus === 'host') { if (R.tat(r, ich.id, a, K)) geaendert(); }
  else netz?.sende({ t: 'tat', a });
}
function verlasse() {
  if (modus === 'host') netz?.anAlle({ t: 'schluss' }); else if (modus === 'gast') netz?.sende({ t: 'tschuess' });
  const n = netz;
  setTimeout(() => n?.schliesse(), 300);
  netz = r = s = null; modus = null;
  player.stopp(); band('');
  zeige('start');
}

/* ---------- Anzeige der Runde ---------- */
const spieler = id => s.spieler.find(x => x.id === id);
const binDran = () => s.dran === ich.id;
let altNr = 0, altPhase = '', altBild = '';
function neuerStand() {
  if (!s) return;
  if (s.phase === 'lobby') { altNr = 0; altPhase = 'lobby'; zeige('lobby'); return malLobby(); }
  if (s.nr !== altNr || s.phase !== altPhase) {
    if (s.nr !== altNr) blick = null;
    zweifelt = false; zslot = null;
    if (s.phase === 'gesetzt') { gesetztSeit = Date.now(); setTimeout(malRunde, R.BEDENKZEIT + 50); }
    if (s.phase === 'offen') blick = null;
    if (s.phase === 'lauscht' && binDran() && altPhase) navigator.vibrate?.([80, 60, 80]);
    altNr = s.nr; altPhase = s.phase;
    scrollTo(0, 0);
  }
  zeige('spiel');
  malRunde(); malMusik();
}
function malLobby() {
  const host = modus === 'host';
  $('lobbytitel').textContent = host ? 'Dein Spiel' : `Spiel von ${spieler(s.host).name}`;
  $('raumcode').textContent = s.code;
  malQr(adresse() + '#' + s.code);
  $('mitspieler').replaceChildren(...s.spieler.map(x => h('li' + (x.da ? '' : '.fort'), {}, x.name, x.id === s.host && h('small', {}, ' Host'), x.id === ich.id && h('small', {}, ' du'))));
  $('regler').hidden = !host;
  $('lobby').classList.toggle('gast', !host);
  $('los').hidden = !host;
  $('warten').hidden = host;
  if (!host) return void ($('warten').textContent = `Gleich geht’s los. ${spieler(s.host).name} startet das Spiel.`);
  const alle = [...new Set(K.map(k => k[4]))].sort((a, b) => a - b), an = new Set(r.jahre || alle);
  const setze = l => { r.jahre = l.length === alle.length ? null : l; geaendert(); };
  const kurz = (t, von, bis) => { const l = alle.filter(j => j >= von && j <= bis); return h('button', { 'aria-pressed': String(l.length === an.size && l.every(j => an.has(j))), onclick: () => setze(l) }, t); };
  $('epoche').replaceChildren(kurz('Alle', 0, 9999), kurz('1997–2009', 0, 2009), kurz('2010–2019', 2010, 2019), kurz('Ab 2022', 2022, 9999));
  $('jahrwahl').replaceChildren(...alle.map(j => h('button', { 'aria-pressed': String(an.has(j)), onclick() { const n = new Set(an); n.has(j) ? n.delete(j) : n.add(j); if (n.size) setze([...n].sort((a, b) => a - b)); } }, String(j))));
  $('anzahl').textContent = `${R.auswahl(r, K).length.toLocaleString('de')} Songs ausgewählt`;
  $('ziel').replaceChildren(...[5, 10, 15].map(z => h('button', { 'aria-pressed': String(r.ziel === z), onclick() { r.ziel = z; geaendert(); } }, String(z))));
  $('chipsan').checked = r.chipsAn;
  $('lobbyspotify').textContent = angemeldet() ? 'Ihr hört ganze Songs.' : 'Ihr hört Hörproben von 30 Sekunden. Ganze Songs kannst du auf der Startseite einschalten.';
}
let qrText = '';
async function malQr(t) {
  if (qrText === t) return;
  qrText = t;
  await ladeSkript(new URL('fremd/qrcode.js', import.meta.url).href);
  const q = qrcode(0, 'M'); q.addData(t); q.make();
  const n = q.getModuleCount(); let d = '';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += `M${x} ${y}h1v1h-1z`;
  $('raumqr').innerHTML = `<svg viewBox="-2 -2 ${n + 4} ${n + 4}"><path d="${d}"/></svg>`;
}
// Eine Zeile wie auf der Rückseite eines Tourshirts, beim Aufdecken riesengroß
function karte(i, gross) {
  const [b, t, j, , f, st] = K[i];
  if (gross) return h('div.riesig', {}, h('b', {}, String(j)), h('strong', {}, b), h('em', {}, t), h('small', {}, `Festival ${f}, ${st === 'Stage tbd' ? 'Bühne noch offen' : st}`));
  return h('div.karte', {}, h('b', {}, String(j)), h('span', {}, h('strong', {}, b), h('em', {}, t)));
}
function malRunde() {
  if (!s || s.phase === 'lobby' || modus === 'karte') return;
  // Nur neu aufbauen, wenn sich wirklich etwas geändert hat. Sonst verschwindet ein Knopf unter dem Finger.
  const bild = JSON.stringify([s, blick, zweifelt, zslot, s.phase === 'gesetzt' && Date.now() - gesetztSeit >= R.BEDENKZEIT]);
  if (bild === altBild) return;
  altBild = bild;
  const a = spieler(s.dran), ichS = spieler(ich.id), dran = binDran(), host = modus === 'host';
  // Spieler oben
  $('leiste').replaceChildren(...s.spieler.map(x => h('button' + (x.id === s.dran && s.phase !== 'ende' ? '.dran' : '') + (x.da ? '' : '.fort'), {
    'aria-pressed': String(x.id === (blick || s.dran)), onclick() { blick = x.id; malRunde(); },
    'aria-label': `${x.name}, ${x.karten.length} von ${s.ziel} Karten${s.chipsAn ? `, ${x.chips} Chips` : ''}`,
  }, h('span', {}, x.id === ich.id ? 'Du' : x.name), h('b', {}, String(x.karten.length)), s.chipsAn && h('i', {}, ...Array.from({ length: x.chips }, () => h('u'))))));
  const los = [], tisch = [];
  // Überschrift
  let lage = '';
  const sieger = () => [...s.spieler].sort((x, y) => y.karten.length - x.karten.length);
  if (s.phase === 'lauscht') lage = dran ? 'Du bist dran' : `${a.name} ist dran`;
  if (s.phase === 'gesetzt') lage = dran || !s.offen.includes(ich.id) ? 'Einspruch?' : zweifelt ? 'Wo gehört der Song hin?' : 'Einverstanden?';
  if (s.phase === 'offen') { const e = s.ergebnis; lage = e.richtig ? (dran ? 'Richtig!' : `${a.name} liegt richtig`) : e.an ? (e.an === ich.id ? 'Geschnappt!' : `${spieler(e.an).name} schnappt sich die Karte`) : 'Leider daneben'; }
  if (s.phase === 'ende') { const w = sieger(); lage = w.length > 1 || w[0].karten.length >= s.ziel ? (w[0].id === ich.id ? 'Gewonnen!' : `${w[0].name} gewinnt!`) : 'Alle Songs gespielt'; }
  if ($('lage').textContent !== lage) $('lage').textContent = lage;
  $('lage').classList.toggle('lang', lage.length > 13);
  stimmung(s.phase !== 'offen' ? '' : s.ergebnis.richtig || s.ergebnis.an === ich.id ? 'gut' : 'schlecht');
  $('spiel').classList.toggle('ausgang', s.phase === 'ende');

  if (s.phase === 'ende') {
    tisch.push(h('ol.rangliste', {}, ...sieger().map(x => h('li', {}, h('span', {}, x.name), h('b', {}, `${x.karten.length} Karten`)))));
    if (s.karte != null) tisch.push(h('p.klein', {}, 'Der letzte Song'), karte(s.karte));
    if (host) los.push(h('button.haupt', { onclick: () => tue({ a: 'lobby' }) }, 'Noch mal spielen'));
    los.push(h('button.neben', { onclick: frageVerlassen }, 'Spiel verlassen'));
  } else {
    if (s.phase === 'offen') tisch.push(karte(s.karte, true));
    // Zeitreihe
    const wer = spieler(blick || s.dran), eigen = wer.id === ich.id, J = wer.karten, amZug = wer.id === s.dran;
    tisch.push(h('h2', {}, eigen ? 'Dein Zeitstrahl' : `Zeitstrahl von ${wer.name}`));
    const kannZweifeln = s.phase === 'gesetzt' && s.offen.includes(ich.id);
    const reihe = h('div.zeitstrahl');
    for (let i = 0; i <= J.length; i++) {
      const v = i ? K[J[i - 1]][2] : null, n = i < J.length ? K[J[i]][2] : null;
      const text = v == null ? `${n} oder früher` : n == null ? `${v} oder später` : v === n ? `${v}` : `${v} bis ${n}`;
      const z = amZug && s.phase === 'gesetzt' && s.zweifel.find(z => z.slot === i);
      if (amZug && ['lauscht', 'gesetzt'].includes(s.phase) && s.slot === i) reihe.append(h('div.luecke.hier', {}, h('b', {}, '?'), h('span', {}, text)));
      else if (z) reihe.append(h('div.luecke.zweifel', {}, h('b', {}, '?'), h('span', {}, `${spieler(z.id).name}: ${text}`)));
      else if (amZug && s.phase === 'lauscht' && dran) reihe.append(h('button.luecke', { onclick: () => tue({ a: 'slot', slot: i }) }, text));
      else if (amZug && zweifelt && kannZweifeln) reihe.append(h('button.luecke' + (zslot === i ? '.zweifel' : ''), { onclick() { zslot = i; malRunde(); } }, text));
      if (i < J.length) { const k = karte(J[i]); if (s.phase === 'offen' && J[i] === s.karte) k.classList.add('neu'); reihe.append(k); }
    }
    tisch.push(reihe);
    // Knöpfe
    if (s.phase === 'lauscht') {
      if (dran) {
        los.push(h('button.haupt', { disabled: s.slot == null, onclick: () => tue({ a: 'setzen' }) }, s.slot == null ? 'Wähle eine Stelle' : 'Hier einordnen'));
        if (s.chipsAn && ichS.chips > 0) los.push(h('button.neben', { onclick: () => tue({ a: 'tauschen' }) }, 'Song überspringen (1 Chip)'));
      }
    } else if (s.phase === 'gesetzt') {
      const wer = s.offen.map(i => spieler(i).name), fehlt = wer.length && `${new Intl.ListFormat('de').format(wer)} ${wer.length > 1 ? 'überlegen' : 'überlegt'} noch …`;
      if (kannZweifeln && !zweifelt) los.push(h('button.haupt', { onclick: () => tue({ a: 'passt' }) }, 'Passt'), h('button.neben', { onclick() { zweifelt = true; zslot = null; blick = null; malRunde(); } }, 'Einspruch (1 Chip)'));
      else if (kannZweifeln) los.push(h('button.haupt', { disabled: zslot == null, onclick: () => tue({ a: 'zweifel', slot: zslot }) }, zslot == null ? 'Wähle eine Stelle' : 'Einspruch einlegen'), h('button.neben', { onclick() { zweifelt = false; malRunde(); } }, 'Zurück'));
      if (dran || (host && !kannZweifeln)) { const frei = Date.now() - gesetztSeit >= R.BEDENKZEIT; los.push(h('button' + (dran ? '.haupt' : '.neben'), { disabled: !frei, onclick: () => tue({ a: 'aufdecken' }) }, frei ? 'Aufdecken' : 'Kurz warten …')); }
      if (!kannZweifeln && fehlt) los.unshift(h('p.klein', {}, fehlt));
    } else {
      if (dran || host) los.push(h('button.haupt', { onclick() { if (host) player.wecke(); tue({ a: 'weiter' }); } }, 'Nächster Song'));
      if (dran && s.chipsAn && !s.wusste && ichS.chips < R.MAX_CHIPS) los.push(h('button.neben', { onclick: () => tue({ a: 'wusste' }) }, 'Titel und Band gewusst (+1 Chip)'));
      if (!dran && !host) los.push(h('p.klein', {}, `${a.name} startet den nächsten Song.`));
    }
  }
  $('tisch').replaceChildren(...tisch);
  $('aktionen').replaceChildren(...los);
}
function oeffne(d) { $(d).showModal(); $(d).querySelector('[tabindex="-1"]')?.focus(); $(d).scrollTop = 0; }
$('menueknopf').onclick = () => {
  const zu = () => $('menue').close(), punkt = (text, f) => h('button.neben', { onclick() { zu(); f(); } }, text), host = modus === 'host';
  $('menueliste').replaceChildren(...[
    host && s.phase === 'lauscht' && punkt('Song tauschen', () => tue({ a: 'tauschen', gratis: true })),
    host && ['lauscht', 'gesetzt'].includes(s.phase) && punkt('Zug überspringen', () => tue({ a: 'ueberspringen' })),
    punkt('So geht’s', () => oeffne('hilfe')), punkt('Spiel verlassen', frageVerlassen), h('button.haupt', { onclick: zu }, 'Weiterspielen'),
  ].filter(Boolean));
  $('menue').showModal();
};
$('heim').onclick = () => { player.stopp(); modus = null; zeige('start'); };
function frageVerlassen() {
  if (s && s.phase !== 'ende' && !confirm(modus === 'host' ? 'Spiel für alle beenden?' : 'Spiel verlassen? Mit dem Code kommst du wieder rein.')) return;
  if (modus === 'host') localStorage.removeItem('letzte');
  verlasse();
}

/* ---------- Musik ---------- */
// Der Dornenkranz um die Taste: 60 unregelmäßige Dornen, die wie eine Uhr erlöschen.
const dornen = Array.from({ length: 60 }, (_, i) => {
  const z = n => { const x = Math.sin(i * 127.1 + n * 311.7) * 43758.5453; return x - Math.floor(x); };
  const w = (i + .5 + (z(1) - .5) * .5) / 60 * Math.PI * 2 - Math.PI / 2, l = 68 + 30 * z(2) ** 1.8 + (i % 5 ? 0 : 4), b = .036 + .022 * z(3), k = (z(4) - .5) * .09;
  const p = (r, a) => `${(100 + Math.cos(a) * r).toFixed(1)} ${(100 + Math.sin(a) * r).toFixed(1)}`;
  const e = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  e.setAttribute('d', `M${p(61, w - b)}L${p(l, w + k)}L${p(61, w + b)}Z`);
  e.style.setProperty('--t', `${(.16 + z(5) * .3).toFixed(2)}s`);
  return e;
});
$('kranz').append(...dornen);
let zuletztGesendet = '', tausch = 0;
player.hoere(p => {
  musik = { zustand: p.zustand, pos: p.pos, dauer: p.dauer, text: p.text };
  if (p.zustand === 'spielt') tausch = 0;
  // Manche Songs sind in einem Land gesperrt. Dann kommt von selbst ein anderer, höchstens fünfmal nacheinander.
  if (modus === 'host' && p.gesperrt && r?.phase === 'lauscht' && tausch < 5) {
    tausch++;
    const nr = r.nr;
    musik.text = 'Dieser Song ist hier nicht verfügbar. Gleich kommt ein neuer.';
    setTimeout(() => { if (modus === 'host' && r?.nr === nr) tue({ a: 'tauschen', gratis: true }); }, 1500);
  }
  if (modus === 'host') { const t = p.zustand + Math.round(p.pos / 1000); if (t !== zuletztGesendet) { zuletztGesendet = t; netz?.anAlle({ t: 'musik', m: musik }); } }
  malMusik();
});
function malMusik() {
  if (document.body.dataset.seite !== 'spiel') return;
  const m = musik, z = m.zustand, sp = $('spiel'), rund = modus !== 'karte', hier = modus !== 'gast';
  sp.classList.toggle('runde', rund); sp.classList.toggle('karte-einzeln', !rund);
  for (const x of ['laedt', 'bereit', 'pause', 'spielt', 'ende', 'fehler']) sp.classList.toggle(x, z === x);
  // Vor dem ersten Ton muss der Tipp durch unsere Taste hindurch auf die von Spotify.
  sp.classList.toggle('durch', hier && z === 'bereit' && player.art === 'probe');
  $('taste').setAttribute('aria-label', z === 'spielt' ? 'Pause' : 'Abspielen');
  $('taste').disabled = modus === 'gast' && (!s || !binDran() || z === 'bereit');
  const weg = m.dauer ? m.pos / m.dauer * 60 : 0;
  dornen.forEach((e, i) => e.classList.toggle('aus', i < weg - .5));
  const sek = Math.max(0, Math.ceil((m.dauer - m.pos) / 1000)), hostName = s && spieler(s.host)?.name;
  const rest = `Noch ${Math.floor(sek / 60)}:${String(sek % 60).padStart(2, '0')}`;
  const texte = { laedt: 'Song lädt …', bereit: hier ? 'Tippe auf Play' : `${hostName} startet gleich den Song`, spielt: rest, pause: rund ? `Pausiert. ${rest}` : rest, ende: 'Noch mal hören?', fehler: hier ? m.text : 'Dieser Song ist nicht verfügbar. Gleich kommt ein neuer.', leer: '' };
  $('rest').textContent = texte[z] ?? '';
  if (!rund) { $('lage').textContent = { laedt: 'Song lädt …', bereit: 'Tippe auf Play', fehler: 'Kein Ton', ende: 'Noch mal hören?', pause: 'Pausiert' }[z] || 'Welches Jahr?'; if (["laedt", "bereit", "ende"].includes(z)) $('rest').textContent = ''; }
}
$('taste').onclick = () => modus === 'gast' ? netz?.sende({ t: 'taste' }) : player.taste();

/* ---------- Bedienung ---------- */
let ziel = 'gast';
function oeffneBeitritt(rolle, code = '') {
  ziel = rolle; modus = null;
  $('beitritttitel').textContent = rolle === 'host' ? 'Neues Spiel' : 'Mitspielen';
  $('codefeld').hidden = $('codescan').hidden = rolle === 'host';
  $('code').required = rolle !== 'host';
  $('formlos').textContent = rolle === 'host' ? 'Weiter' : 'Mitspielen';
  $('name').value = ich.name; $('code').value = code;
  melde('', 'formmeldung'); zeige('beitritt');
  (ich.name && !code && rolle !== 'host' ? $('code') : $('name')).focus();
}
$('formular').onsubmit = e => {
  e.preventDefault();
  ich.name = $('name').value.trim();
  if (!ich.name) return melde('Wie heißt du? Gib deinen Namen ein.', 'formmeldung');
  merke('ich', ich);
  melde('', 'formmeldung');
  if (ziel === 'host') { player.wecke(); return werdeHost(); }
  const c = $('code').value.trim().toUpperCase();
  if (!/^[A-Z]{4}$/.test(c)) return melde('Der Spielcode besteht aus vier Buchstaben.', 'formmeldung');
  netz?.schliesse(); werdeGast(c);
};
$('code').oninput = e => { e.target.value = e.target.value.toUpperCase().replace(/[^A-Z]/g, ''); };
$('eroeffnen').onclick = () => { melde(''); oeffneBeitritt('host'); };
$('beitreten').onclick = () => { melde(''); oeffneBeitritt('gast'); };
$('scannen').onclick = $('codescan').onclick = kameraKarte;
$('abbrechen').onclick = () => { stoppeKamera(); modus = null; zeige('start'); };
$('lampe').onclick = lampe;
document.querySelectorAll('[data-start]').forEach(b => { b.onclick = () => { netz?.schliesse(); netz = null; modus = null; band(''); zeige('start'); }; });
$('weiterspielen').onclick = () => { const a = lies('letzte'); melde(''); if (a.rolle === 'host') { player.wecke(); werdeHost(a.r); } else werdeGast(a.code); };
$('verlassen').onclick = frageVerlassen;
$('chipsan').onchange = e => { r.chipsAn = e.target.checked; geaendert(); };
$('los').onclick = () => { player.wecke(); if (R.starte(r, K)) geaendert(); else $('anzahl').textContent = 'Das sind zu wenige Songs. Wähle noch ein paar Festivaljahre dazu.'; };
$('teilen').onclick = async () => {
  const url = adresse() + '#' + s.code;
  try { if (navigator.share) await navigator.share({ title: 'Songkarten', text: `Rate mit! Dein Spielcode: ${s.code}`, url }); else { await navigator.clipboard.writeText(url); $('teilen').textContent = 'Link kopiert'; setTimeout(() => { $('teilen').textContent = 'Link teilen'; }, 2000); } } catch {}
};
$('spotifyknopf').onclick = () => {
  if (angemeldet()) { if (confirm('Spotify trennen? Dann laufen nur noch Hörproben.')) { abmelden(); location.reload(); } return; }
  $('redirect').textContent = adresse(); $('clientid').value = clientId(); zeigeEinrichten(!clientId());
  melde('', 'spotifymeldung'); oeffne('spotify');
};
// Mit fest eingebauter Client-ID reicht ein Tipp auf „Verbinden“. Die Einrichtung bleibt für alle erreichbar, die eine eigene nutzen.
function zeigeEinrichten(ja) { $('einrichten').hidden = $('clientfeld').hidden = !ja; $('freigabe').hidden = ja; }
$('eigene').onclick = () => { zeigeEinrichten(true); $('clientid').value = ''; };
$('kopieren').onclick = () => navigator.clipboard.writeText(adresse()).then(() => { $('kopieren').textContent = 'Adresse kopiert'; });
$('hilfeknopf').onclick = () => oeffne('hilfe');
$('hilfezu').onclick = () => $('hilfe').close();
$('schliessen').onclick = () => $('spotify').close();
$('verbinden').onclick = () => {
  const c = $('clientid').value.trim();
  if (!/^[0-9a-f]{32}$/i.test(c)) return melde('Das ist keine gültige Client-ID. Sie besteht aus 32 Buchstaben und Ziffern.', 'spotifymeldung');
  setzeClientId(c); anmelden();
};

/* Karte fertig gespielt: Knöpfe für den Scan-Modus */
new MutationObserver(() => {
  if (document.body.dataset.seite !== 'spiel' || modus !== 'karte') return;
  altBild = ''; $('leiste').replaceChildren(); $('tisch').replaceChildren(); $('spiel').classList.remove('ausgang');
  $('aktionen').replaceChildren(h('button.haupt', { id: 'naechste', onclick: kameraKarte }, 'Nächste Karte'), knopfZeigen());
}).observe(document.body, { attributeFilter: ['data-seite'] });

/* ---------- Installieren und Start ---------- */
let einladung = null;
const alsApp = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); einladung = e; $('installieren').hidden = false; });
addEventListener('appinstalled', () => { $('installieren').hidden = true; });
$('installieren').onclick = async () => { einladung?.prompt(); await einladung?.userChoice; einladung = null; $('installieren').hidden = true; };
$('ios').hidden = !!alsApp || !(/iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});

const raum = /^#([A-Za-z]{4})$/.exec(location.hash)?.[1]?.toUpperCase();
if (raum) { history.replaceState(null, '', adresse()); oeffneBeitritt('gast', raum); } else zeige('start');
rueckkehr().then(a => { if (a) { malStart(); if (a.fehler) melde(a.fehler); } });
