// La carte : fond Natural Earth, centres, radar de pluie, médaillon de Dubaï. Leaflet est chargé avant ce module.
/* global L */
import { fleche, lampe } from './lampes.js';

const VUES = {
  europe: [[35.5, -10.5], [62.5, 31]],
  france: [[42.2, -4.9], [51.2, 8.3]],
  dubai: [[24.55, 54.75], [25.45, 56.0]],
};
const DEVANT = { go: 4000, limite: 3000, non: 2000, nuit: 1000, ferme: 0, inconnu: 0 };
const calme = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const sombre = () => matchMedia('(prefers-color-scheme: dark)').matches;

export function creerCarte(element, medaillon, { pays, villes, surChoix }) {
  const styleTerres = () => (sombre()
    ? { fillColor: '#262626', color: '#000000', weight: 1, fillOpacity: 1 }
    : { fillColor: '#EFEFEF', color: '#FFFFFF', weight: 1, fillOpacity: 1 });

  const carte = L.map(element, {
    zoomControl: false, attributionControl: false, minZoom: 3, maxZoom: 11, zoomSnap: 0.5,
    maxBounds: [[12, -45], [75, 75]], maxBoundsViscosity: 0.8, zoomAnimation: !calme(), fadeAnimation: false, markerZoomAnimation: !calme(),
  });
  for (const [nom, rang] of [['terres', 200], ['radar', 300], ['villes', 450]]) {
    carte.createPane(nom).style.zIndex = rang;
    carte.getPane(nom).style.pointerEvents = 'none';
  }
  L.control.zoom({ position: 'topright', zoomInTitle: 'Zoomer', zoomOutTitle: 'Dézoomer' }).addTo(carte);
  L.control.attribution({ position: 'bottomleft', prefix: false }).addAttribution(
    '<a href="https://leafletjs.com/" rel="noopener">Leaflet</a>, <a href="https://www.naturalearthdata.com/" rel="noopener">Natural Earth</a>',
  ).addTo(carte);
  const terres = L.geoJSON(pays, { style: styleTerres, interactive: false, pane: 'terres', renderer: L.canvas({ pane: 'terres', padding: 0.5 }) }).addTo(carte);

  const noms = L.layerGroup();
  const majVilles = () => {
    const z = carte.getZoom();
    const max = z < 5 ? -1 : z < 6 ? 2 : 9;
    noms.clearLayers();
    for (const [nom, lat, lon, rang] of villes) {
      if (rang > max) continue;
      noms.addLayer(L.marker([lat, lon], { pane: 'villes', interactive: false, keyboard: false, icon: L.divIcon({ className: 'ville', html: `<span>${nom}</span>`, iconSize: null }) }));
    }
  };
  noms.addTo(carte);

  const taille = () => {
    const z = carte.getZoom();
    element.style.setProperty('--t', `${z < 4.5 ? 14 : z < 5.5 ? 17 : z < 6.5 ? 20 : z < 8 ? 24 : 28}px`);
    element.classList.toggle('large', z >= 6.5);
  };
  carte.on('zoomend', () => { taille(); majVilles(); });

  // Médaillon : Dubaï est trop loin pour tenir dans la vue d'Europe.
  const petite = L.map(medaillon, {
    zoomControl: false, attributionControl: false, dragging: false, scrollWheelZoom: false, doubleClickZoom: false,
    touchZoom: false, boxZoom: false, keyboard: false, zoomSnap: 0.25,
  });
  const petitesTerres = L.geoJSON(pays, { style: styleTerres, interactive: false, filter: (f) => ['AE', 'OM', 'SA', 'QA', 'IR'].includes(f.properties.cc), renderer: L.canvas() }).addTo(petite);
  petite.setView([25.05, 55.32], 8);

  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { terres.setStyle(styleTerres()); petitesTerres.setStyle(styleTerres()); });

  const points = new Map();
  const infos = new Map();
  /** elements : [{ id, info, lat, lon, etat, averifier, valeur, direction, rang }] ; rang décale deux centres d'un même terrain. */
  const majPoints = (elements, choisi) => {
    const vus = new Set();
    for (const e of elements) {
      vus.add(e.id);
      infos.set(e.id, e.info);
      const symbole = e.direction !== undefined ? fleche(e.etat, e.direction) : lampe(e.etat, { averifier: e.averifier });
      const html = symbole + (e.valeur ? `<b>${e.valeur}</b>` : '');
      const classe = `point ${e.etat}${e.id === choisi ? ' choisi' : ''}${e.rang ? ` decale${Math.min(e.rang, 2)}` : ''}`;
      const cle = html + classe;
      let p = points.get(e.id);
      if (!p) {
        p = { cle: '', copies: [] };
        const creer = (cible) => {
          const m = L.marker([e.lat, e.lon], { keyboard: false, riseOnHover: true, icon: L.divIcon({ className: 'point', html: '', iconSize: null }) })
            .on('click', () => surChoix(e.id)).addTo(cible);
          p.copies.push(m);
          return m;
        };
        creer(carte).bindTooltip(() => infos.get(e.id), { direction: 'top', offset: [0, -10], opacity: 1, className: 'bulle' });
        if (e.pays === 'AE') creer(petite);
        points.set(e.id, p);
      }
      if (p.cle !== cle) {
        p.cle = cle;
        for (const m of p.copies) {
          m.setIcon(L.divIcon({ className: classe, html, iconSize: null }));
          m.setZIndexOffset(e.id === choisi ? 9000 : DEVANT[e.etat] ?? 0);
        }
      }
    }
    for (const [id, p] of points) if (!vus.has(id)) { p.copies.forEach((m) => m.remove()); points.delete(id); }
  };

  let couchePluie = null;
  const pluie = (tuiles) => {
    couchePluie?.remove();
    couchePluie = tuiles
      ? L.tileLayer(tuiles, { pane: 'radar', maxNativeZoom: 7, maxZoom: 11, opacity: 1, className: 'tuile-radar', attribution: '<a href="https://www.rainviewer.com/" rel="noopener">RainViewer</a>' }).addTo(carte)
      : null;
  };

  // Tant que l'utilisateur n'a pas bougé la carte, la vue choisie est recadrée à chaque changement de taille.
  let vue = null;
  let auto = false;
  const cadrer = (nom, anime = false) => {
    vue = nom;
    auto = true;
    carte.fitBounds(VUES[nom], { animate: anime && !calme(), padding: [6, 6] });
    setTimeout(() => { auto = false; }, 400);
  };
  carte.on('movestart zoomstart', () => { if (!auto) vue = null; });
  cadrer('europe');
  taille(); majVilles();
  new ResizeObserver(() => {
    carte.invalidateSize({ animate: false });
    if (vue) cadrer(vue);
  }).observe(element);
  new ResizeObserver(() => petite.invalidateSize({ animate: false })).observe(medaillon);

  let moi = null;

  return {
    majPoints, pluie,
    aller: (nom) => cadrer(nom, true),
    situer(lat, lon) {
      vue = null;
      moi?.remove();
      moi = L.marker([lat, lon], { keyboard: false, interactive: false, icon: L.divIcon({ className: 'moi', html: '<span>Toi</span>', iconSize: null }) }).addTo(carte);
      carte.setView([lat, lon], 7, { animate: !calme() });
    },
    montrer(c) {
      const la = carte.getBounds().pad(-0.12).contains([c.lat, c.lon]);
      if (!la) carte.setView([c.lat, c.lon], Math.max(carte.getZoom(), 6), { animate: !calme() });
    },
  };
}
