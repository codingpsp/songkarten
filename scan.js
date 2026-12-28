// Kamera und QR-Codes
import { ladeSkript } from './player.js';
const $ = id => document.getElementById(id);

// Gibt {id} für einen Spotify-Song zurück, {raum} für eine Einladung, sonst {fehler} mit einem Satz für den Bildschirm.
export function leseKarte(text) {
  const t = String(text).trim();
  const m = /^spotify:track:([A-Za-z0-9]{22})$/.exec(t) || /^(?:https?:\/\/)?open\.spotify\.com\/(?:intl-[a-z-]+\/)?(?:embed\/)?track\/([A-Za-z0-9]{22})(?:[/?#]|$)/i.exec(t);
  if (m) return { id: m[1] };
  const r = /#([A-Z]{4})$/.exec(t);
  if (r && t.startsWith(location.origin)) return { raum: r[1] };
  if (/hitstergame\.com/i.test(t)) return { fehler: 'Das ist eine Karte aus dem Originalspiel. Sie läuft nur in der App dazu.' };
  if (/spotify\.(link|com)|^spotify:/i.test(t)) return { fehler: 'Dieser Code führt zu Spotify, aber nicht zu einem einzelnen Song.' };
  return { fehler: 'Zu diesem Code gibt es keinen Song auf Spotify.' };
}
let strom = null, laufnr = 0, detektor;
export const kameraAn = () => !!strom;
// Öffnet die Kamera und ruft fund({id}|{raum}) auf. Wirft einen Fehler mit .satz, wenn das nicht geht.
export async function scanne(fund) {
  const nr = ++laufnr, satz = s => Object.assign(new Error(s), { satz: s });
  if (!navigator.mediaDevices?.getUserMedia) throw satz('Dieser Browser unterstützt die Kamera nicht. Öffne die Seite in Chrome oder Safari.');
  hinweis('Kamera startet …');
  let s;
  try { [s] = await Promise.all([navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 1280 } } }), ladeSkript(new URL('fremd/jsQR.js', import.meta.url).href)]); }
  catch (e) {
    if (nr !== laufnr) return;
    throw satz(e.name === 'NotAllowedError' ? 'Die App darf deine Kamera nicht nutzen. Erlaube den Zugriff in den Browser-Einstellungen und versuch es noch mal.' : e.name === 'NotFoundError' ? 'Dieses Gerät hat keine Kamera.' : 'Die Kamera lässt sich nicht öffnen. Vielleicht nutzt sie gerade eine andere App.');
  }
  if (nr !== laufnr) return s.getTracks().forEach(t => t.stop());
  strom = s;
  const v = $('bild');
  v.srcObject = strom;
  await v.play().catch(() => {});
  hinweis('Halte den QR-Code in den Rahmen');
  $('lampe').hidden = !strom?.getVideoTracks()[0]?.getCapabilities?.().torch;
  $('lampe').setAttribute('aria-pressed', 'false');
  if (detektor === undefined) detektor = await baueDetektor();
  suche(nr, fund);
}
async function baueDetektor() {
  try { if ('BarcodeDetector' in window && (await BarcodeDetector.getSupportedFormats()).includes('qr_code')) return new BarcodeDetector({ formats: ['qr_code'] }); } catch {}
  return null;
}
const leinwand = document.createElement('canvas'), stift = leinwand.getContext('2d', { willReadFrequently: true });
let runde = 0;
async function suche(nr, fund) {
  if (nr !== laufnr || !strom) return;
  const v = $('bild');
  let text = '';
  if (v.videoWidth) {
    // Nur die Mitte untersuchen: Dort sitzt der Rahmen, und es spart Rechenzeit.
    const kante = Math.min(v.videoWidth, v.videoHeight), ziel = Math.min(kante, 560);
    leinwand.width = leinwand.height = ziel;
    stift.drawImage(v, (v.videoWidth - kante) / 2, (v.videoHeight - kante) / 2, kante, kante, 0, 0, ziel, ziel);
    try {
      if (detektor) text = (await detektor.detect(leinwand))[0]?.rawValue || '';
      if (!text && (!detektor || runde % 5 === 0)) text = jsQR(stift.getImageData(0, 0, ziel, ziel).data, ziel, ziel, { inversionAttempts: runde % 4 === 3 ? 'onlyInvert' : 'dontInvert' })?.data || '';
    } catch { detektor = null; }
    runde++;
  }
  if (nr !== laufnr) return;
  if (text) {
    const k = leseKarte(text);
    if (!k.fehler) { navigator.vibrate?.(60); stoppeKamera(); return fund(k); }
    hinweis(k.fehler);
  }
  setTimeout(() => suche(nr, fund), 110);
}
function hinweis(t) { if ($('scanhinweis').textContent !== t) $('scanhinweis').textContent = t; }
export function stoppeKamera() { laufnr++; strom?.getTracks().forEach(t => t.stop()); strom = null; $('bild').srcObject = null; }
export async function lampe() {
  const an = $('lampe').getAttribute('aria-pressed') !== 'true';
  try { await strom.getVideoTracks()[0].applyConstraints({ advanced: [{ torch: an }] }); $('lampe').setAttribute('aria-pressed', an); } catch { $('lampe').hidden = true; }
}
