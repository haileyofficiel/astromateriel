// Images réelles du ciel : relevés HiPS du CDS (Strasbourg).
//  - hips2fits : image JPEG d'un relevé (DSS2, PanSTARRS…) en projection gnomonique, nord en haut, est à gauche,
//    utilisée en fond du simulateur de cadrage et en aperçu de la faisabilité ;
//  - Aladin Lite v3 : visualiseur interactif chargé à la demande, avec le champ du capteur dessiné sur le ciel.
// Seules les coordonnées de la cible sont envoyées (jamais la position de l'observateur).

const HIPS2FITS = 'https://alasky.cds.unistra.fr/hips-image-services/hips2fits';
const ALADIN_JS = 'https://aladin.cds.unistra.fr/AladinLite/api/v3/latest/aladin.js';
const RAD = Math.PI / 180;

/** Relevés proposés (identifiants HiPS du CDS). */
export const RELEVES = [
  { id: 'CDS/P/DSS2/color', nom: 'DSS2 couleur', note: 'tout le ciel, ~1″/px' },
  { id: 'CDS/P/PanSTARRS/DR1/color-z-zg-g', nom: 'Pan-STARRS DR1 couleur', note: 'δ > −30°, très détaillé' },
  { id: 'CDS/P/SDSS9/color', nom: 'SDSS9 couleur', note: 'ciel boréal partiel' },
  { id: 'CDS/P/2MASS/color', nom: '2MASS (infrarouge)', note: 'tout le ciel' },
  { id: 'CDS/P/DSS2/red', nom: 'DSS2 rouge (N&B)', note: 'tout le ciel' },
  { id: 'CDS/P/Mellinger/color', nom: 'Mellinger couleur', note: 'grands champs (> 10°)' },
];

/**
 * URL d'une image hips2fits carrée (côté `taillePx`) couvrant `fovDeg` degrés, centrée sur (raH heures, decDeg).
 * L'image carrée évite toute ambiguïté sur la dimension mesurée par `fov`.
 */
export function urlImageCiel({ raH, decDeg, fovDeg, taillePx = 1024, hips = RELEVES[0].id }) {
  const p = new URLSearchParams({
    hips, width: String(taillePx), height: String(taillePx), fov: fovDeg.toFixed(5),
    projection: 'TAN', coordsys: 'icrs', rotation_angle: '0.0',
    ra: (((raH * 15) % 360 + 360) % 360).toFixed(6), dec: decDeg.toFixed(6), format: 'jpg',
  });
  return `${HIPS2FITS}?${p}`;
}

/** Relevé adapté au champ : Mellinger au-delà de 20°, sinon le relevé choisi. */
export function releveAdapte(hips, fovDeg) {
  return fovDeg > 20 && hips !== 'CDS/P/Mellinger/color' && hips !== 'CDS/P/2MASS/color' ? 'CDS/P/Mellinger/color' : hips;
}

/**
 * Inverse de la projection gnomonique de cadrage.js (x vers l'ouest à l'écran = vers la droite, y vers le nord, en degrés).
 * Retourne { ra (h), dec (°) }.
 */
export function deprojeter(x, y, ra0H, dec0Deg) {
  const xi = -x * RAD; const eta = y * RAD; const d0 = dec0Deg * RAD;
  const rho = Math.hypot(xi, eta);
  if (rho === 0) return { ra: ra0H, dec: dec0Deg };
  const c = Math.atan(rho);
  const dec = Math.asin(Math.cos(c) * Math.sin(d0) + (eta * Math.sin(c) * Math.cos(d0)) / rho);
  const ra = ra0H * 15 * RAD + Math.atan2(xi * Math.sin(c), rho * Math.cos(d0) * Math.cos(c) - eta * Math.sin(d0) * Math.sin(c));
  return { ra: (((ra / RAD / 15) % 24) + 24) % 24, dec: dec / RAD };
}

/**
 * Coins (RA en heures, Dec en °) des panneaux d'une mosaïque centrée sur (ra0, dec0), tournée de `rotation`°
 * (sens trigonométrique à l'écran, nord en haut, est à gauche) : même géométrie que le dessin SVG.
 */
