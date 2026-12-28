// Die Spielregeln. Nur das Handy des Hosts rechnet damit, alle anderen bekommen von sicht() ihre Ansicht.
export const MAX_SPIELER = 10, MAX_CHIPS = 5, START_CHIPS = 2, BEDENKZEIT = 6000;
// Eine Karte ist [Band, Titel, Jahr, Spotify-ID, Festivaljahr, Bühne].
const jahr = (karten, i) => karten[i][2];

export function neueRunde(code) {
  return { v: 2, code, phase: 'lobby', ziel: 10, chipsAn: true, jahre: null, spieler: [], dran: 0, nr: 0, karte: null, slot: null, zweifel: [], passt: [], benutzt: [], ergebnis: null, wusste: false, gesetztUm: 0 };
}
const finde = (r, id) => r.spieler.find(s => s.id === id);
export const aktiv = r => r.spieler[r.dran];

export function beitreten(r, id, name, karten, zufall = Math.random) {
  let s = finde(r, id);
  name = String(name || '').trim().slice(0, 16) || 'Spieler';
  if (s) { s.da = true; if (r.phase === 'lobby') s.name = einmalig(r, name, id); return s; }
  if (r.spieler.length >= MAX_SPIELER) return null;
  s = { id, name: einmalig(r, name, id), karten: [], chips: START_CHIPS, da: true };
  r.spieler.push(s);
  if (r.phase !== 'lobby') { const k = ziehe(r, karten, zufall); if (k != null) s.karten.push(k); }
  return s;
}
function einmalig(r, name, id) {
  let n = name, i = 2;
  while (r.spieler.some(s => s.id !== id && s.name.toLowerCase() === n.toLowerCase())) n = `${name} ${i++}`;
  return n;
}
export function auswahl(r, karten) { return karten.map((_, i) => i).filter(i => !r.jahre || r.jahre.includes(karten[i][4])); }
function ziehe(r, karten, zufall) {
  const weg = new Set(r.benutzt), frei = auswahl(r, karten).filter(i => !weg.has(i));
  if (!frei.length) return null;
  const i = frei[Math.floor(zufall() * frei.length)];
  r.benutzt.push(i);
  return i;
}
export function starte(r, karten, zufall = Math.random) {
  if (r.spieler.length < 1 || auswahl(r, karten).length < r.spieler.length + 1) return false;
  r.benutzt = []; r.nr = 0; r.ergebnis = null;
  for (const s of r.spieler) { s.karten = [ziehe(r, karten, zufall)]; s.chips = START_CHIPS; }
  r.dran = -1;
  naechster(r, karten, zufall);
  return true;
}
function neuerSong(r, karten, zufall) {
  r.karte = ziehe(r, karten, zufall);
  Object.assign(r, { slot: null, zweifel: [], passt: [], ergebnis: null, wusste: false, gesetztUm: 0, nr: r.nr + 1, phase: r.karte == null ? 'ende' : 'lauscht' });
}
function naechster(r, karten, zufall) {
  const n = r.spieler.length;
  for (let i = 1; i <= n; i++) { const j = (((r.dran + i) % n) + n) % n; if (r.spieler[j].da || i === n) { r.dran = j; break; } }
  neuerSong(r, karten, zufall);
}
export function stimmt(jahre, slot, j) { return (slot === 0 || jahre[slot - 1] <= j) && (slot === jahre.length || j <= jahre[slot]); }

// Wer darf noch zweifeln? Alle mit Chip, die da sind und sich noch nicht gemeldet haben.
export function offeneStimmen(r) {
  const a = aktiv(r);
  return r.spieler.filter(s => s !== a && s.da && s.chips > 0 && !r.passt.includes(s.id) && !r.zweifel.some(z => z.id === s.id));
}
function deckeAuf(r, karten) {
  const a = aktiv(r), j = jahr(karten, r.karte), J = a.karten.map(i => jahr(karten, i));
  const richtig = stimmt(J, r.slot, j);
  let an = null;
  if (richtig) { a.karten.splice(r.slot, 0, r.karte); an = a.id; }
  for (const z of r.zweifel) finde(r, z.id).chips--;
  if (!richtig) {
    const z = r.zweifel.find(z => stimmt(J, z.slot, j));
    if (z) { const s = finde(r, z.id); let p = s.karten.findIndex(i => jahr(karten, i) > j); if (p < 0) p = s.karten.length; s.karten.splice(p, 0, r.karte); an = z.id; }
  }
  r.ergebnis = { richtig, an };
  r.phase = 'offen';
}

