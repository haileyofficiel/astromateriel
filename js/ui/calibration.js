// Calibration sur vos propres poses : on importe un FITS brut, on mesure le fond de ciel, le bruit et les étoiles,
// et on en déduit le SQM réel du site, la turbulence et le bruit de lecture apparent, à réutiliser dans les calculs.
// Le fichier est lu localement par le navigateur : rien n'est envoyé.
import { t, n } from '../i18n.js';
import { h, remplir, state, enregistrer, stat, toast, icone, stockage } from './core.js';
import { lireFITS } from '../calc/fits.js';
import { mesurerImage, interpreter } from '../calc/mesure.js';
import { FILTRES_SIM, statistiques, etirement } from '../calc/simulation.js';
import { BORTLE_SQM } from '../calc/optics.js';
import { parametresCadrage } from './simulation.js';
import { lieuCourant } from './lieu.js';

let image = null; // { nom, img, mesure }

const nombre = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/** Valeurs proposées à partir de l'en-tête FITS, complétées par les paramètres courants du simulateur. */
function valeursInitiales(e, p) {
  const filtre = String(e.FILTER || '').toLowerCase();
  const f = /ha|h-alpha|hα/.test(filtre) ? 'ha' : /oiii|o3/.test(filtre) ? 'oiii' : /sii|s2/.test(filtre) ? 'sii' : /dual|duo|l-e|extreme|enhance/.test(filtre) ? 'dual' : /lp|pollution|cls/.test(filtre) ? 'pollution' : p.filtre;
  return {
    poseS: nombre(e.EXPTIME) ?? nombre(e.EXPOSURE) ?? p.poseS,
    gain: nombre(e.EGAIN) ?? null,
    biais: 0,
    pixel: nombre(e.XPIXSZ) && nombre(e.XBINNING) ? e.XPIXSZ / e.XBINNING : nombre(e.XPIXSZ) ?? p.pixel,
    binning: nombre(e.XBINNING) ?? 1,
    focale: nombre(e.FOCALLEN) ?? p.focale,
    ouverture: nombre(e.APTDIA) ?? p.ouverture,
    filtre: f,
    bayer: Boolean(e.BAYERPAT) || (e.BAYERPAT === undefined && p.couleur && !e.FILTER),
  };
}

