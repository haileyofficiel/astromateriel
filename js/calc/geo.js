// Géolocalisation : lecture de coordonnées GPS saisies librement, formatage, horizon local.
// Fonctions pures, testées dans tests/geo.test.mjs.

/**
 * Analyse une saisie de coordonnées et retourne { lat, lon } en degrés décimaux, ou null.
 * Formats acceptés (exemples) :
 *   « 45.764, 4.8357 »  « 45,764 4,8357 »  « -33.86 151.21 »
 *   « 45°45'50.4"N 4°50'8.5"E »  « N 45° 45.840' E 004° 50.142' »  « 45 45 50 N, 4 50 8 E »
 *   liens Google Maps (« …/@45.764,4.8357,15z », « …?q=45.764,4.8357 », « !3d45.76!4d4.83 »)
 *   liens OpenStreetMap (« …#map=15/45.764/4.8357 », « ?mlat=45.764&mlon=4.8357 »)
 *   « geo:45.764,4.8357 »
 */
export function parseCoordonnees(saisie) {
  if (!saisie) return null;
  const s = String(saisie).trim();

  // Liens et URI : on extrait la paire de nombres sans ambiguïté.
  const motifsLien = [
    /!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/,
    /@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/,
    /[?&](?:q|query|ll|center|destination)=(-?\d+(?:\.\d+)?)(?:,|%2C)\s*(-?\d+(?:\.\d+)?)/i,
    /#map=\d+(?:\.\d+)?\/(-?\d+(?:\.\d+)?)\/(-?\d+(?:\.\d+)?)/,
    /^geo:(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/i,
  ];
  for (const m of motifsLien.map((re) => s.match(re))) {
    if (m) return valider(+m[1], +m[2]);
  }
  const mlat = s.match(/[?&]mlat=(-?\d+(?:\.\d+)?)/);
  const mlon = s.match(/[?&]mlon=(-?\d+(?:\.\d+)?)/);
  if (mlat && mlon) return valider(+mlat[1], +mlon[1]);

  // Texte : on normalise les séparateurs décimaux et les symboles.
  let t = s.toUpperCase()
    .replace(/[′’‘´`]/g, "'").replace(/[″“”]/g, '"').replace(/''/g, '"')
    .replace(/º|˚/g, '°')
    .replace(/\bO\b|OUEST/g, 'W').replace(/NORD/g, 'N').replace(/SUD/g, 'S').replace(/EST/g, 'E');

  // Notation « 45d45m50s » : d, m, s sont des unités (le « s » des secondes n'est pas l'hémisphère sud).
  if (/\d\s*D\s*\d/.test(t)) {
    t = t.replace(/(\d)\s*D(?![A-Z])/g, '$1° ').replace(/(\d)\s*M(?![A-Z])/g, "$1' ").replace(/'\s*(\d+(?:[.,]\d+)?)\s*S(?![A-Z])/g, "' $1\" ");
  }

  // Deux décimaux à point collés par une virgule : « 45.764,4.8357 »
  const colles = t.match(/^\s*(-?\d+(?:\.\d+)?)\s*[,;]\s*(-?\d+(?:\.\d+)?)\s*$/);
  if (colles && (colles[1].includes('.') || colles[2].includes('.'))) return valider(+colles[1], +colles[2]);

  // Deux nombres décimaux « à la française » séparés par un point-virgule ou un espace : « 45,764 ; 4,8357 »
  const fr = t.match(/^(-?\d+,\d+)\s*[;\s]\s*(-?\d+,\d+)$/);
  if (fr) return valider(+fr[1].replace(',', '.'), +fr[2].replace(',', '.'));
  t = t.replace(/(\d),(\d)/g, '$1.$2');

  // Découpe en deux moitiés : par hémisphère (N/S puis E/W) ou par séparateur.
  const parties = decouper(t);
  if (!parties) return null;
  // Longitude donnée en premier (« 4.83 E, 45.76 N ») : les lettres d'hémisphère font foi.
  const lettre = (x) => (x.match(/(?:^|[^A-Z])([NSEW])(?![A-Z])/) || [])[1];
  const [l0, l1] = parties.map(lettre);
  if ((l0 === 'E' || l0 === 'W') && (l1 === 'N' || l1 === 'S')) parties.reverse();
  else if ((l0 === 'E' || l0 === 'W') || (l1 === 'N' || l1 === 'S')) return null;
  const lat = lireAngle(parties[0], 'NS');
  const lon = lireAngle(parties[1], 'EW');
  if (lat === null || lon === null) return null;
  return valider(lat, lon);
}

function decouper(t) {
  // Hémisphères explicites : « N 45 … E 4 … » ou « 45 … N 4 … E »
  const avant = t.match(/^\s*([NS][^EW]*?)\s*[,;]?\s*([EW].*)$/);
  if (avant) return [avant[1], avant[2]];
  const apres = t.match(/^\s*(.*?[NS])\s*[,;]?\s*(.*?[EW])\s*$/);
  if (apres) return [apres[1], apres[2]];
  // Séparateur explicite
  const sep = t.split(/\s*[,;/]\s*/).filter(Boolean);
  if (sep.length === 2) return sep;
  // « 45.764 4.8357 » ou « 45 45 50 4 50 8 »
  const nombres = t.trim().split(/\s+/);
  if (nombres.length === 2 || nombres.length === 4 || nombres.length === 6) {
    const k = nombres.length / 2;
    return [nombres.slice(0, k).join(' '), nombres.slice(k).join(' ')];
  }
  return null;
}

/** Lit « 45°45'50.4"N », « N 45 45.84 », « -45.5 » → degrés décimaux signés. */
function lireAngle(txt, hemis) {
  let signe = 1;
  const h = txt.match(new RegExp(`(?:^|[^A-Z])([${hemis}])(?![A-Z])`));
  if (h && (h[1] === 'S' || h[1] === 'W')) signe = -1;
  const bruts = txt.match(/-?\d+(?:\.\d+)?/g) || [];
  const nums = bruts.map(Number);
  if (!nums.length || nums.length > 3) return null;
  // Le signe se lit sur le texte : « -0 7 39 » est négatif alors que −0 n'est pas inférieur à 0.
  if (bruts[0].startsWith('-')) { signe = -signe; nums[0] = Math.abs(nums[0]); }
  if (nums.slice(1).some((x) => x < 0)) return null;
  const [d, m = 0, sec = 0] = nums;
  if (m >= 60 || sec >= 60) return null;
  if (nums.length > 1 && !Number.isInteger(d)) return null;
  return signe * (d + m / 60 + sec / 3600);
}

function valider(lat, lon) {
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  return { lat: arrondi(lat, 6), lon: arrondi(lon, 6) };
}

function arrondi(x, d) {
  const f = 10 ** d;
  return Math.round(x * f) / f;
}

/** Formate une latitude ou longitude en degrés-minutes-secondes : 45°45′50,4″ N. */
export function formatDMS(valeur, axe, decimales = 1) {
  const hemi = axe === 'lat' ? (valeur >= 0 ? 'N' : 'S') : (valeur >= 0 ? 'E' : 'W');
  let a = Math.abs(valeur);
  let d = Math.floor(a);
  let m = Math.floor((a - d) * 60);
  let s = (a - d - m / 60) * 3600;
  if (Number(s.toFixed(decimales)) >= 60) { s = 0; m += 1; }
  if (m >= 60) { m = 0; d += 1; }
  a = s.toFixed(decimales).replace('.', ',');
  return `${d}°${String(m).padStart(2, '0')}′${a.padStart(decimales ? 3 + decimales : 2, '0')}″ ${hemi}`;
}

/** Fuseau « naïf » déduit de la longitude (UTC±n, sans heure d'été) : indication seulement. */
export function fuseauApproximatif(lon) {
  const n = Math.round(lon / 15);
  if (n === 0) return 'Etc/UTC';
  // Les zones Etc/GMT ont un signe inversé par convention POSIX.
  return `Etc/GMT${n > 0 ? '-' : '+'}${Math.abs(n)}`;
}

/** Liste des fuseaux IANA disponibles dans l'environnement (repli sur une courte liste). */
export function listeFuseaux() {
  try {
    if (typeof Intl.supportedValuesOf === 'function') return Intl.supportedValuesOf('timeZone');
  } catch { /* ignoré */ }
  return ['UTC', 'Europe/Paris', 'Europe/London', 'Europe/Brussels', 'Europe/Zurich', 'America/Toronto', 'America/New_York',
    'America/Los_Angeles', 'America/Guadeloupe', 'Indian/Reunion', 'Pacific/Noumea', 'Africa/Dakar', 'Asia/Tokyo', 'Australia/Sydney'];
}

/** Vérifie qu'un fuseau IANA est reconnu par Intl. */
export function fuseauValide(tz) {
  try {
    new Intl.DateTimeFormat('en', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** Directions du profil d'horizon (8 points, azimut depuis le nord vers l'est). */
export const DIRECTIONS_HORIZON = [
  { cle: 'N', az: 0 }, { cle: 'NE', az: 45 }, { cle: 'E', az: 90 }, { cle: 'SE', az: 135 },
  { cle: 'S', az: 180 }, { cle: 'SO', az: 225 }, { cle: 'O', az: 270 }, { cle: 'NO', az: 315 },
];

/**
 * Hauteur de l'horizon local (°) à un azimut, par interpolation linéaire circulaire
 * entre les 8 valeurs du profil (obstacles : arbres, bâtiments, relief).
 */
export function hauteurHorizon(profil, azDeg) {
  if (!profil || profil.length !== 8) return 0;
  const a = ((azDeg % 360) + 360) % 360;
  const i = Math.floor(a / 45);
  const f = (a - i * 45) / 45;
  const v0 = +profil[i] || 0;
  const v1 = +profil[(i + 1) % 8] || 0;
  return v0 + (v1 - v0) * f;
}

/** Distance orthodromique (km) entre deux points. */
export function distanceKm(a, b) {
  const R = 6371.0088;
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLon = (b.lon - a.lon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
