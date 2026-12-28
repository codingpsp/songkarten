// Verbindet die Handys direkt miteinander (WebRTC über PeerJS). Der Host ist der Mittelpunkt.
import { PEER } from './config.js';
import { ladeSkript } from './player.js';
const ID = c => 'songkarten-' + c.toLowerCase();
const PULS = 4000, STILL = 13000;
export const neuerCode = () => Array.from(crypto.getRandomValues(new Uint8Array(4)), z => 'ABCDEFGHJKLMNPRSTUVWXYZ'[z % 23]).join('');
const holePeer = () => ladeSkript(new URL('fremd/peerjs.min.js', import.meta.url).href);

export async function eroeffne(code, { nachricht, weg, lage }) {
  await holePeer();
  const leitungen = new Map(); // Spieler-ID → Verbindung
  let peer, zu = false, warte = 1000, puls;
  const los = () => new Promise((ok, nein) => {
    peer = new Peer(ID(code), { debug: 0, ...PEER });
    peer.on('open', () => { warte = 1000; lage(true); ok(); });
    peer.on('connection', c => {
      let wer = null;
      c.on('data', d => {
        if (!d || typeof d !== 'object') return;
        c.zuletzt = Date.now();
        if (d.t === 'hallo' && typeof d.id === 'string' && !wer) { wer = d.id.slice(0, 40); const alt = leitungen.get(wer); leitungen.set(wer, c); if (alt && alt !== c) alt.close(); }
        if (wer && d.t !== 'puls') nachricht(wer, d, c);
      });
      const ende = () => { if (wer && leitungen.get(wer) === c) { leitungen.delete(wer); weg(wer); } };
      c.on('close', ende); c.on('error', ende);
    });
    peer.on('disconnected', () => { if (!zu) { lage(false); setTimeout(() => { if (!zu && !peer.destroyed) try { peer.reconnect(); } catch {} }, warte); warte = Math.min(warte * 2, 15000); } });
    peer.on('error', e => { if (e.type === 'unavailable-id' || !peer.open) nein(e); });
  });
  // Nach einem Neuladen gibt der Vermittler den alten Raum erst nach einer Weile frei.
  for (let i = 0; ; i++) { try { await los(); break; } catch (e) { peer?.destroy(); if (zu || i >= (e.type === 'unavailable-id' ? 20 : 3)) throw e; await new Promise(f => setTimeout(f, 3000)); } }
  puls = setInterval(() => { for (const [, c] of leitungen) { if (Date.now() - (c.zuletzt || Date.now()) > STILL) c.close(); else if (c.open) c.send({ t: 'puls' }); } }, PULS);
  return {
    sende(id, d) { const c = leitungen.get(id); if (c?.open) c.send(d); },
    anAlle(d) { for (const c of leitungen.values()) if (c.open) c.send(d); },
    schliesse() { zu = true; clearInterval(puls); peer.destroy(); },
  };
}

export async function trete(code, hallo, { nachricht, lage }) {
  await holePeer();
  let peer, c, zu = false, zuletzt = 0, timer, neu = 0;
  const wieder = ms => { clearTimeout(neu); if (!zu) neu = setTimeout(verbinde, ms); };
  function verbinde() {
    if (zu) return;
    lage('sucht');
    peer?.destroy();
    peer = new Peer({ debug: 0, ...PEER });
    const p = peer;
    p.on('open', () => {
      if (p !== peer) return;
      c = p.connect(ID(code), { reliable: true });
      zuletzt = Date.now();
      c.on('open', () => { zuletzt = Date.now(); c.send(hallo()); lage('da'); });
      c.on('data', d => { zuletzt = Date.now(); if (d?.t === 'puls') c.send({ t: 'puls' }); else if (d) nachricht(d); });
      c.on('close', () => { if (p === peer) { lage('weg'); wieder(1500); } });
    });
    p.on('error', e => { if (p !== peer || c?.open) return; // Der Vermittler ist egal, solange die direkte Leitung steht.
      lage(e.type === 'peer-unavailable' ? 'kein-raum' : 'weg'); wieder(4000); });
  }
  verbinde();
  timer = setInterval(() => { if (zuletzt && Date.now() - zuletzt > STILL) { zuletzt = 0; lage('weg'); wieder(200); } }, 2000);
  const wach = () => { if (!document.hidden && Date.now() - zuletzt > PULS * 1.5) wieder(100); };
  document.addEventListener('visibilitychange', wach);
  return {
    sende(d) { if (c?.open) { c.send(d); return true; } return false; },
    schliesse() { zu = true; clearInterval(timer); clearTimeout(neu); document.removeEventListener('visibilitychange', wach); peer?.destroy(); },
  };
}