export function coinsPanneaux({ fov, cols = 1, rows = 1, recouvrement = 0, rotation = 0, ra0H, dec0Deg }) {
  const r = rotation * RAD;
  const pasX = fov.l * (1 - recouvrement); const pasY = fov.h * (1 - recouvrement);
  const out = [];
  for (let i = 0; i < cols; i++) {
    for (let j = 0; j < rows; j++) {
      const cx = (i - (cols - 1) / 2) * pasX; const cy = -(j - (rows - 1) / 2) * pasY;
      out.push([[-1, 1], [1, 1], [1, -1], [-1, -1]].map(([sx, sy]) => {
        const u = cx + (sx * fov.l) / 2; const v = cy + (sy * fov.h) / 2;
        return deprojeter(u * Math.cos(r) - v * Math.sin(r), u * Math.sin(r) + v * Math.cos(r), ra0H, dec0Deg);
      }));
    }
  }
  return out;
}

/**
 * Centres des panneaux (même géométrie que coinsPanneaux), numérotés ligne par ligne depuis le haut à gauche
 * comme sur le dessin : [{ ra (h), dec (°), num, ligne, colonne }].
 */
export function centresPanneaux({ fov, cols = 1, rows = 1, recouvrement = 0, rotation = 0, ra0H, dec0Deg }) {
  const r = rotation * RAD;
  const pasX = fov.l * (1 - recouvrement); const pasY = fov.h * (1 - recouvrement);
  const out = [];
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const u = (i - (cols - 1) / 2) * pasX; const v = -(j - (rows - 1) / 2) * pasY;
      const p = deprojeter(u * Math.cos(r) - v * Math.sin(r), u * Math.sin(r) + v * Math.cos(r), ra0H, dec0Deg);
      out.push({ ...p, num: j * cols + i + 1, ligne: j + 1, colonne: i + 1 });
    }
  }
  return out;
}

/** Lien vers Aladin Lite (site du CDS) centré sur la cible. */
export function lienAladin({ raH, decDeg, fovDeg, hips = RELEVES[0].id }) {
  const p = new URLSearchParams({ target: `${(raH * 15).toFixed(5)} ${decDeg >= 0 ? '+' : ''}${decDeg.toFixed(5)}`, fov: fovDeg.toFixed(3), survey: hips.replace(/^CDS\//, '') });
  return `https://aladin.cds.unistra.fr/AladinLite/?${p}`;
}

let chargement = null;
/** Charge Aladin Lite une seule fois (script du CDS). */
export function chargerAladin() {
  if (!chargement) {
    chargement = new Promise((ok, ko) => {
      if (window.A && window.A.init) { ok(window.A); return; }
      const sc = document.createElement('script');
      sc.src = ALADIN_JS;
      sc.charset = 'utf-8';
      sc.async = true;
      sc.onload = () => (window.A ? window.A.init.then(() => ok(window.A), ko) : ko(new Error('Aladin Lite introuvable')));
      sc.onerror = () => { chargement = null; ko(new Error('script Aladin Lite inaccessible')); };
      document.head.append(sc);
    });
  }
  return chargement;
}

/**
 * Ouvre Aladin Lite dans `div`, centré sur la cible, avec les champs (polygones) dessinés.
 * `champs` : [{ coins: [[{ra, dec}×4], …], couleur }]
 */
export async function ouvrirAladin(div, { raH, decDeg, fovDeg, hips, champs = [] }) {
  const A = await chargerAladin();
  const aladin = A.aladin(div, {
    survey: hips.replace(/^CDS\//, ''), fov: fovDeg, target: `${(raH * 15).toFixed(6)} ${decDeg.toFixed(6)}`,
    projection: 'TAN', showReticle: false, showCooGrid: false, showFullscreenControl: true, showLayersControl: true,
  });
  for (const ch of champs) {
    const overlay = A.graphicOverlay({ color: ch.couleur, lineWidth: 2 });
    aladin.addOverlay(overlay);
    for (const poly of ch.coins) overlay.add(A.polygon(poly.map((p) => [p.ra * 15, p.dec])));
  }
  return aladin;
}