export function vueCalibration(main) {
  const mesure = (v) => v == null || (typeof v === 'number' && Number.isFinite(v));
  const historique = stockage.lire('calibrations', []).filter((x) => x && typeof x === 'object' && !Array.isArray(x)
    && typeof x.date === 'string' && mesure(x.sqm) && mesure(x.seeing) && mesure(x.elongation));
  const resultat = h('div', { 'aria-live': 'polite' });
  const etat = h('p', { class: 'muted' });

  const lancer = async (fichier) => {
    etat.textContent = t('calib_lecture', { nom: fichier.name, mo: n(fichier.size / 1e6, 1) });
    remplir(resultat);
    await new Promise((r) => setTimeout(r, 30));
    try {
      const img = lireFITS(await fichier.arrayBuffer());
      const { p } = parametresCadrage();
      const v = valeursInitiales(img.entete, p);
      const mesure = mesurerImage(img, { bayer: v.bayer });
      image = { nom: fichier.name, img, mesure, v };
      etat.textContent = '';
      afficher();
    } catch (err) {
      etat.textContent = `${t('calib_erreur')} ${err.message || err}`;
    }
  };

  function afficher() {
    const { img, mesure: m, v } = image;
    const { p: base } = parametresCadrage();
    const p = { ...base, pixel: v.pixel, binning: v.binning, focale: v.focale, ouverture: v.ouverture, filtre: v.filtre, couleur: v.bayer };
    const r = v.gain > 0 && v.poseS > 0 ? interpreter(m, { p, gain: v.gain, biais: v.biais, poseS: v.poseS, can: m.can }) : null;
    const e = img.entete;
    const lieu = lieuCourant();
    const sqmLieu = BORTLE_SQM[lieu.bortle];
    const champ = (cle, label, unite, attrs = {}) => h('label', { class: 'field' }, h('span', {}, label, unite ? h('small', {}, ` (${unite})`) : null),
      h('input', { type: 'number', step: 'any', value: v[cle] ?? '', inputmode: 'decimal', ...attrs, onchange: (ev) => { v[cle] = ev.target.value === '' ? null : +ev.target.value; afficher(); } }));
    const apercu = h('canvas', { class: 'calib-apercu', role: 'img', 'aria-label': t('calib_apercu') });
    dessinerApercu(apercu, img, m);
    remplir(resultat,
      h('div', { class: 'layout-2' },
        h('section', { class: 'panel' },
          h('h2', {}, t('calib_fichier')),
          h('p', {}, h('strong', {}, image.nom), h('br'),
            h('span', { class: 'muted' }, [`${img.largeur} × ${img.hauteur} px`, `BITPIX ${img.bitpix}`, e.INSTRUME, e.OBJECT, e['DATE-OBS'], e.FILTER ? `${t('sim_filtre')} ${e.FILTER}` : null,
              e.GAIN != null ? `gain ${e.GAIN}` : null, e['CCD-TEMP'] != null ? `${n(e['CCD-TEMP'], 1)} °C` : null].filter(Boolean).join(' · '))),
          h('div', { class: 'grid-form' },
            champ('poseS', t('sim_poseS'), 's'),
            champ('gain', t('calib_gain'), 'e⁻/ADU', { placeholder: t('calib_gain_ph') }),
            champ('biais', t('calib_biais'), 'ADU'),
            champ('pixel', t('sim_pixel'), 'µm'), champ('binning', t('sim_binning'), '×'),
            champ('focale', t('sim_focale'), 'mm'), champ('ouverture', t('sim_ouverture'), 'mm'),
            h('label', { class: 'field' }, h('span', {}, t('sim_filtre')), h('select', { onchange: (ev) => { v.filtre = ev.target.value; afficher(); } },
              Object.keys(FILTRES_SIM).map((k) => h('option', { value: k, selected: v.filtre === k }, t(`sim_filtre_${k}`)))))),
          h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: v.bayer, onchange: (ev) => { v.bayer = ev.target.checked; image.mesure = mesurerImage(img, { bayer: v.bayer }); afficher(); } }), ` ${t('calib_bayer')}`),
          h('p', { class: 'muted' }, t('calib_aide_gain'), m.can > 1 ? ` ${t('calib_can', { f: m.can })}` : '')),
        h('section', { class: 'panel' }, h('h2', {}, t('calib_apercu')), apercu, h('p', { class: 'muted credit-ciel' }, t('calib_apercu_legende', { n: m.etoiles.length })))),
      h('section', { class: 'panel' },
        h('h2', {}, t('calib_mesures')),
        h('div', { class: 'stats' },
          stat(t('calib_fond'), `${n(m.med, 0)} ADU`, r ? `${n(r.fondParPose, 0)} e⁻ · ${n(r.fractionPuits * 100, 1)} % ${t('calib_du_puits')}` : null),
          stat(t('calib_bruit'), `${n(m.sigma, 1)} ADU`, r ? `${n(r.bruitE, 1)} e⁻ (${t('calib_attendu')} ${n(r.bruitAttendu, 1)})` : null),
          stat(t('calib_etoiles'), String(m.etoiles.length), m.saturees ? t('calib_saturees', { n: m.saturees }) : null),
          stat('FWHM', m.fwhmPx != null ? `${n(m.fwhmPx, 2)} px` : '—', r && r.fwhm != null ? `${n(r.fwhm, 2)}″` : null),
          stat(t('calib_elongation'), m.elongation != null ? n(m.elongation, 2) : '—', m.elongation != null ? t(m.elongation < 1.15 ? 'calib_rondes' : m.elongation < 1.35 ? 'calib_legere' : 'calib_ovales') : null))),
      r ? h('section', { class: 'panel' },
        h('h2', {}, t('calib_deduit')),
        h('div', { class: 'stats' },
          stat(t('calib_sqm'), r.sqm != null ? `${n(r.sqm, 2)} mag/″²` : '—', r.sqm != null ? t('calib_sqm_note', { b: r.bortle, lieu: n(sqmLieu, 1), nom: lieu.nom }) : null),
          stat(t('calib_seeing'), r.seeing != null ? `${n(r.seeing, 2)}″` : '—', t('calib_seeing_note')),
          stat(t('calib_rn'), `${n(r.rnApparent, 1)} e⁻`, t('calib_rn_note', { rn: n(p.rn, 1) }))),
        h('p', { class: 'muted' }, t('calib_hypotheses', { qe: p.qe, nm: FILTRES_SIM[p.filtre].nm })),
        h('div', { class: 'row' },
          r.sqm != null ? h('button', { type: 'button', class: 'primary', onclick: () => {
            state.cadrage.sim = { ...(state.cadrage.sim || {}), sqm: Math.round(r.sqm * 100) / 100, ...(r.seeing ? { seeing: Math.round(r.seeing * 10) / 10 } : {}) };
            if (r.seeing) state.faisa.seeing = Math.round(r.seeing * 10) / 10;
            enregistrer(); toast(t('calib_applique'));
          } }, t('calib_appliquer')) : null,
          r.sqm != null ? h('button', { type: 'button', onclick: () => { state.lieu.bortle = r.bortle; enregistrer(); toast(t('calib_bortle_applique', { b: r.bortle })); } }, t('calib_bortle', { b: r.bortle })) : null,
          h('button', { type: 'button', onclick: () => {
            historique.unshift({ date: e['DATE-OBS'] || new Date().toISOString(), fichier: image.nom, objet: e.OBJECT || '', lieu: lieu.nom, sqm: r.sqm, seeing: r.seeing, fwhm: r.fwhm, elongation: m.elongation, pose: v.poseS, filtre: v.filtre });
            stockage.ecrire('calibrations', historique.slice(0, 50)); toast(t('calib_enregistree')); rendreHistorique();
          } }, icone('etoile'), t('calib_enregistrer')))) : h('p', { class: 'panel s-limite' }, t('calib_gain_requis')));
  }

  const zoneHistorique = h('div', {});
  function rendreHistorique() {
    if (!historique.length) { remplir(zoneHistorique); return; }
    const moy = (cle) => { const v = historique.map((x) => x[cle]).filter((x) => x != null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
    remplir(zoneHistorique, h('section', { class: 'panel' },
      h('h2', {}, t('calib_historique')),
      h('p', { class: 'muted' }, t('calib_moyennes', { n: historique.length, sqm: n(moy('sqm'), 2), seeing: n(moy('seeing'), 2) })),
      h('div', { class: 'table-wrap' }, h('table', { class: 'historique' },
        h('thead', {}, h('tr', {}, [t('date'), t('calib_objet'), t('lieu'), 'SQM', t('calib_seeing'), t('calib_elongation'), ''].map((x) => h('th', { scope: 'col' }, x)))),
        h('tbody', {}, historique.map((x, i) => h('tr', {},
          h('td', {}, String(x.date).slice(0, 16).replace('T', ' ')), h('td', {}, String(x.objet || x.fichier || '—')), h('td', {}, String(x.lieu || '—')),
          h('td', {}, x.sqm != null ? n(x.sqm, 2) : '—'), h('td', {}, x.seeing != null ? `${n(x.seeing, 2)}″` : '—'), h('td', {}, x.elongation != null ? n(x.elongation, 2) : '—'),
          h('td', {}, h('button', { type: 'button', class: 'link', onclick: () => { historique.splice(i, 1); stockage.ecrire('calibrations', historique); rendreHistorique(); } }, t('supprimer'))))))))));
  }

  const entree = h('input', { type: 'file', accept: '.fits,.fit,.fts,.FITS,.FIT', class: 'visually-hidden', id: 'calib-fichier', onchange: (ev) => { if (ev.target.files[0]) lancer(ev.target.files[0]); } });
  const depot = h('label', { class: 'depot', for: 'calib-fichier',
    ondragover: (ev) => { ev.preventDefault(); ev.currentTarget.classList.add('survol'); },
    ondragleave: (ev) => ev.currentTarget.classList.remove('survol'),
    ondrop: (ev) => { ev.preventDefault(); ev.currentTarget.classList.remove('survol'); const f = ev.dataTransfer.files[0]; if (f) lancer(f); } },
  icone('televerser'), h('strong', {}, t('calib_deposer')), h('span', { class: 'muted' }, t('calib_vie_privee')));
  remplir(main,
    h('h1', {}, t('calib_titre')),
    h('p', { class: 'muted' }, t('calib_intro')),
    h('section', { class: 'panel' }, entree, depot, etat),
    resultat, zoneHistorique);
  rendreHistorique();
  if (image) afficher();
}

/** Aperçu réduit, étiré, avec les étoiles mesurées entourées. */
function dessinerApercu(canvas, img, m) {
  const { largeur: w, hauteur: hh, donnees: d } = img;
  const k = Math.max(1, Math.ceil(Math.max(w, hh) / 700));
  const W = Math.floor(w / k); const H = Math.floor(hh / k);
  const lum = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let s = 0;
    for (let dy = 0; dy < k; dy++) for (let dx = 0; dx < k; dx++) s += d[(y * k + dy) * w + x * k + dx];
    lum[y * W + x] = s / (k * k);
  }
  const st = statistiques(lum);
  const f = etirement(lum, Math.max(st.med * 4, m.saturation), { fond: 0.2 });
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d');
  const px = ctx.createImageData(W, H);
  for (let i = 0; i < W * H; i++) { const v = f(lum[i]) * 255; px.data[4 * i] = v; px.data[4 * i + 1] = v; px.data[4 * i + 2] = v; px.data[4 * i + 3] = 255; }
  ctx.putImageData(px, 0, 0);
  ctx.strokeStyle = '#63c79c'; ctx.lineWidth = 1;
  for (const e of m.etoiles) { ctx.beginPath(); ctx.arc(e.x / k, e.y / k, Math.max(3, e.fwhm / k * 1.5), 0, 2 * Math.PI); ctx.stroke(); }
}
