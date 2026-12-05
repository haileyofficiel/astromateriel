// Export du cadrage vers les logiciels d'acquisition et de planétarium : CSV de mosaïque (colonnes au format
// Telescopius, importable dans N.I.N.A.), script Stellarium (.ssc) et récapitulatif texte. Coordonnées J2000.

/** Ascension droite (h) en « 05h 35m 17.30s ». */
export function formatRA(raH, dec = 2) {
  let x = ((raH % 24) + 24) % 24;
  let hh = Math.floor(x); x = (x - hh) * 60;
  let mm = Math.floor(x); let ss = +((x - mm) * 60).toFixed(dec);
  if (ss >= 60) { ss = 0; mm += 1; }
  if (mm >= 60) { mm = 0; hh = (hh + 1) % 24; }
  return `${String(hh).padStart(2, '0')}h ${String(mm).padStart(2, '0')}m ${ss.toFixed(dec).padStart(dec ? dec + 3 : 2, '0')}s`;
}

/** Déclinaison (°) en « -05° 23' 28.0" ». */
export function formatDec(decDeg, dec = 1) {
  const sgn = decDeg < 0 ? '-' : '+';
  let x = Math.abs(decDeg);
  let dd = Math.floor(x); x = (x - dd) * 60;
  let mm = Math.floor(x); let ss = +((x - mm) * 60).toFixed(dec);
  if (ss >= 60) { ss = 0; mm += 1; }
  if (mm >= 60) { mm = 0; dd += 1; }
  return `${sgn}${String(dd).padStart(2, '0')}° ${String(mm).padStart(2, '0')}' ${ss.toFixed(dec).padStart(dec ? dec + 3 : 2, '0')}"`;
}

/** Angle de position (° vers l'est depuis le nord, 0–360) correspondant à la rotation du simulateur. */
export function anglePosition(rotation) {
  return ((rotation % 360) + 360) % 360;
}

const csv = (v) => (/[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));

/** CSV d'une mosaïque (une ligne par panneau). */
export function csvMosaique({ panneaux, fov, rotation, recouvrement }) {
  const lignes = [['Pane', 'RA', 'DEC', 'Position Angle (East)', 'Pane width (arcmins)', 'Pane height (arcmins)', 'Overlap', 'Row', 'Column']];
  for (const p of panneaux) {
    lignes.push([`Panel ${p.num}`, formatRA(p.ra), formatDec(p.dec), anglePosition(rotation).toFixed(2), (fov.l * 60).toFixed(2), (fov.h * 60).toFixed(2),
      `${Math.round(recouvrement * 100)}%`, p.ligne, p.colonne]);
  }
  return `${lignes.map((l) => l.map(csv).join(',')).join('\r\n')}\r\n`;
}

const raStel = (raH) => { const s = formatRA(raH, 1).replace(/ /g, ''); return s; };
const decStel = (d) => formatDec(d, 0).replace(/ /g, '').replace('°', 'd').replace("'", 'm').replace('"', 's');

/**
 * Script Stellarium : se place au lieu et à la date (facultatifs), centre la cible, zoome sur le champ
 * et marque le centre de chaque panneau.
 */
export function scriptStellarium({ nom, ra, dec, panneaux, fovDeg, lieu = null, dateUtc = null }) {
  const L = [
    `// AstroMatériel : cadrage de ${nom.replace(/[\r\n]/g, ' ')}`,
    '// Ouvrir dans Stellarium : F12 (console de scripts) > Charger > Exécuter.',
    'core.clear("deepspace");',
  ];
  if (lieu) L.push(`core.setObserverLocation(${lieu.lon.toFixed(4)}, ${lieu.lat.toFixed(4)}, ${Math.round(lieu.altitude_m || 0)}, 1, "${String(lieu.nom || 'Site').replace(/["\\]/g, '')}", "Earth");`);
  if (dateUtc) L.push(`core.setDate("${dateUtc.toISOString().slice(0, 19)}", "utc");`);
  L.push(`core.moveToRaDecJ2000("${raStel(ra)}", "${decStel(dec)}", 2);`);
  L.push(`StelMovementMgr.zoomTo(${Math.max(0.05, fovDeg * 1.6).toFixed(3)}, 2);`);
  for (const p of panneaux) L.push(`MarkerMgr.markerEquatorial("${raStel(p.ra)}", "${decStel(p.dec)}", true, true, "cross", "#ff5050", 8);`);
  return `${L.join('\n')}\n`;
}

/** Récapitulatif texte (à coller dans un logiciel d'acquisition ou une note). */
export function texteCoordonnees({ nom, ra, dec, rotation, fov, panneaux }) {
  const L = [`${nom}  —  J2000  RA ${formatRA(ra)}  Dec ${formatDec(dec)}`,
    `PA ${anglePosition(rotation).toFixed(1)}° E of N  ·  ${(fov.l * 60).toFixed(1)}′ × ${(fov.h * 60).toFixed(1)}′`];
  if (panneaux.length > 1) for (const p of panneaux) L.push(`Panel ${p.num} (R${p.ligne} C${p.colonne}) : RA ${formatRA(p.ra)}  Dec ${formatDec(p.dec)}`);
  return L.join('\n');
}