// Führt eine Aktion aus und sagt, ob sich etwas geändert hat. Ungültiges wird einfach ignoriert.
export function tat(r, id, t, karten, { zufall = Math.random, jetzt = Date.now() } = {}) {
  const s = finde(r, id), a = aktiv(r), host = r.spieler[0]?.id === id;
  if (!s) return false;
  const dran = s === a, slotOk = Number.isInteger(t.slot) && t.slot >= 0 && a && t.slot <= a.karten.length;
  switch (t.a) {
    case 'slot':
      if (!dran || r.phase !== 'lauscht' || !slotOk) return false;
      r.slot = t.slot; return true;
    case 'setzen':
      if (!dran || r.phase !== 'lauscht' || r.slot == null) return false;
      r.phase = 'gesetzt'; r.gesetztUm = jetzt;
      if (!r.chipsAn || !offeneStimmen(r).length) deckeAuf(r, karten);
      return true;
    case 'zweifel':
      if (dran || r.phase !== 'gesetzt' || !slotOk || t.slot === r.slot || r.zweifel.some(z => z.slot === t.slot) || !offeneStimmen(r).includes(s)) return false;
      r.zweifel.push({ id, slot: t.slot });
      if (!offeneStimmen(r).length) deckeAuf(r, karten);
      return true;
    case 'passt':
      if (r.phase !== 'gesetzt' || !offeneStimmen(r).includes(s)) return false;
      r.passt.push(id);
      if (!offeneStimmen(r).length) deckeAuf(r, karten);
      return true;
    case 'aufdecken':
      if (r.phase !== 'gesetzt' || !(dran || host) || jetzt - r.gesetztUm < BEDENKZEIT) return false;
      deckeAuf(r, karten); return true;
    case 'wusste':
      if (!dran || r.phase !== 'offen' || !r.chipsAn || r.wusste || s.chips >= MAX_CHIPS) return false;
      r.wusste = true; s.chips++; return true;
    case 'weiter':
      if (r.phase !== 'offen' || !(dran || host)) return false;
      if (r.spieler.some(x => x.karten.length >= r.ziel)) r.phase = 'ende'; else naechster(r, karten, zufall);
      return true;
    case 'tauschen': // Host immer (falls ein Song nicht läuft), sonst für einen Chip
      if (r.phase !== 'lauscht' || !(host && t.gratis || dran && r.chipsAn && s.chips > 0)) return false;
      if (!(host && t.gratis)) s.chips--;
      neuerSong(r, karten, zufall); return true;
    case 'ueberspringen':
      if (!host || !['lauscht', 'gesetzt'].includes(r.phase)) return false;
      naechster(r, karten, zufall); return true;
    case 'lobby':
      if (!host || r.phase !== 'ende') return false;
      r.phase = 'lobby'; r.karte = null; return true;
    default: return false;
  }
}

// Was ein Mitspieler sehen darf. Das geheime Lied ist erst nach dem Aufdecken dabei.
export function sicht(r) {
  const auf = r.phase === 'offen' || r.phase === 'ende';
  return {
    code: r.code, phase: r.phase, ziel: r.ziel, chipsAn: r.chipsAn, jahre: r.jahre, nr: r.nr, host: r.spieler[0]?.id, dran: aktiv(r)?.id ?? null,
    slot: r.slot, zweifel: r.zweifel, passt: r.passt, ergebnis: auf ? r.ergebnis : null, wusste: r.wusste, karte: auf ? r.karte : null,
    offen: r.phase === 'gesetzt' ? offeneStimmen(r).map(s => s.id) : [],
    spieler: r.spieler.map(({ id, name, karten, chips, da }) => ({ id, name, karten, chips, da })),
  };
}
