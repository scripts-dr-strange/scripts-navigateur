// ==UserScript==
// @name         Cardmarket - Suivi des offres + filtres par défaut
// @namespace    raf.cardmarket
// @version      1.45.0
// @description  Flags sur les offres, alerte si prix/état modifié, filtres par défaut, cartes favorites, messages types, galerie des photos reçues
// @match        https://www.cardmarket.com/*
// @run-at       document-start
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_deleteValue
// @grant        GM_listValues
// @updateURL    https://raw.githubusercontent.com/scripts-dr-strange/scripts-navigateur/main/cardmarket-suivi.user.js
// @downloadURL  https://raw.githubusercontent.com/scripts-dr-strange/scripts-navigateur/main/cardmarket-suivi.user.js
// ==/UserScript==

(function () {
  'use strict';

  const DEFAULTS = { auto: true, scroll: true, autoCheck: false, lang: 2, cond: 3 }; // 2 = Français, 3 = EX
  const LANGS = { 0: 'Toutes', 1: 'Anglais', 2: 'Français', 3: 'Allemand', 4: 'Espagnol', 5: 'Italien', 6: 'Chinois simplifié', 7: 'Japonais', 8: 'Portugais', 10: 'Coréen', 11: 'Chinois traditionnel' };
  const CONDS = { 0: 'Tous', 1: 'MT', 2: 'NM', 3: 'EX', 4: 'GD', 5: 'LP', 6: 'PL', 7: 'PO' };
  // color : bouton actif et liseré ; row : fond de ligne ; ink : couleur de l'icône sur le bouton actif ; icon : tracé SVG 24x24
  const STATUS = {
    sent: { label: 'Demande envoyée', short: 'Envoyée', color: '#1e73d8', row: '#cfe3fb', ink: '#fff',
      icon: 'M22 2 11 13 M22 2 15 22 11 13 2 9 22 2' }, // avion en papier
    relance: { label: 'Relance 1', short: 'Relance', color: '#f2c200', row: '#fff1a8', ink: '#222',
      icon: 'M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9 M13.7 21a2 2 0 0 1-3.4 0' }, // cloche
    ok: { label: 'État satisfaisant', short: 'Satisfaisant', color: '#2e9e44', row: '#c9eecf', ink: '#fff', gap: true,
      icon: 'M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18z M8 14s1.5 2.5 4 2.5s4-2.5 4-2.5 M9 9h.01 M15 9h.01' }, // sourire
    meh: { label: 'État pas fou', short: 'Pas fou', color: '#c8ad7f', row: '#efe3c8', ink: '#222',
      icon: 'M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18z M8 15h8 M9 9h.01 M15 9h.01' }, // visage neutre
    bad: { label: 'État non conforme', short: 'Non conf.', color: '#d93025', row: '#f5aea8', ink: '#fff',
      icon: 'M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18z M8 16.5s1.5-2.5 4-2.5s4 2.5 4 2.5 M9 9h.01 M15 9h.01' }, // sourire inversé
    offer: { label: 'Offre envoyée', short: 'Offre', color: '#7b3fc4', row: '#e4d4f7', ink: '#fff',
      gap: true, icon: 'M20.6 13.4l-7.2 7.2a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z M8.2 8.2a1.8 1.8 0 1 1 2.6 1.6c-.6.3-.8.6-.8 1.2 M10 12.7h.01' }, // étiquette avec point d'interrogation
    firm: { label: 'Non négociable', short: 'Non négo.', color: '#8b5a2b', row: '#dbc0a4', ink: '#fff',
      icon: 'M5 11h14v10H5z M8 11V7a4 4 0 0 1 8 0v4' }, // cadenas
    expensive: { label: 'Trop cher', short: 'Trop cher', color: '#ef9a9a', row: '#fce4e4', ink: '#222',
      icon: 'M10 3.5a8.5 8.5 0 1 0 0 17a8.5 8.5 0 0 0 0-17z M12.2 9.6c-.4-.8-1.2-1.2-2.2-1.2-1.1 0-2 .6-2 1.6 0 2.3 4.4 1.1 4.4 3.4 0 1-.9 1.7-2.2 1.7-1 0-1.9-.4-2.3-1.2 M10 6.8v1.6 M10 15.1v1.6 M21 7v6 M21 16.5h.01' }, // euro
    mark: { label: 'Flag', short: 'Flag', color: '#e0529c', row: '#fde6f5', ink: '#fff', gap: true,
      icon: 'M5 21V4 M5 4h13l-3 4.5 3 4.5H5' }, // drapeau
  };
  const FLAG = 'flag:';
  const FALLBACK_LANG = 7; // Japonais, si la page ne propose pas la langue par défaut

  const rawSettings = () => Object.assign({}, DEFAULTS, GM_getValue('settings', {}));
  const saveSettings = (patch) => GM_setValue('settings', Object.assign(rawSettings(), patch));
  // Règles par défaut propres à un jeu (langues multiples + état minimum) : elles priment sur le réglage global
  const gameOfPage = () => location.pathname.split('/')[2] || '';
  const gameRules = (game) => (rawSettings().games || {})[game] || null;
  function saveGameRules(game, rules) {
    const games = Object.assign({}, rawSettings().games);
    if (rules) games[game] = rules; else delete games[game];
    saveSettings({ games });
  }
  function settings() {
    const s = rawSettings();
    const o = (s.games || {})[gameOfPage()];
    if (o) {
      if (Array.isArray(o.langs)) s.lang = o.langs.join(',');
      if (o.cond != null) s.cond = o.cond;
    }
    return s;
  }
  // Langues sous forme de liste d'identifiants / de paramètre d'URL ("2,7"), '' = toutes
  const langList = (v) => String(v || '').split(',').map(Number).filter(Boolean);
  const langStr = (v) => langList(v).join(',');

  // ---------- Filtres ----------
  // Les noms de paramètres diffèrent entre fiche produit et page vendeur.
  function pageType(path = location.pathname) {
    if (/^\/[a-z]{2}\/[^/]+\/Products\/Singles\/[^/]+\/[^/]+\/?$/.test(path)) return { type: 'product', lang: 'language', cond: 'minCondition' };
    if (/^\/[a-z]{2}\/[^/]+\/Users\/[^/]+\/Offers\/Singles(\/.*)?$/.test(path)) return { type: 'seller', lang: 'idLanguages', cond: 'condition' };
    return null;
  }

  const store = {
    get(k) { try { return sessionStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { sessionStorage.setItem(k, v); } catch (e) { /* ignoré */ } },
  };
  const markManual = () => store.set('cmf-manual', JSON.stringify({ path: location.pathname, t: Date.now() }));

  // true si l'on vient de la même page (changement de filtre, pagination) : on respecte le choix.
  function isSamePageNavigation() {
    try {
      if (document.referrer && new URL(document.referrer).pathname === location.pathname) return true;
      const m = JSON.parse(store.get('cmf-manual') || 'null');
      return !!m && m.path === location.pathname && Date.now() - m.t < 30000;
    } catch (e) { return false; }
  }

  // La page chargée par notre redirection reste une "arrivée" (son référent est pourtant la même page)
  function readOurRedirect() {
    const r = JSON.parse(store.get('cmf-redirect') || 'null');
    if (!r || r.done || r.url !== location.href || Date.now() - r.t > 15000) return null;
    store.set('cmf-redirect', JSON.stringify(Object.assign({}, r, { done: true })));
    return r;
  }

  const ourRedirect = readOurRedirect();
  const samePage = !ourRedirect && isSamePageNavigation();

  // Langue par défaut absente du filtre de la page : japonais, sinon aucun filtre de langue
  function fallbackLanguage() {
    const p = pageType();
    const s = settings();
    if (!p || !s.auto || samePage || !langStr(s.lang)) return false;
    const url = new URL(location.href);
    if (langStr(url.searchParams.get(p.lang)) !== langStr(s.lang)) return false;
    const choices = p.type === 'product'
      ? [...document.querySelectorAll('#FilterForm input[name^="language["]')].map((i) => Number(i.value))
      : [...document.querySelectorAll('select[name="idLanguages[]"] option')].map((o) => Number(o.value));
    const offered = choices.filter(Boolean); // 0 = "Toutes"
    if (!offered.length || langList(s.lang).some((l) => offered.includes(l))) return false;
    if (offered.includes(FALLBACK_LANG)) {
      url.searchParams.set(p.lang, FALLBACK_LANG);
      return redirect(url);
    }
    url.searchParams.delete(p.lang);
    return redirect(url, { noLang: true });
  }

  function redirect(url, extra) {
    // Garde-fou anti-boucle si le site retire un paramètre
    const last = JSON.parse(store.get('cmf-redirect') || 'null');
    if (last && !last.done && last.url === url.href && Date.now() - last.t < 15000) return false;
    store.set('cmf-redirect', JSON.stringify(Object.assign({ url: url.href, t: Date.now() }, extra)));
    location.replace(url.href);
    return true;
  }

  function applyDefaultsOnArrival() {
    const p = pageType();
    const s = settings();
    if (!p || !s.auto || samePage) return false;
    const url = new URL(location.href);
    let changed = false;
    const noLang = ourRedirect && ourRedirect.noLang; // ne pas remettre une langue que la page ne propose pas
    if (!noLang && langStr(s.lang) && !url.searchParams.has(p.lang)) { url.searchParams.set(p.lang, langStr(s.lang)); changed = true; }
    if (Number(s.cond) && Number(s.cond) < 7 && !url.searchParams.has(p.cond)) { url.searchParams.set(p.cond, s.cond); changed = true; }
    // Pages vendeur : plus chères d'abord par défaut
    if (p.type === 'seller' && !url.searchParams.has('sortBy')) { url.searchParams.set('sortBy', 'price_desc'); changed = true; }
    return changed && redirect(url);
  }

  if (applyDefaultsOnArrival()) return;

  // ---------- Lecture des lignes ----------
  const stripLang = (path) => path.replace(/^\/[a-z]{2}\//, '/');
  const text = (el) => (el ? el.textContent.replace(/\s+/g, ' ').trim() : '');
  const parsePrice = (s) => {
    const n = parseFloat(String(s).replace(/[^\d,.]/g, '').replace(/\./g, '').replace(',', '.'));
    return Number.isFinite(n) ? n : null;
  };

  function readRow(row) {
    const id = (row.id.match(/^(?:articleRow|stockRow)(\d+)$/) || [])[1];
    if (!id) return null;
    // Certaines offres ont une icône .color-primary devant le prix : on prend le texte du montant
    const priceEl = row.querySelector('.col-offer .price-container span.color-primary.text-nowrap') ||
      row.querySelector('.mobile-offer-container span.color-primary.text-nowrap');
    const condEl = row.querySelector('.article-condition');
    const condClass = condEl && condEl.className.match(/condition-([a-z]{2})\b/i);
    const p = pageType();
    let product = '';
    let seller = '';
    let name = '';
    if (p && p.type === 'seller') {
      seller = decodeURIComponent(location.pathname.split('/')[4] || '');
      const a = row.querySelector('a[href*="/Products/Singles/"]');
      if (a) {
        product = stripLang(new URL(a.getAttribute('href'), location.origin).pathname);
        name = text(a);
      }
    } else {
      const h1 = document.querySelector('.page-title-container h1') || document.querySelector('main h1');
      const first = h1 && [...h1.childNodes].find((n) => n.nodeType === 3 && n.textContent.trim());
      name = first ? first.textContent.replace(/\s+/g, ' ').trim() : '';
      product = stripLang(location.pathname);
      seller = text(row.querySelector('.seller-name a'));
    }
    return {
      id,
      price: priceEl ? parsePrice(priceEl.textContent) : null,
      priceText: text(priceEl),
      cond: condClass ? condClass[1].toUpperCase() : text(condEl),
      comment: text(row.querySelector('.product-comments .text-truncate')),
      seller,
      product,
      name,
    };
  }

  // ---------- Stockage des flags ----------
  const getFlag = (id) => GM_getValue(FLAG + id, null);
  const patchFlag = (id, patch) => { const f = getFlag(id); if (f) GM_setValue(FLAG + id, Object.assign({}, f, patch)); };
  const allFlags = () => GM_listValues().filter((k) => k.startsWith(FLAG)).map((k) => GM_getValue(k)).filter(Boolean);
  // Emplacements cumulables : un état + un bouton prix (offre / non négo / trop cher) + le flag simple.
  // "Demande envoyée" et "Relance" ne se cumulent qu'avec le flag. Le flag a la priorité de couleur la plus faible.
  const SLOT = { sent: 'follow', relance: 'follow', offer: 'price', firm: 'price', expensive: 'price', ok: 'state', meh: 'state', bad: 'state', mark: 'mark' };
  const SLOT_ORDER = ['follow', 'state', 'price', 'mark'];
  // Les flags posés avant le cumul n'ont qu'un champ "status"
  const statusesOf = (f) => (f ? (f.statuses || [f.status]).filter((k) => STATUS[k]) : []);
  const labelOf = (f) => statusesOf(f).map((k) => STATUS[k].label).join(' + ');
  const isRequest = (list) => list.some((k) => k === 'sent' || k === 'relance' || k === 'offer');

  function toggled(list, key) {
    if (list.includes(key)) return list.filter((k) => k !== key);
    const slot = SLOT[key];
    const kept = slot === 'mark' ? list
      : list.filter((k) => SLOT[k] === 'mark' || (slot !== 'follow' && SLOT[k] !== 'follow' && SLOT[k] !== slot));
    return kept.concat(key).sort((a, b) => SLOT_ORDER.indexOf(SLOT[a]) - SLOT_ORDER.indexOf(SLOT[b]));
  }

  function setStatuses(data, statuses) {
    const old = getFlag(data.id);
    const before = statusesOf(old);
    // Prix et état de référence conservés tant qu'on complète le même suivi (ou d'une demande à l'autre)
    const keep = !!old && (statuses.some((k) => before.includes(k)) || (isRequest(before) && isRequest(statuses)));
    const snap = keep ? old : data;
    GM_setValue(FLAG + data.id, {
      id: data.id, status: statuses[0], statuses,
      price: snap.price, priceText: snap.priceText, cond: snap.cond,
      comment: data.comment, seller: data.seller, product: data.product,
      name: data.name || (old && old.name) || '',
      createdAt: keep ? old.createdAt : Date.now(),
      updatedAt: Date.now(),
    });
  }

  function acknowledge(data) {
    const f = getFlag(data.id);
    if (f) GM_setValue(FLAG + data.id, Object.assign({}, f, { price: data.price, priceText: data.priceText, cond: data.cond, updatedAt: Date.now() }));
  }

  function diff(flag, data) {
    const out = [];
    if (flag.price != null && data.price != null && Math.abs(flag.price - data.price) > 0.001) {
      const d = data.price - flag.price;
      out.push(`Prix : ${flag.priceText} → ${data.priceText} (${d > 0 ? '+' : ''}${d.toFixed(2).replace('.', ',')} €)`);
    }
    if (flag.cond && data.cond && flag.cond !== data.cond) out.push(`État : ${flag.cond} → ${data.cond}`);
    return out;
  }

  const fmtDate = (t) => new Date(t).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' });

  // ---------- Interface ----------
  const CSS = `
    ${Object.entries(STATUS).map(([k, st]) => `.article-row[data-cmf=${k}]{background-color:${st.row}!important;box-shadow:inset 6px 0 0 ${st.color}}`).join('\n    ')}
    .article-row[data-cmf=changed]{background-color:#ffd3a1!important;box-shadow:inset 6px 0 0 #f57c00}
    .article-row[data-cmf=suspect]{box-shadow:inset 6px 0 0 #f57c00}
    .article-row[data-cmf] div:not(.cmf-side):not(.cmf-note){background-color:transparent!important}
    .cmf-lock{display:inline-flex;vertical-align:middle;margin-right:4px}
    .cmf-lock svg{width:15px;height:15px;fill:none;stroke:currentColor;stroke-width:2.4;stroke-linecap:round;stroke-linejoin:round}
    ${['offer', 'firm', 'expensive'].map((k) => [k, STATUS[k]]).concat([['changed', { row: '#ffd3a1', color: '#f57c00' }]])
      .map(([k, st]) => `.article-row[data-cmf][data-cmf-price=${k}] div.col-offer.col-offer{background-color:${st.row}!important;box-shadow:inset 0 0 0 2px ${st.color}}`).join('\n    ')}
    .article-row{position:relative}
    .article-row[data-cmf] .cmf-side,.article-row[data-cmf] .cmf-side div,.article-row .cmf-side,.article-row .cmf-side div{background-color:transparent!important;border:0!important;box-shadow:none!important}
    .article-row>.cmf-side{position:absolute;top:0;bottom:0;left:calc(100% + 16px);display:flex;align-items:center;gap:4px;width:var(--cmf-w,260px)!important;max-width:none!important;padding:0;white-space:nowrap}
    .cmf-btn{flex:0 0 auto;display:flex;align-items:center;justify-content:center;width:26px;height:26px;padding:0;border:1px solid #888;border-radius:5px;background:#fff;color:#555;cursor:pointer}
    .cmf-btn:hover{border-color:#222;color:#000}
    .cmf-btn.cmf-gap{margin-left:10px}
    .cmf-btn svg{width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:2.2;stroke-linecap:round;stroke-linejoin:round;pointer-events:none}
    .cmf-note{display:flex;align-items:center;gap:5px;min-width:0;margin-left:3px;overflow:hidden;font-size:11px;line-height:1.2;color:#666}
    .cmf-note span{white-space:normal;max-height:2.4em;overflow:hidden}
    .cmf-note.cmf-alert{color:#b35400;font-weight:600}
    .cmf-note button{flex:0 0 auto;padding:0 5px;font-size:11px;line-height:15px;border:1px solid currentColor;border-radius:3px;background:#fff;color:inherit;cursor:pointer}
    .cmf-bar button{margin-left:8px;padding:2px 9px;font-size:12px;border:1px solid #777;border-radius:4px;background:#fff;color:#222;cursor:pointer}
    .cmf-bar{width:100%;margin:0 0 8px;padding:8px 10px;border:1px solid #9bb0c9;border-radius:6px;background:#eef4fb;color:#222;font-size:13px}
    .cmf-bar .cmf-line{display:flex;flex-wrap:wrap;align-items:center;gap:6px 12px}
    .cmf-bar label{display:flex;align-items:center;gap:4px;margin:0}
    .cmf-bar button{margin-left:0}
    .cmf-bar .cmf-primary{background:#0d5fb3;border-color:#0d5fb3;color:#fff}
    .cmf-bar details{margin-top:6px}
    .cmf-bar button.cmf-only-btn{font-weight:600;border-color:${STATUS.mark.color};background:${STATUS.mark.row}}
    .cmf-bar button.cmf-only-btn[aria-pressed=true]{background:${STATUS.mark.color};color:#fff}
    .cmf-bar button.cmf-only-btn:disabled{opacity:.55;cursor:default}
    html.cmf-only .article-table,html.cmf-only .pagination,html.cmf-only #loadMoreButton{display:none!important}
    .cmf-marked:not(:empty){margin-top:8px}
    .cmf-marked p{margin:6px 0 0;font-size:11px;color:#555}
    .cmf-mrow{display:grid;grid-template-columns:minmax(160px,2fr) 40px 100px minmax(80px,2fr) minmax(120px,1.5fr) 100px minmax(0,1fr) auto;gap:8px;align-items:center;padding:6px 8px;margin-bottom:3px;border-radius:4px}
    .cmf-mrow a{font-weight:600}
    .cmf-mprice{font-weight:600;padding:2px 4px;border-radius:4px;white-space:nowrap}
    .cmf-chips{display:flex;flex-wrap:wrap;gap:3px}
    .cmf-chips span{padding:1px 6px;border-radius:9px;font-size:11px}
    .cmf-changed{color:#b34700;font-weight:600}
    ${Object.entries(STATUS).map(([k, st]) => `.cmf-mrow[data-status=${k}]{background:${st.row};box-shadow:inset 5px 0 0 ${st.color}}`).join('\n    ')}
    ${['offer', 'firm', 'expensive'].map((k) => `.cmf-mprice[data-cmf-price=${k}]{background:${STATUS[k].row};box-shadow:inset 0 0 0 2px ${STATUS[k].color}}`).join('\n    ')}
    .cmf-profile{display:inline-block;margin:8px 0;padding:7px 14px;border:1px solid ${STATUS.mark.color};border-radius:6px;background:${STATUS.mark.row};color:#222;font-weight:600}
    .cmf-fav{margin-left:12px;padding:3px 10px;border:1px solid #b58900;border-radius:5px;background:#fff;color:#7a5c00;font-size:13px;font-weight:600;vertical-align:middle;cursor:pointer}
    .cmf-fav.cmf-on{background:#ffd54a;color:#222}
    .cmf-bar .cmf-fav{margin-left:0;border-color:#b58900}
    .cmf-bar .cmf-fav.cmf-on{background:#ffd54a}
    .cmf-home{margin:16px 0;padding:0 16px;width:100%;box-sizing:border-box}
    .cmf-cols{display:flex;gap:16px;align-items:flex-start}
    .cmf-main{flex:1 1 0;min-width:0}
    .cmf-paused{flex:0 0 25%;min-width:200px;box-sizing:border-box}
    .cmf-paused .cmf-zone{background:#f6f6f6;border-color:#b9b9b9}
    .cmf-paused h2{margin:0 0 2px;font-size:20px}
    .article-row.cmf-xhide{display:none!important}
    .cmf-blockfilter{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin-top:4px;font-size:12px}.cmf-blockfilter:empty{display:none}.cmf-block-filter{font-size:12px;padding:2px 10px;border:1px solid #ccc;border-radius:4px;background:#fff;color:#333;cursor:pointer}.cmf-block-filter[aria-pressed=true]{background:#5b3fb5;border-color:#5b3fb5;color:#fff}
    .cmf-extras{display:flex;flex-wrap:wrap;align-items:center;gap:4px 14px;margin-top:4px;font-size:12px}.cmf-extras label{display:inline-flex;align-items:center;gap:4px}
    .cmf-rules{margin:8px 0;padding:4px 10px;border:1px solid #ccd5e0;border-radius:6px;background:#f7f9fc;font-size:12px}.cmf-rules summary{cursor:pointer;font-weight:600}
    .cmf-rules p{margin:6px 0;color:#666}.cmf-rule-langs{display:flex;flex-wrap:wrap;gap:4px 14px;margin-bottom:6px}.cmf-rule-lang{display:inline-flex;align-items:center;gap:4px}.cmf-rule-row{display:flex;gap:10px;align-items:center;margin-bottom:4px}
    .cmf-paused .cmf-grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:6px}
    .cmf-paused .cmf-card a{gap:6px;padding:6px 20px 6px 6px}
    .cmf-paused .cmf-card strong{display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;font-size:12px;line-height:1.25}
    .cmf-paused .cmf-grid p{grid-column:1/-1}
    .cmf-paused .cmf-card{opacity:.8}
    .cmf-paused .cmf-grid p{margin:0;font-size:12px;color:#888}
    .cmf-paused>p{margin:0 0 6px;font-size:12px;color:#777}
    .cmf-head{display:flex;flex-wrap:wrap;align-items:center;gap:8px 14px;margin-bottom:10px;font-size:13px}
    .cmf-head h2{margin:0;font-size:20px}
    .cmf-head label{display:flex;align-items:center;gap:5px;margin:0}
    .cmf-head button,.cmf-zone-title button{padding:2px 9px;font-size:12px;border:1px solid #777;border-radius:4px;background:#fff;color:#222;cursor:pointer}
    .cmf-zone-title button:disabled{opacity:.35;cursor:default}
    .cmf-status{color:#0d5fb3}
    .cmf-zone{margin-bottom:10px;padding:8px;border:1px dashed #b8c4d4;border-radius:8px}
    .cmf-zone-title{display:flex;align-items:center;gap:5px;margin-bottom:6px}
    .cmf-zone-title h3{margin:0 6px 0 0;font-size:15px}
    .cmf-zone .cmf-grid p{margin:0;font-size:12px;color:#888}
    .cmf-card em.cmf-lost{background:#555}
    .cmf-ghosts{margin-top:44px;padding-top:12px;border-top:2px dashed #b5b5b5}
    .cmf-ghosts>p{margin:0 0 6px;font-weight:600;color:#8a1c14}
    .article-row.cmf-ghost>*:not(.cmf-side){opacity:.45;filter:grayscale(.4)}
    .article-row.cmf-ghost>.cmf-side .cmf-note{color:#8a1c14;font-weight:600}
    .cmf-new-pill{display:inline-block;flex:0 0 auto;align-self:center;margin:0 4px;padding:0 5px;border-radius:8px;background:#d6336c;color:#fff;font-size:10px;font-weight:700;line-height:16px;white-space:nowrap}
    .cmf-sf{margin-top:6px;font-size:12px;color:#222}
    .cmf-sf-btn,.cmf-sf-body>p button{padding:3px 9px;font-size:12px;border:1px solid #b58900;border-radius:4px;background:#fff6cf;color:#222;cursor:pointer}
    .cmf-sf-btn:disabled,.cmf-sf-body>p button:disabled{opacity:.55;cursor:default}
    .cmf-sf-body{max-height:340px;overflow:auto;margin-top:6px}
    .cmf-sf-body p{margin:0 0 4px}
    .cmf-sf-item{display:flex;align-items:center;gap:8px;padding:3px 0;border-top:1px solid #d5dfeb}
    .cmf-sf-item img{width:28px;height:39px;object-fit:contain}
    .cmf-sf-item a{font-weight:600}
    .cmf-sf-item .cmf-sf-fill{flex:1}
    .cmf-sf-card{border-top:1px solid #d5dfeb;padding:2px 0}
    .cmf-sf-card>.cmf-sf-item{border-top:0}
    .cmf-sf-offer{display:flex;align-items:center;gap:6px;padding:1px 0 1px 36px;flex-wrap:nowrap}
    .cmf-sf-offer .cmf-sf-text{flex:0 1 260px;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    .cmf-sf-offer .cmf-sf-old{color:#777}
    .cmf-sf-offer .cmf-block-btns{display:flex;gap:2px}
    .cmf-sf-offer .cmf-btn{margin-left:0;padding:0!important;width:22px;height:24px;box-sizing:border-box;border:1px solid #777!important;background:#fff}
    .cmf-sf-offer .cmf-btn svg{width:15px;height:15px}
    .cmf-sf-offer .cmf-btn.cmf-gap{margin-left:6px}
    .cmf-cartbtn.cmf-cart{box-shadow:none;background-image:none;border-radius:4px}
    .cmf-sf-offer button.cmf-cart{width:26px;height:24px;padding:0;display:inline-flex;align-items:center;justify-content:center;background:#2e9e44;border-color:#2e9e44!important;color:#fff}
    .cmf-sf-offer .cmf-cart svg{fill:none;stroke:#fff;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
    .cmf-sf-offer .cmf-sf-note{font-size:11px;white-space:nowrap}
    main>.cmf-sf{margin:8px 0}
    .cmf-over{outline:2px solid #0d5fb3;outline-offset:1px}
    .cmf-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:8px}
    #section-nav{display:none!important}
    .cmf-wz{margin:10px 0 14px;padding:8px 10px;border:1px solid #b9a7e0;border-radius:8px;background:#f6f2ff}
    .cmf-wz-btn,.cmf-wz-go{background:#5b3fb0!important;border-color:#5b3fb0!important;color:#fff!important}
    .cmf-wz-btn.cmf-on{box-shadow:0 0 0 2px #cdbff0!important}
    .cmf-wz-stop{background:#b3261e!important;border-color:#b3261e!important;color:#fff!important}
    .cmf-card.cmf-wz-on{border-color:#5b3fb0;box-shadow:0 0 0 2px #cdbff0}
    .cmf-wz-check{position:absolute;right:7px;bottom:7px;width:16px;height:16px;margin:0;pointer-events:none}
    .cmf-home.cmf-picking .cmf-card{cursor:pointer}
    .cmf-wz-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(610px,1fr));gap:10px;align-items:start}
    .cmf-wz-tile{background:#fff;border:1px solid #ccd5e0;border-radius:8px;padding:8px 10px;min-width:0}
    .cmf-wz-rank{flex:none;width:26px;height:26px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:13px;background:#e5e9ef;color:#222;border:1px solid #9aa5b5}
    .cmf-wz-rank.cmf-first{background:#f0a928;border-color:#c98a10;color:#412402}
    .cmf-wz-seller{font-weight:700;font-size:14px;color:#0b3a6e;flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis}
    .cmf-wz button:not(.cmf-btn):not(.cmf-cart):not(.cmf-cartbtn),.cmf-sf-tiles button:not(.cmf-btn):not(.cmf-cart):not(.cmf-cartbtn),.cmf-wz select,.cmf-head select{font:inherit;font-size:12px;padding:3px 10px;border:1px solid #c3cad6;border-radius:6px;background:#fff;color:#222;box-shadow:none;background-image:none;margin-left:0;cursor:pointer;transition:background .12s,border-color .12s}
    .cmf-wz button:not(.cmf-btn):not(.cmf-cart):not(.cmf-cartbtn):hover,.cmf-sf-tiles button:not(.cmf-btn):not(.cmf-cart):not(.cmf-cartbtn):hover,.cmf-wz select:hover,.cmf-head select:hover{background:#f1f4f9;border-color:#8fa0b8}
    .cmf-wz button.cmf-wz-stop,.cmf-head button.cmf-wz-stop{background:#b3261e;border-color:#b3261e;color:#fff}
    .cmf-wz-ignore{padding:2px 8px!important;font-size:11px!important}
    .cmf-wz-more{margin-top:8px}
    .cmf-wz-line.cmf-wz-head{border-top:0;padding:0 0 4px}
    .cmf-wz-who{grid-column:1/3;display:flex;align-items:center;gap:8px;min-width:0}
    .cmf-wz-total{grid-column:3/6;justify-self:end;text-align:right;font-weight:700;font-size:13px;color:#222;white-space:nowrap}
    .cmf-wz-head .cmf-wz-allcart{width:26px;height:26px;margin:0!important;padding:0!important;justify-self:center;background:#5b3fb0;border-color:#5b3fb0;color:#fff}
    .cmf-wz-head .cmf-wz-allflag{width:22px;height:26px;margin:0!important;padding:0!important;background:#5b3fb0;border-color:#5b3fb0;color:#fff;flex:none}
    .cmf-wz-head .cmf-btn svg{width:15px;height:15px;flex:0 0 15px}
    .cmf-wz-cell7{display:flex;align-items:center;justify-content:space-between;gap:8px;min-width:0}
    .cmf-wz-filters{display:flex;flex-wrap:wrap;align-items:center;gap:4px 12px;font-size:12px;margin:0 0 8px}
    .cmf-wz-filters label{display:inline-flex;align-items:center;gap:4px;cursor:pointer}
    .cmf-head .cmf-wz-filters{flex-basis:100%;margin:0}
    .cmf-wz-line{display:grid;grid-template-columns:16px minmax(90px,1fr) 52px 44px 96px 30px auto;align-items:center;column-gap:6px;border-top:1px solid #e3e8ef;padding:2px 0}
    .cmf-wz-line>img{width:14px;height:20px;object-fit:cover;border-radius:2px;background:#e5e9ef}
    .cmf-wz-name{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px;font-weight:600;color:#222}
    .cmf-wz-cond{display:flex;justify-content:center}
    .cmf-wz-price{text-align:right;font-weight:700;font-size:14px;color:#222;white-space:nowrap}
    .cmf-wz-copy{font-size:12px;padding:2px 8px;border:1px solid #ccc;border-radius:4px;background:#fff;color:#333;cursor:pointer;white-space:nowrap}.cmf-wz-copy:hover{background:#f0f0f0}
    .cmf-photo{display:inline-flex;color:#6c757d;cursor:zoom-in;flex:none}.cmf-photo svg{width:15px;height:15px}.cmf-photo:hover{color:#0d6efd}
    .cmf-photo-pop{position:fixed;z-index:2147483647;width:290px;max-height:320px;object-fit:contain;background:#fff;border:1px solid #ccc;border-radius:6px;box-shadow:0 4px 14px rgba(0,0,0,.3);pointer-events:none}
    .cmf-wz-namecell{display:flex;align-items:center;gap:4px;min-width:0}
    .cmf-wz-addcard{padding:0 6px!important;line-height:18px;font-weight:700}
    .cmf-wz-qty{font-style:normal;font-weight:600;font-size:11px;color:#fff;background:#6b7a90;border-radius:8px;padding:0 5px;margin-right:5px}
    .cmf-sf-tiles{overflow-x:auto}
    .cmf-sf-tiles .cmf-wz-tile{min-width:600px;max-width:760px;border-color:#d9c27a}
    .cmf-wz-extra{display:flex;justify-content:flex-end;gap:2px;min-width:0;overflow:hidden}
    .cmf-wz-line .cmf-block-btns{display:flex;gap:2px;align-items:center}
    .cmf-wz-line .cmf-block-btns .cmf-btn{margin-left:0;padding:0!important;width:22px;height:26px;box-sizing:border-box}
    .cmf-wz-line .cmf-block-btns .cmf-btn svg{width:15px;height:15px;flex:0 0 15px}
    .cmf-wz-line .cmf-block-btns .cmf-btn.cmf-gap{margin-left:6px}
    .cmf-wz-line .cmf-cartbtn{margin:0;justify-self:center}
    .cmf-wz-line button.cmf-cart{width:26px;height:26px;padding:0;display:inline-flex;align-items:center;justify-content:center;background:#2e9e44;border:1px solid #2e9e44;color:#fff}
    .cmf-wz-line .cmf-cart svg{width:16px;height:16px;fill:none;stroke:#fff;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
    .cmf-wz-line .cmf-cartbtn.cmf-lock{opacity:.5;cursor:default}
    .cmf-wz-line .cmf-cartbtn.cmf-done{opacity:1;box-shadow:inset 0 0 0 2px #2e9e44}
    .cmf-wz-line .cmf-sf-note{grid-column:2/-1;font-size:11px}
    .cmf-wz-line .cmf-sf-note:empty{display:none}
    .cmf-wz-off{background:#eee}
    .cmf-wz-off .cmf-wz-lines{opacity:.4;pointer-events:none}
    .cmf-wz-off .cmf-wz-seller{color:#777}
    .cmf-card{position:relative;border:1px solid #ccd5e0;border-radius:6px;background:#fff}
    .cmf-card a{display:flex;gap:10px;padding:6px 26px 6px 6px;color:#222;text-decoration:none}
    .cmf-card a:hover{background:#eef4fb}
    .cmf-card img{flex:0 0 46px;width:46px;height:64px;object-fit:cover;border-radius:3px;background:#e5e9ef}
    .cmf-card a span{display:flex;flex-direction:column;justify-content:center;min-width:0;line-height:1.35}
    .cmf-card strong{font-size:13px}
    .cmf-card{cursor:grab}
    .cmf-card em.cmf-new{align-self:flex-start;margin-top:4px;padding:1px 8px;border-radius:10px;background:#d93025;color:#fff;font-size:11px;font-style:normal;font-weight:600}
    .cmf-card .cmf-remove{position:absolute;top:3px;right:5px;padding:0 4px;border:0;background:none;color:#999;cursor:pointer}
    .cmf-msg{display:flex;flex-direction:column;gap:6px;box-sizing:border-box;flex:none;max-width:none;overflow:auto;padding:6px 8px;background:#eef4fb;border:1px solid #9bb0c9;border-radius:6px;font-size:12px}
    .cmf-msg-cards{max-height:28vh;padding-right:66px!important}
    .cmf-msg-cards{position:relative}
    .cmf-msg-cards>.cmf-fold{position:absolute;top:2px;right:6px;z-index:1;padding:0 6px!important;font-size:11px!important;line-height:16px;opacity:.7;border-color:transparent!important;background:transparent!important}
    .cmf-msg-cards>.cmf-fold:hover{opacity:1;background:#fff!important}
    .cmf-msg-cards>.cmf-photos{order:-1}
    .cmf-msg-cards.cmf-folded>*:not(.cmf-fold):not(.cmf-photos){display:none!important}
    .cmf-msg-replies{max-height:20vh}
    .cmf-msg-cards .cmf-sf{margin-top:0}
    .cmf-msg button.cmf-photos{align-self:flex-start;flex:0 0 auto;background:#2e9e44;border-color:#2e9e44;color:#fff;font-weight:600}
    .cmf-replies,.cmf-block{display:flex;flex-wrap:wrap;align-items:center;gap:6px}
    .cmf-blocks{display:grid;grid-template-columns:repeat(auto-fill,minmax(592px,1fr));align-items:center;gap:6px}
    .cmf-blocks>.cmf-add-row{grid-column:1/-1;display:flex;gap:6px}
    .cmf-block{flex-wrap:nowrap;position:relative;min-width:0;gap:5px}
    .cmf-block>*{flex:0 0 auto}
    .cmf-block>.cmf-card-name{flex:1 1 0;width:0;min-width:40px}
    .cmf-block .cmf-block-btns{display:flex;gap:2px;align-items:center}
    .cmf-block .cmf-block-btns .cmf-btn{margin-left:0;padding:0!important;width:22px;height:26px;box-sizing:border-box}
    .cmf-block .cmf-block-btns .cmf-btn svg{width:15px;height:15px;flex:0 0 15px}
    .cmf-block .cmf-block-btns .cmf-btn.cmf-gap{margin-left:6px}
    .cmf-block .cmf-thumb{height:20px;width:auto;max-width:16px;border-radius:2px;object-fit:cover}
    .cmf-block .cmf-thumb[hidden]{display:none}
    .cmf-msg .cmf-block button.cmf-cart{width:26px;height:26px;padding:0;display:inline-flex;align-items:center;justify-content:center}
    .cmf-block .cmf-cart svg{width:16px;height:16px;fill:none;stroke:#fff;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
    .cmf-block>.cmf-cart-note:empty{display:none}
    .cmf-block>.cmf-cart-note a{pointer-events:auto}
    .cmf-block>.cmf-cart-note:not(:empty){pointer-events:none;position:absolute;left:0;top:100%;z-index:30;max-width:100%;box-sizing:border-box;padding:3px 8px;font-size:11px;background:#fff;border:1px solid #c3d0e0;border-radius:6px;box-shadow:0 2px 8px #0003;cursor:default}
    .cmf-msg button.cmf-cart{background:#2e9e44;border-color:#2e9e44;color:#fff;font-weight:600}
    .cmf-msg button.cmf-cart:disabled{opacity:.6}
    .cmf-block{padding:3px 5px;border:2px solid #c3d0e0;border-radius:6px;background:#fff}
    .cmf-block.cmf-gone{border-style:dashed;opacity:.7}
    .cmf-block.cmf-active{border-color:#0d5fb3;background:#d7e8fb}
    .cmf-msg .cmf-block button.cmf-num{font-weight:600}
    .cmf-msg .cmf-block.cmf-active button.cmf-num{background:#0d5fb3;border-color:#0d5fb3;color:#fff}
    .cmf-msg button.cmf-drop[hidden],.cmf-listed[hidden]{display:none}
    .cmf-listed-cond{flex:none;display:inline-flex;margin:0!important;pointer-events:none}.cmf-listed-cond[hidden]{display:none}
    .cmf-listed{font-weight:600;font-size:12px;color:#222;white-space:nowrap}
    .cmf-msg input{padding:3px 6px;font-size:12px;border:1px solid #999;border-radius:4px}
    .cmf-msg input.cmf-offer{width:56px;padding:3px 4px}
    .cmf-tpls{display:contents}
    .cmf-tpls button.cmf-over{outline:2px dashed #0d5fb3}
    .cmf-msg a.cmf-listing{padding:3px 6px;border-radius:4px;background:#2e9e44;color:#fff;font-weight:600;text-decoration:none}
    .cmf-msg a.cmf-listing[hidden]{display:none}
    .cmf-msg button,.cmf-modal button{padding:3px 9px;font-size:12px;border:1px solid #777;border-radius:4px;background:#fff;color:#222;cursor:pointer}
    .cmf-msg button.cmf-primary,.cmf-modal button.cmf-primary{background:#0d5fb3;border-color:#0d5fb3;color:#fff}
    .cmf-modal{position:fixed;inset:0;z-index:100001;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.45)}
    .cmf-modal>div{width:min(640px,94vw);max-height:90vh;overflow:auto;padding:16px;border-radius:8px;background:#fff;color:#222;font-size:13px}
    .cmf-tpl{margin-bottom:12px}
    .cmf-tpl>div{display:flex;gap:8px;margin-bottom:4px}
    .cmf-tpl input{flex:1;padding:4px 6px}
    .cmf-tpl textarea{width:100%;padding:6px;font-size:13px}
    .cmf-actions{display:flex;flex-wrap:wrap;justify-content:flex-end;gap:8px}
  `;

  function el(tag, props = {}, ...children) {
    const n = document.createElement(tag);
    Object.assign(n, props);
    n.append(...children);
    return n;
  }
  const button = (label, onClick, cls = '') => el('button', {
    type: 'button', className: cls, textContent: label,
    onclick: (e) => { e.preventDefault(); e.stopPropagation(); onClick(e); },
  });

  function toggleStatus(row, status) {
    const data = readRow(row);
    if (!data) return;
    const next = toggled(statusesOf(getFlag(data.id)), status);
    if (next.length) setStatuses(data, next);
    else GM_deleteValue(FLAG + data.id);
    renderAll();
  }

  function icon(path) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    const p = document.createElementNS(ns, 'path');
    p.setAttribute('d', path);
    svg.append(p);
    return svg;
  }

  function buildSide(row) {
    const buttons = Object.entries(STATUS).map(([key, st]) => {
      const b = button('', () => toggleStatus(row, key), st.gap ? 'cmf-btn cmf-gap' : 'cmf-btn');
      b.dataset.status = key;
      b.append(icon(st.icon));
      return b;
    });
    const side = el('div', { className: 'cmf-side' }, ...buttons, el('div', { className: 'cmf-note' }));
    row.append(side);
    return side;
  }

  // Les boutons vivent à droite du listing : on réserve la place si la fenêtre est étroite
  function layout() {
    const table = document.querySelector('.article-table');
    if (!table) return;
    const MIN = 406; // 9 boutons en 4 groupes + note sur deux lignes
    const width = document.documentElement.clientWidth;
    table.style.marginRight = '';
    const ghosts = document.querySelector('.cmf-ghost-table');
    let space = width - table.getBoundingClientRect().right;
    if (space < MIN) {
      table.style.marginRight = `${Math.ceil(MIN - space)}px`;
      space = width - table.getBoundingClientRect().right;
    }
    if (ghosts) ghosts.style.marginRight = table.style.marginRight;
    document.documentElement.style.setProperty('--cmf-w', `${Math.max(380, Math.floor(space) - 22)}px`);
  }

  const day = (t) => new Date(t).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' });
  function shortDiff(flag, data) {
    const out = [];
    if (flag.price != null && data.price != null && Math.abs(flag.price - data.price) > 0.001) out.push(`${flag.priceText.replace(/\s*€/, '')}→\u200b${data.priceText}`);
    if (flag.cond && data.cond && flag.cond !== data.cond) out.push(`${flag.cond}→${data.cond}`);
    return out.join(' · ');
  }

  // Flag d'une annonce disparue du même vendeur sur la même carte : possible nouvel identifiant
  function findPredecessor(data, flags, visibleIds) {
    if (!data.seller || !data.product) return null;
    return flags.find((f) => !visibleIds.has(f.id) && f.seller === data.seller && f.product === data.product &&
      ((f.comment && f.comment === data.comment) || (f.price === data.price && f.cond === data.cond))) || null;
  }

  // Petit cadenas devant le prix d'une offre non négociable
  function priceIcon(key) {
    const st = STATUS[key];
    const node = el('span', { className: 'cmf-lock', title: st.label }, icon(st.pricon || st.icon));
    node.style.color = st.color === '#ef9a9a' ? '#d9534f' : st.color;
    return node;
  }
  function markFirm(row, key) {
    row.querySelectorAll('.cmf-lock').forEach((n) => n.remove());
    if (!key) return;
    row.querySelectorAll('.col-offer .price-container span.color-primary.text-nowrap, .mobile-offer-container span.color-primary.text-nowrap').forEach((price) => {
      const lock = priceIcon(key);
      price.prepend(lock); // dans le montant : reste sur la même ligne quelle que soit la mise en page
    });
  }

  // Pastille "Nouveau" à droite du drapeau de langue (celui à côté de l'état)
  function markNew(row, fresh) {
    row.querySelectorAll('.cmf-new-pill').forEach((n) => n.remove());
    if (!fresh) return;
    const attrs = row.querySelector('.product-attributes');
    if (!attrs) return;
    const pill = el('span', { className: 'cmf-new-pill', textContent: 'Nouveau', title: 'Annonce apparue depuis ta dernière visite' });
    const flag = attrs.querySelector(':scope > span.icon');
    if (flag) flag.after(pill); else attrs.prepend(pill);
  }

  function renderRow(row, flags, visibleIds) {
    const data = readRow(row);
    if (!data) return;
    const side = row.querySelector(':scope > .cmf-side') || buildSide(row);
    const flag = getFlag(data.id);
    const changes = flag ? diff(flag, data) : [];
    const old = flag ? null : findPredecessor(data, flags, visibleIds);
    const fresh = isNewOffer(data.id);
    const sig = JSON.stringify([fresh, flag && [statusesOf(flag), flag.updatedAt], changes, data.price, data.cond, old && old.id]);
    if (side.dataset.sig === sig) return;
    side.dataset.sig = sig;
    delete row.dataset.cmf;
    delete row.dataset.cmfPrice;
    const active = statusesOf(flag);
    side.querySelectorAll('.cmf-btn').forEach((b) => {
      const key = b.dataset.status;
      const on = active.includes(key);
      b.setAttribute('aria-pressed', on);
      b.style.background = on ? STATUS[key].color : '';
      b.style.borderColor = on ? STATUS[key].color : '';
      b.style.color = on ? STATUS[key].ink : '';
      b.title = on ? `${STATUS[key].label} (cliquer pour retirer)` : STATUS[key].label;
    });
    markFirm(row, active.find((k) => SLOT[k] === 'price'));
    markNew(row, fresh);
    const note = side.querySelector('.cmf-note');
    note.replaceChildren();
    note.className = 'cmf-note';
    note.title = '';

    if (flag) {
      const changed = changes.length > 0;
      // Demande, relance et offre passent en orange si l'annonce change ; avec un état, seule la colonne prix change
      const alert = changed && isRequest(active);
      const state = active.find((k) => SLOT[k] === 'state');
      const priceKey = active.find((k) => SLOT[k] === 'price');
      row.dataset.cmf = !state && alert ? 'changed' : state || active[0];
      if (state && priceKey) row.dataset.cmfPrice = alert ? 'changed' : priceKey;
      note.title = `${labelOf(flag)}\nSuivi depuis le ${fmtDate(flag.createdAt)}\nMis à jour le ${fmtDate(flag.updatedAt)}`;
      if (changed) {
        note.classList.add('cmf-alert');
        note.title += `\n${changes.join('\n')}`;
        const ok = button('OK', () => { acknowledge(readRow(row)); renderAll(); });
        ok.title = 'Valider le changement';
        note.append(ok, el('span', { textContent: shortDiff(flag, data) }));
      } else {
        note.append(el('span', { textContent: `${active.map((k) => STATUS[k].short).join(' + ')} ${day(flag.updatedAt)}` }));
      }
    } else if (old) {
      row.dataset.cmf = 'suspect';
      note.classList.add('cmf-alert');
      note.title = `Possible annonce modifiée : ce vendeur avait une offre suivie (${labelOf(old)}, ${old.cond}, ${old.priceText}) non affichée ici.\n${diff(old, data).join('\n')}`;
      const take = button('Reprendre', () => {
        // On conserve l'ancien prix/état pour que la ligne passe en orange
        GM_setValue(FLAG + data.id, Object.assign({}, old, { id: data.id, comment: data.comment, updatedAt: Date.now() }));
        GM_deleteValue(FLAG + old.id);
        renderAll();
      });
      note.append(take, el('span', { textContent: '⚠ Annonce modifiée ?' }));
    }
  }

  // ---------- Cartes favorites ----------
  const FAV = 'fav:';
  const gameOf = (productPath) => productPath.split('/')[1] || '';
  const langPrefix = () => location.pathname.split('/')[1] || 'en';
  const favorites = () => GM_listValues().filter((k) => k.startsWith(FAV)).map((k) => GM_getValue(k)).filter(Boolean);
  // Favorites suivies : les cartes glissées dans "Ne plus suivre" restent favorites mais ne sont plus vérifiées
  const followed = () => favorites().filter((f) => !f.paused);

  function readCard() {
    const p = pageType();
    const h1 = document.querySelector('.page-title-container h1') || document.querySelector('main h1');
    if (!p || p.type !== 'product' || !h1) return null;
    const first = [...h1.childNodes].find((n) => n.nodeType === 3 && n.textContent.trim());
    const name = (first ? first.textContent : text(h1)).replace(/\s+/g, ' ').trim();
    const set = text(h1.querySelector('span:not(.cmf-fav-wrap)')).replace(/\s+-\s+[^-]+$/, '');
    const idProduct = (document.querySelector('input[name="idProduct"]') || {}).value;
    const og = document.querySelector('meta[property="og:image"]');
    const match = idProduct && [...document.querySelectorAll('.card-image img')].find((i) => i.src.split('?')[0].endsWith(`/${idProduct}.jpg`));
    const img = (match && match.src) || (og && og.content) || '';
    const path = stripLang(location.pathname).replace(/\/$/, '');
    const idMetacard = (document.querySelector('input[name="idMetacard"]') || {}).value;
    return { path, game: gameOf(path), name, set, img, idProduct, idMetacard };
  }

  // Les numéros d'annonce sont croissants : une offre au-dessus du repère est considérée comme nouvelle
  const offerIds = (root) => [...root.querySelectorAll('.article-row:not(.cmf-ghost)')]
    .map((r) => Number((r.id.match(/^(?:articleRow|stockRow)(\d+)$/) || [])[1])).filter(Boolean);
  const maxOf = (...values) => Math.max(0, ...values.filter(Number.isFinite));

  const favKey = (card) => FAV + card.path;
  const removeFavorite = (card) => { GM_deleteValue(favKey(card)); GM_deleteValue(SNAP + card.path); };
  function toggleFavorite() {
    const card = readCard();
    if (!card) return;
    if (GM_getValue(favKey(card), null)) removeFavorite(card);
    else GM_setValue(favKey(card), Object.assign({}, card, { addedAt: Date.now(), seenMaxId: maxOf(...offerIds(document)), newCount: 0 }));
    renderAll();
  }

  function favButton() {
    const b = button('', toggleFavorite, 'cmf-fav');
    return b;
  }

  // ---------- Annonces disparues ----------
  // Instantané des offres d'une favorite, comparable uniquement avec les mêmes filtres
  const SNAP = 'snap:';
  const filterSig = (url) => [...url.searchParams].filter(([k]) => k !== 'site').map(([k, v]) => `${k}=${v}`).sort().join('&');
  // Copie inerte d'une ligne : sans nos ajouts, sans identifiants, formulaires ni scripts
  function inertRow(row) {
    const copy = row.cloneNode(true);
    copy.querySelectorAll('.cmf-side,.cmf-lock,.cmf-new-pill,script,style,form,input,button,select,textarea,iframe,.actions-container').forEach((n) => n.remove());
    [copy, ...copy.querySelectorAll('*')].forEach((n) => {
      [...n.attributes].forEach((a) => {
        if (/^on|^id$|^data-cmf|^data-bs-toggle$/i.test(a.name) || /^\s*javascript:/i.test(a.value)) n.removeAttribute(a.name);
      });
    });
    return copy;
  }

  const offerMap = (root) => Object.fromEntries([...root.querySelectorAll('.article-row:not(.cmf-ghost)')].map((row) => {
    const d = readRow(row);
    return d && [d.id, { seller: d.seller, cond: d.cond, price: d.price, priceText: d.priceText, comment: d.comment, html: inertRow(row).outerHTML }];
  }).filter(Boolean));
  const isCapped = (root) => {
    const b = root.querySelector('#loadMoreButton');
    return !!b && !b.classList.contains('d-none') && b.style.display !== 'none';
  };

  // Listing tronqué : au-delà du dernier prix affiché, on ne peut pas conclure à une disparition
  function goneSince(snap, offers, capped) {
    const horizon = Math.max(...Object.values(offers).map((o) => o.price || 0));
    return Object.entries(snap.offers).filter(([id, o]) => !offers[id] && (!capped || o.price < horizon))
      .map(([id, o]) => Object.assign({ id }, o));
  }

  // Arrivée avec les filtres par défaut (repli de langue compris)
  function isDefaultArrival() {
    const s = settings();
    const q = new URL(location.href).searchParams;
    const cond = Number(s.cond) && Number(s.cond) < 7 ? String(s.cond) : '';
    return !samePage && (q.get('minCondition') || '') === cond &&
      [langStr(s.lang), String(FALLBACK_LANG), ''].includes(q.get('language') || '');
  }

  // Ce qui a changé depuis la dernière visite : affiché pendant cette visite seulement
  let visit = null; // { prevMax, gone, since }
  function trackVisit(card) {
    const key = SNAP + card.path;
    const sig = filterSig(new URL(location.href));
    const offers = offerMap(document);
    const snap = GM_getValue(key, null);
    const now = Date.now();
    if (visit) {
      // "Show more results" : les offres ajoutées complètent l'instantané
      if (snap && snap.sig === sig && Object.keys(offers).some((id) => !snap.offers[id])) {
        GM_setValue(key, Object.assign({}, snap, { offers: Object.assign({}, snap.offers, offers) }));
      }
      return;
    }
    const fav = GM_getValue(FAV + card.path, null);
    visit = { path: card.path, prevMax: (fav && fav.seenMaxId) || 0, gone: [], since: 0 };
    const same = snap && snap.sig === sig;
    if (same) {
      visit.gone = goneSince(snap, offers, isCapped(document));
      visit.since = snap.at;
      visit.gone.forEach((o) => { if (getFlag(o.id)) patchFlag(o.id, { gone: now, checkedAt: now }); });
    }
    if (same || !snap || isDefaultArrival()) { // nouveaux filtres par défaut : nouveau point de départ
      GM_setValue(key, { sig, at: now, offers });
      patchFav(card.path, { goneCount: 0 });
    }
  }

  const isNewOffer = (id) => !!visit && visit.prevMax > 0 && Number(id) > visit.prevMax;

  // Reconstitue une ligne disparue ; à défaut de copie (ancien instantané), à partir d'une ligne affichée
  function ghostRow(o) {
    let row = null;
    if (o.html) {
      const parsed = new DOMParser().parseFromString(`<div>${o.html}</div>`, 'text/html').querySelector('.article-row');
      if (parsed) row = inertRow(document.importNode(parsed, true));
    }
    if (!row) {
      const model = document.querySelector('.article-row:not(.cmf-ghost)');
      if (model) {
        row = inertRow(model);
        const write = (selector, value) => row.querySelectorAll(selector).forEach((n) => { n.textContent = value; });
        write('.seller-name a', o.seller);
        write('.article-condition', o.cond);
        write('.price-container span.color-primary.text-nowrap', o.priceText);
        write('.product-comments .text-truncate', o.comment);
        row.querySelectorAll('.article-condition').forEach((n) => { n.className = `article-condition condition-${(o.cond || '').toLowerCase()}`; });
        row.querySelectorAll('.seller-name a').forEach((n) => n.removeAttribute('href'));
      } else {
        row = el('div', { className: 'row g-0 article-row', textContent: [o.seller, o.cond, o.priceText, o.comment].filter(Boolean).join(' - ') });
      }
    }
    row.classList.add('cmf-ghost');
    const flag = getFlag(o.id);
    row.append(el('div', { className: 'cmf-side' }, el('div', { className: 'cmf-note', textContent: `Disparue${flag ? ` - ⚑ ${labelOf(flag)}` : ''}` })));
    return row;
  }

  // Répliques en transparence des annonces disparues, sous le listing
  function renderGone(card) {
    const table = document.querySelector('.article-table:not(.cmf-ghost-table)');
    if (!table) return;
    let box = document.querySelector('.cmf-ghosts');
    const visible = new Set(offerIds(document).map(String));
    const gone = visit && visit.path === card.path && GM_getValue(FAV + card.path, null) ? visit.gone.filter((o) => !visible.has(o.id)) : [];
    if (!gone.length) { if (box) box.remove(); return; }
    const sig = JSON.stringify([gone.map((o) => o.id), gone.map((o) => getFlag(o.id))]);
    if (box && box.dataset.sig === sig) return;
    if (!box) { box = el('div', { className: 'cmf-ghosts' }); table.parentElement.append(box); }
    box.dataset.sig = sig;
    box.replaceChildren(
      el('p', { textContent: `${gone.length} annonce(s) disparue(s) depuis ta dernière visite (${fmtDate(visit.since)}) : vendues, retirées ou sorties des filtres` }),
      el('div', { className: 'table article-table table-striped cmf-ghost-table' },
        el('div', { className: 'table-body' }, ...gone.slice().sort((a, b) => a.price - b.price).map(ghostRow))));
  }

  function renderProductExtras() {
    const card = readCard();
    if (!card) return;
    const h1 = document.querySelector('.page-title-container h1') || document.querySelector('main h1');
    if (!h1.querySelector('.cmf-fav')) h1.append(favButton());
    const bar = document.querySelector('.cmf-bar .cmf-line');
    if (bar && !bar.querySelector('.cmf-fav')) bar.prepend(favButton());
    const fav = GM_getValue(favKey(card), null);
    document.querySelectorAll('.cmf-fav').forEach((b) => {
      const label = fav ? '★ Dans les favoris' : '☆ Ajouter aux favoris';
      if (b.textContent !== label) b.textContent = label;
      b.classList.toggle('cmf-on', !!fav);
      b.title = fav ? 'Retirer des favoris' : 'Ajouter la carte aux favoris';
    });
    if (fav) trackVisit(card);
    renderGone(card);
    // Visite de la carte : les offres sont considérées comme vues
    if (fav) {
      const current = GM_getValue(favKey(card), fav);
      const seen = maxOf(current.seenMaxId, current.checkedMaxId, ...offerIds(document));
      if (seen !== current.seenMaxId || current.newCount || current.img !== card.img) {
        GM_setValue(favKey(card), Object.assign({}, current, card, { seenMaxId: seen, newCount: 0, capped: false }));
      }
    }
    if (card.img && GM_getValue(`img:${card.path}`, '') !== card.img) GM_setValue(`img:${card.path}`, card.img);
    // Historique des cartes consultées : sert à préremplir les messages
    const sellers = [...new Set([...document.querySelectorAll('.article-row:not(.cmf-ghost) .seller-name a')].map(text))];
    const recent = GM_getValue('recent', []);
    const entry = { path: card.path, name: card.name, sellers };
    if (JSON.stringify(recent[0]) !== JSON.stringify(entry)) {
      GM_setValue('recent', [entry, ...recent.filter((r) => r.path !== card.path)].slice(0, 30));
    }
  }

  const homeGame = () => (location.pathname.match(/^\/[a-z]{2}\/([^/]+)\/?$/) || [])[1] || '';
  const zonesOf = (game) => GM_getValue(`zones:${game}`, []);
  const saveZones = (game, zones) => GM_setValue(`zones:${game}`, zones);
  const byOrder = (a, b) => (a.order ?? 1e9) - (b.order ?? 1e9) || a.name.localeCompare(b.name, 'fr');
  const patchFav = (path, patch) => {
    const f = GM_getValue(FAV + path, null);
    if (f) GM_setValue(FAV + path, Object.assign({}, f, patch));
  };

  function addZone(game) {
    const name = (prompt('Nom de la nouvelle zone ?') || '').trim();
    if (!name) return;
    saveZones(game, zonesOf(game).concat({ id: `z${Date.now()}`, name }));
    renderAll();
  }
  function renameZone(game, zone) {
    const name = (prompt('Nouveau nom de la zone ?', zone.name) || '').trim();
    if (!name) return;
    saveZones(game, zonesOf(game).map((z) => (z.id === zone.id ? Object.assign({}, z, { name }) : z)));
    renderAll();
  }
  function deleteZone(game, zone) {
    if (!confirm(`Supprimer la zone "${zone.name}" ? Les cartes restent en favoris, dans "Sans zone".`)) return;
    saveZones(game, zonesOf(game).filter((z) => z.id !== zone.id));
    favorites().filter((f) => f.zone === zone.id).forEach((f) => patchFav(f.path, { zone: '' }));
    renderAll();
  }
  function moveZone(game, index, step) {
    const zones = zonesOf(game);
    const [z] = zones.splice(index, 1);
    zones.splice(index + step, 0, z);
    saveZones(game, zones);
    renderAll();
  }

  // Déplace une carte dans une zone, avant la carte visée ou à la fin
  function moveCard(game, path, zoneId, beforePath, paused = false) {
    if (path === beforePath) return;
    const known = new Set(zonesOf(game).map((z) => z.id));
    const list = favorites().filter((f) => f.game === game && f.path !== path && !!f.paused === paused && (known.has(f.zone) ? f.zone : '') === zoneId).sort(byOrder).map((f) => f.path);
    const at = beforePath ? list.indexOf(beforePath) : -1;
    list.splice(at < 0 ? list.length : at, 0, path);
    list.forEach((p, order) => patchFav(p, Object.assign({ zone: zoneId, order, paused }, paused && p === path ? { newCount: 0, goneCount: 0, capped: false } : {})));
    renderAll();
  }

  let dragged = '';
  function dropTarget(node, onDrop) {
    node.addEventListener('dragover', (e) => { if (dragged) { e.preventDefault(); e.stopPropagation(); node.classList.add('cmf-over'); } });
    node.addEventListener('dragleave', () => node.classList.remove('cmf-over'));
    node.addEventListener('drop', (e) => {
      if (!dragged) return;
      e.preventDefault();
      e.stopPropagation();
      node.classList.remove('cmf-over');
      const path = dragged;
      dragged = '';
      onDrop(path);
    });
  }

  function favCard(game, zoneId, f, paused = false) {
    const thumb = hoverPreview(el('img', { alt: '', loading: 'lazy', draggable: false }), () => thumb.getAttribute('src'));
    if (/^https:\/\/[a-z0-9.-]*cardmarket\.com\//.test(f.img)) thumb.src = f.img;
    const label = el('span', {}, el('strong', { textContent: f.name }));
    if (f.newCount) {
      const n = `${f.newCount}${f.capped ? '+' : ''}`;
      label.append(el('em', { className: 'cmf-new', textContent: `● ${n} nouvelle${f.newCount > 1 ? 's' : ''} offre${f.newCount > 1 ? 's' : ''}` }));
    }
    if (f.goneCount) {
      label.append(el('em', { className: 'cmf-new cmf-lost', textContent: `● ${f.goneCount} annonce${f.goneCount > 1 ? 's' : ''} disparue${f.goneCount > 1 ? 's' : ''}` }));
    }
    const link = el('a', { href: `/${langPrefix()}${f.path}`, draggable: false,
      title: [f.set, f.checkedAt ? `Vérifié le ${fmtDate(f.checkedAt)}${f.filters ? ` (${f.filters})` : ''}` : ''].filter(Boolean).join('\n') }, thumb, label);
    const remove = button('✕', () => { removeFavorite(f); renderAll(); }, 'cmf-remove');
    remove.title = 'Retirer des favoris';
    const card = el('div', { className: 'cmf-card', draggable: true }, link, remove);
    if (wizMode && !paused) {
      const on = wizSel.has(f.path);
      card.classList.toggle('cmf-wz-on', on);
      card.append(el('input', { type: 'checkbox', className: 'cmf-wz-check', checked: on, tabIndex: -1 }));
      card.addEventListener('click', (e) => {
        if (e.target.closest('.cmf-remove')) return;
        e.preventDefault();
        if (wizSel.has(f.path)) wizSel.delete(f.path); else wizSel.add(f.path);
        renderAll();
      });
    }
    card.addEventListener('dragstart', (e) => { dragged = f.path; e.dataTransfer.setData('text/plain', f.name); e.dataTransfer.effectAllowed = 'move'; });
    card.addEventListener('dragend', () => { dragged = ''; });
    dropTarget(card, (path) => moveCard(game, path, zoneId, f.path, paused));
    return card;
  }

  let homeStatus = '';

  // ---------- Wantlist "Favori" ----------
  const WANT_LIST = 'Favori';
  let wantStatus = '';
  let wantBusy = false;
  const blockedError = () => Object.assign(new Error('bloqué'), { blocked: true });
  async function cmGet(url) {
    const res = await fetch(url, { credentials: 'same-origin' });
    if (res.status === 403 || res.status === 429) throw blockedError();
    if (!res.ok) throw new Error(`erreur ${res.status}`);
    return { url: res.url, doc: new DOMParser().parseFromString(await res.text(), 'text/html') };
  }
  async function cmPost(game, action, data) {
    const res = await fetch(`/${langPrefix()}/${game}/PostGetAction/${action}`, { method: 'POST', body: new URLSearchParams(data), credentials: 'same-origin' });
    if (res.status === 403 || res.status === 429) throw blockedError();
    if (!res.ok) throw new Error(`erreur ${res.status}`);
    return res;
  }
  const tokenOf = (doc) => (doc.querySelector('input[name="__cmtkn"]') || {}).value || '';

  // Cherche, parmi les listes de la page "Wants", celle qui s'appelle "Favori"
  function findWantList(doc) {
    const idOf = (a) => (a.getAttribute('href').match(/idWantsList=(\d+)/) || [])[1];
    const links = [...doc.querySelectorAll('a[href*="idWantsList="]')];
    for (const a of links) {
      const id = idOf(a);
      let box = a;
      while (box.parentElement && new Set(links.filter((l) => box.parentElement.contains(l)).map(idOf)).size === 1) box = box.parentElement;
      const named = [...box.querySelectorAll('*')].some((n) => !n.children.length && n.textContent.trim().toLowerCase() === WANT_LIST.toLowerCase());
      if (named) return id;
    }
    return '';
  }

  // Cartes déjà dans la liste : chemin du produit -> identifiants à supprimer
  function wantedCards(doc) {
    const found = new Map();
    doc.querySelectorAll('form[action$="WantsList_DeleteWant"]').forEach((form) => {
      const idWant = (form.querySelector('[name="idWant"]') || {}).value;
      let node = form;
      let link = null;
      while (node.parentElement && !link) { node = node.parentElement; link = node.querySelector('a[href*="/Products/"]'); }
      if (!idWant || !link) return;
      const path = stripLang(link.getAttribute('href').split('?')[0]).replace(/\/$/, '');
      if (!found.has(path)) found.set(path, idWant);
    });
    return found;
  }

  async function productIds(fav) {
    if (fav.idProduct) return fav;
    const { doc } = await cmGet(`/${langPrefix()}${fav.path}`);
    const idProduct = (doc.querySelector('input[name="idProduct"]') || {}).value;
    if (!idProduct) throw new Error(`carte introuvable : ${fav.name}`);
    const patch = { idProduct, idMetacard: (doc.querySelector('input[name="idMetacard"]') || {}).value || '' };
    patchFav(fav.path, patch);
    return Object.assign({}, fav, patch);
  }

  async function syncWantlist(game) {
    if (wantBusy) return;
    wantBusy = true;
    const say = (msg) => { wantStatus = msg; renderAll(); };
    try {
      const favs = favorites().filter((f) => f.game === game);
      if (!favs.length) { say('Aucune favorite à envoyer.'); return; }
      say('Recherche de la liste...');
      const base = `/${langPrefix()}/${game}/Wants`;
      let hub = await cmGet(base);
      let id = findWantList(hub.doc);
      let created = false;
      if (!id) {
        say('Création de la liste...');
        await cmPost(game, 'WantsList_CreateWantsList', { __cmtkn: tokenOf(hub.doc), wlName: WANT_LIST });
        hub = await cmGet(base);
        id = findWantList(hub.doc);
        created = true;
        if (!id) throw new Error('liste introuvable après création');
      }
      const list = await cmGet(`${base}/${id}`);
      const token = tokenOf(list.doc);
      const existing = wantedCards(list.doc);
      const keep = new Set(favs.map((f) => f.path));
      const missing = favs.filter((f) => !existing.has(f.path));
      const extra = [...existing].filter(([path]) => !keep.has(path));
      let done = 0;
      for (const fav of missing) {
        say(`Ajout ${done + 1}/${missing.length} : ${fav.name}`);
        const card = await productIds(fav);
        await cmPost(game, 'Wantslist_AddWantByProduct', {
          __cmtkn: token, idProduct: card.idProduct, idMetacard: card.idMetacard || '', idWantsList: id,
          amount: '1', minCondition: String(settings().cond || 1), wishPrice: '', mailAlert: 'on',
          'extra[isSigned]': '0', 'extra[isFirstEd]': '0', 'extra[isAltered]': '0',
        });
        done += 1;
        await pause(400);
      }
      let removed = 0;
      for (const [, idWant] of extra) {
        say(`Retrait ${removed + 1}/${extra.length}`);
        await cmPost(game, 'WantsList_DeleteWant', { __cmtkn: token, idWantsList: id, idWant });
        removed += 1;
        await pause(400);
      }
      const parts = [created ? 'liste créée' : '', `${done} ajoutée${done > 1 ? 's' : ''}`, `${removed} retirée${removed > 1 ? 's' : ''}`, `${favs.length - missing.length} déjà présentes`].filter(Boolean);
      say(`✓ Wantlist "${WANT_LIST}" à jour (${parts.join(', ')}) `);
      wantStatus = '';
      homeStatus = `✓ Wantlist "${WANT_LIST}" à jour : ${parts.join(', ')}`;
    } catch (e) {
      wantStatus = e.blocked ? 'Bloqué par Cardmarket, réessaie plus tard' : `Échec de la mise à jour (${e.message})`;
    } finally {
      wantBusy = false;
      renderAll();
    }
  }
  // ---------- Shopping Wizard : vendeurs qui regroupent le plus de cartes cochées ----------
  const wizSel = new Set();
  let wizMode = false; // cases à cocher visibles seulement après un clic sur le bouton
  const WZ_NONE = '*sans-extra';
  const wizExtraOff = new Set(); // extras décochés (et WZ_NONE pour les annonces sans extra) : exclus
  const wizCondOff = new Set(); // états décochés : exclus
  let wiz = null; // résultats affichés (les derniers sont aussi gardés dans le stockage)
  const WZ_LAST = 'wizlast:';
  const WZ_WIDTH = 610;
  const WZ_KEEP = 6; // annonces gardées par vendeur et par carte (les moins chères)
  const money = (n) => `${n.toFixed(2).replace('.', ',')} €`;
  const wizLastAt = (game) => GM_getValue(`${WZ_LAST}at:${game}`, 0);
  const wizSig = () => (wiz ? [wiz.busy, wiz.status, wiz.min, wiz.shown, [...wizExtraOff], [...wizCondOff], [...wiz.ignored], wiz.tiles.map((t) => [t.seller, t.cards.map((c) => [(c.offer.id && statusesOf(getFlag(c.offer.id)).join('+')) || '', !!c.offer.inCart])])] : 0);

  const extraOk = (o) => {
    const ex = o.extras || [];
    return (ex.length ? ex.every((n) => !wizExtraOff.has(n)) : !wizExtraOff.has(WZ_NONE)) && !wizCondOff.has(o.cond);
  };
  const extraNames = (raw) => [...new Set([...raw.values()].flatMap((byPath) => [...byPath.values()].flatMap((e) => e.offers.flatMap((o) => o.extras || []))))].sort();
  const condNames = (raw) => [...new Set([...raw.values()].flatMap((byPath) => [...byPath.values()].flatMap((e) => e.offers.map((o) => o.cond))))].filter(Boolean).sort((a, b) => (RANK[a] || 9) - (RANK[b] || 9));
  const launchConds = () => Object.keys(RANK).filter((c) => RANK[c] <= (Number(settings().cond) || 7));

  // Cases à cocher : décocher "Reverse Holo" exclut ces annonces, décocher "EX" donne une recherche NM only
  function wizFilterBar(extras, conds, onChange) {
    const flip = (set, key) => (on) => { if (on) set.delete(key); else set.add(key); onChange(); };
    const bar = el('span', { className: 'cmf-wz-filters' }, el('b', { textContent: 'Extras :' }),
      checkbox('Sans extra', !wizExtraOff.has(WZ_NONE), flip(wizExtraOff, WZ_NONE)),
      ...extras.map((n) => checkbox(n, !wizExtraOff.has(n), flip(wizExtraOff, n))),
      el('b', { textContent: 'État :' }),
      ...conds.map((c) => checkbox(c, !wizCondOff.has(c), flip(wizCondOff, c))));
    bar.title = 'Décoche pour exclure : le classement est recalculé (au lancement, la recherche s\'adapte aussi à l\'état minimum coché)';
    return bar;
  }

  // Une tuile par vendeur : pour chaque carte, son annonce la moins chère qui passe le filtre d'extras
  function wizTiles(raw, cartHtml) {
    const tiles = [];
    raw.forEach((byPath, seller) => {
      const cards = [];
      let total = 0;
      let count = 0;
      byPath.forEach((entry) => {
        const ok = entry.offers.filter((o) => extraOk(o)); // une ligne par prix différent
        ok.forEach((o) => { o.cartHtml = cartHtml; cards.push({ path: entry.path, name: entry.name, img: entry.img, offer: o }); });
        if (ok.length) { count++; total += ok[0].price || 0; }
      });
      if (count) tiles.push({ seller, cards, count, total });
    });
    tiles.sort((a, b) => b.count - a.count || a.total - b.total || a.seller.localeCompare(b.seller));
    tiles.forEach((t, i) => { t.rank = i + 1; });
    return tiles;
  }
  const wizRefresh = () => { wiz.tiles = wizTiles(wiz.raw, wiz.cartHtml); wiz.shown = 0; };

  const plainOffer = (o) => ({ id: o.id, price: o.price, priceText: o.priceText, cond: o.cond, comment: o.comment, condHtml: o.condHtml, extraHtml: o.extraHtml, extras: o.extras, qty: o.qty, photo: o.photo, alts: o.alts, url: o.url, card: true });
  function wizSave(game, raw, cartHtml) {
    GM_setValue(WZ_LAST + game, { cartHtml, raw: [...raw].map(([seller, byPath]) => [seller, [...byPath.values()].map((e) => [e.path, e.name, e.img, e.offers.map(plainOffer)])]) });
    GM_setValue(`${WZ_LAST}at:${game}`, Date.now());
    GM_setValue('wizextras', [...new Set([...GM_getValue('wizextras', []), ...extraNames(raw)])]);
  }

  function showLastWizard(game) {
    const saved = GM_getValue(WZ_LAST + game, null);
    if (!saved || !saved.raw) return;
    const raw = new Map(saved.raw.map(([seller, entries]) => [seller, new Map(entries.map(([path, name, img, offers]) => [path, { path, name, img, offers }]))]));
    wiz = { busy: false, status: `Derniers résultats (${fmtDate(wizLastAt(game))}), sans nouvelle recherche.`, raw, cartHtml: saved.cartHtml, tiles: [], ignored: new Set(), min: 2, shown: 0 };
    wizRefresh();
    renderAll();
  }

  function startWizardMode() { wizMode = !wizMode; renderAll(); }
  function cancelWizardMode() { wizMode = false; wizSel.clear(); renderAll(); }
  function stopWizard() { if (wiz && wiz.busy) { wiz.cancelled = true; wiz.status = 'Arrêt en cours...'; renderAll(); } }

  async function runWizard(game) {
    if (wiz && wiz.busy) return;
    const cards = favorites().filter((f) => f.game === game && !f.paused && wizSel.has(f.path));
    const fail = (status) => { wiz = { busy: false, status, raw: new Map(), tiles: [], ignored: new Set(), min: 2, shown: 0 }; renderAll(); };
    if (cards.length < 2) { fail('Coche au moins 2 cartes favorites.'); return; }
    if (checking || Date.now() - GM_getValue('checkLock', 0) < 20000) { fail('Une vérification est déjà en cours, réessaie dans un instant.'); return; }
    // État minimum de la requête : le moins exigeant des états cochés, sans dépasser le réglage habituel
    const base = Number(settings().cond) || 7;
    const kept = launchConds().filter((c) => !wizCondOff.has(c)).map((c) => RANK[c]);
    const condLimit = kept.length ? Math.min(base, Math.max(...kept)) : base;
    wizMode = false;
    wiz = { busy: true, status: '', raw: new Map(), tiles: [], ignored: new Set(), min: 2, shown: 0 };
    const state = wiz;
    checking = true;
    const raw = state.raw;
    const failed = [];
    const wait = async (ms) => { for (let t = 0; t < ms && !state.cancelled; t += 200) await pause(200); };
    try {
      for (let i = 0; i < cards.length && !state.cancelled; i++) {
        GM_setValue('checkLock', Date.now());
        state.status = `Recherche ${i + 1} / ${cards.length} : ${cards[i].name}`;
        renderAll();
        if (i) await wait(3000 + Math.random() * 3000); // rythme volontairement lent
        if (state.cancelled) break;
        try {
          const { doc, url } = await fetchFiltered(cards[i], condLimit);
          doc.querySelectorAll('.article-row').forEach((row) => {
            const id = (row.id.match(/^(?:articleRow|stockRow)(\d+)$/) || [])[1];
            const seller = text(row.querySelector('.seller-name a'));
            if (!id || !seller) return;
            const d = readRow(row) || {};
            const input = row.querySelector('form [name^="idArticle["]');
            const cartHtml = cartButtonHtml(row);
            if (cartHtml && !state.cartHtml) state.cartHtml = cartHtml;
            const offer = Object.assign({ id, price: d.price, priceText: d.priceText, cond: d.cond, comment: d.comment, form: input && input.form, url: url.pathname + url.search, card: true }, listingLook(row));
            if (!raw.has(seller)) raw.set(seller, new Map());
            const mine = raw.get(seller);
            if (!mine.has(cards[i].path)) mine.set(cards[i].path, { path: cards[i].path, name: cards[i].name, img: cards[i].img, offers: [] });
            addListing(mine.get(cards[i].path).offers, offer, WZ_KEEP);
          });
        } catch (e) {
          if (e.blocked) throw e;
          failed.push(cards[i].name);
        }
      }
      if (state.cancelled) { wiz = null; homeStatus = 'Recherche arrêtée.'; }
      else {
        state.tiles = wizTiles(raw, state.cartHtml);
        state.status = `${state.tiles.filter((t) => t.count >= 2).length} vendeur(s) avec au moins 2 cartes sur ${cards.length}.${failed.length ? ` Échec : ${failed.join(', ')}.` : ''}`;
        wizSave(game, raw, state.cartHtml);
      }
    } catch (e) {
      state.tiles = wizTiles(raw, state.cartHtml);
      state.status = 'Cardmarket a bloqué la recherche : résultats partiels. Ouvre une carte, puis réessaie plus tard.';
    }
    state.busy = false;
    checking = false;
    GM_setValue('checkLock', 0);
    renderAll();
  }

  function wizTile(game, t, opts = {}) {
    const off = !opts.noIgnore && wiz.ignored.has(t.seller);
    const rank = opts.noRank ? null : el('span', { className: `cmf-wz-rank${t.rank === 1 ? ' cmf-first' : ''}`, textContent: String(t.rank), title: `Classement : n°${t.rank} (plus de cartes en commun, puis total le moins cher)` });
    const name = el('a', { className: 'cmf-wz-seller', href: `/${langPrefix()}/${game}/Users/${encodeURIComponent(t.seller)}`, target: '_blank', rel: 'noopener', textContent: t.seller, title: `${t.seller} - ${t.count} carte${t.count > 1 ? 's' : ''}` });
    const ignore = opts.noIgnore ? null : button(off ? 'Réactiver ce vendeur' : 'Ignorer ce vendeur', () => { if (off) wiz.ignored.delete(t.seller); else wiz.ignored.add(t.seller); renderAll(); }, 'cmf-wz-ignore');
    if (ignore) ignore.title = off ? 'Réactiver ce vendeur' : 'Ignorer ce vendeur (la tuile est grisée)';
    const ctls = [];
    // Une seule ligne d'en-tête, sur les mêmes colonnes que les cartes : les boutons "tout" (violets) sont au-dessus des boutons unitaires
    const allCart = button('', async () => {
      if (allCart.busy) return;
      allCart.busy = true;
      for (const ctl of ctls) { if (!ctl.locked()) { await ctl.add(); await pause(400); } }
      allCart.busy = false;
    }, 'cmf-btn cmf-wz-allcart');
    allCart.append(icon(CART_ICON));
    allCart.title = 'Tout ajouter au panier (toutes les annonces de ce vendeur)';
    const allFlag = button('', () => {
      t.cards.forEach((c) => { if (c.offer.id && !statusesOf(getFlag(c.offer.id)).length) setStatuses(offerFlagData(t.seller, c, c.offer), ['mark']); });
      renderAll();
    }, 'cmf-btn cmf-wz-allflag');
    allFlag.append(icon(STATUS.mark.icon));
    const copyBtn = button('Copier', async () => {
      const ok = await copyText(copyLines(t.cards.map((c) => ({ name: c.name, offers: [c.offer] }))));
      copyBtn.textContent = ok ? 'Copié ✓' : 'Échec';
      setTimeout(() => { copyBtn.textContent = 'Copier'; }, 1800);
    }, 'cmf-wz-copy');
    copyBtn.title = 'Copier la liste des cartes de ce vendeur : • Titre - Extras - État';
    allFlag.title = 'Tout flag : pose le flag sur les annonces de ce vendeur qui n\'ont aucun bouton coché';
    const head = el('div', { className: 'cmf-wz-line cmf-wz-head' },
      el('span', { className: 'cmf-wz-who' }, ...[rank, name].filter(Boolean)),
      el('span', { className: 'cmf-wz-total', textContent: money(t.total), title: `Total des ${t.count} cartes` }), allCart,
      el('span', { className: 'cmf-wz-cell7' }, ...[allFlag, copyBtn, ignore].filter(Boolean)));
    const lines = el('div', { className: 'cmf-wz-lines' });
    t.cards.forEach((c) => {
      const thumb = hoverPreview(el('img', { alt: '', loading: 'lazy', draggable: false }), () => thumb.getAttribute('src'));
      if (/^https:\/\/[a-z0-9.-]*cardmarket\.com\//.test(c.img || '')) thumb.src = c.img;
      const title = el('a', { className: 'cmf-wz-name', href: opts.cardUrl ? opts.cardUrl(c) : `/${langPrefix()}${c.path}`, target: '_blank', rel: 'noopener', textContent: c.name, title: c.name });
      const cond = el('span', { className: 'cmf-wz-cond' }, inertNode(c.offer.condHtml) || document.createTextNode(c.offer.cond || ''));
      const extra = el('span', { className: 'cmf-wz-extra' }, ...(c.offer.extraHtml || []).map(inertNode).filter(Boolean));
      const price = el('span', { className: 'cmf-wz-price', title: c.offer.comment || '' },
        ...(c.offer.qty > 1 ? [el('em', { className: 'cmf-wz-qty', textContent: `x${c.offer.qty}`, title: `${c.offer.qty} exemplaires à ce prix` })] : []), c.offer.priceText || '');
      const ctl = offerControls(t.seller, game, c, c.offer, true);
      ctls.push(ctl);
      const nameCell = el('span', { className: 'cmf-wz-namecell' }, title);
      const cam = photoIcon(c.offer.photo);
      if (cam) nameCell.append(cam);
      if (opts.addCard) { const add = button('+', () => opts.addCard(c.name, c.path), 'cmf-wz-addcard'); add.title = 'Ajouter cette carte au message'; nameCell.append(add); }
      lines.append(el('div', { className: 'cmf-wz-line' }, thumb, nameCell, extra, cond, price, ctl.cart, ctl.group, ctl.note));
    });
    return el('div', { className: `cmf-wz-tile${off ? ' cmf-wz-off' : ''}` }, head, lines);
  }

  function renderWizard(game) {
    if (!wiz) return null;
    const section = el('section', { className: 'cmf-wz' });
    const head = el('div', { className: 'cmf-head' }, el('h2', { textContent: 'Shopping Wizard - Dr Strange' }),
      el('span', { className: 'cmf-status', textContent: wiz.status }));
    if (wiz.busy) head.append(button('Arrêter la recherche', stopWizard, 'cmf-wz-stop'));
    else {
      const min = select({ 2: '2 cartes minimum', 3: '3 cartes minimum', 4: '4 cartes minimum', 1: 'Toutes les offres' }, wiz.min);
      min.addEventListener('change', () => { wiz.min = Number(min.value); wiz.shown = 0; renderAll(); });
      head.append(min, button('Fermer', () => { wiz = null; renderAll(); }));
    }
    section.append(head);
    if (!wiz.busy) section.append(wizFilterBar(extraNames(wiz.raw), condNames(wiz.raw), () => { wizRefresh(); renderAll(); }));
    const width = (document.querySelector('.cmf-home') || {}).clientWidth || 1200;
    const cols = Math.max(1, Math.floor(width / (WZ_WIDTH + 10)));
    const max = Math.min(24, Math.max(6, cols * 4));
    const all = wiz.tiles.filter((t) => t.count >= wiz.min);
    const limit = wiz.shown || max;
    const grid = el('div', { className: 'cmf-wz-grid' }, ...all.slice(0, limit).map((t) => wizTile(game, t)));
    if (!all.length && !wiz.busy) grid.append(el('p', { textContent: 'Aucun vendeur ne regroupe assez de cartes avec tes filtres.' }));
    section.append(grid);
    const hidden = all.length - limit;
    if (hidden > 0) {
      const step = Math.min(hidden, Math.max(3, cols * 2));
      const label = step >= hidden ? `Afficher ${hidden === 1 ? 'le dernier vendeur' : `les ${hidden} derniers vendeurs`}` : `Afficher ${step} autres vendeurs (${hidden} restants)`;
      section.append(button(label, () => { wiz.shown = limit + step; renderAll(); }, 'cmf-wz-more'));
    }
    return section;
  }

  function renderHome() {
    const game = homeGame();
    const main = document.querySelector('main');
    if (!game || !main) return;
    const everything = favorites().filter((f) => f.game === game).sort(byOrder);
    const list = everything.filter((f) => !f.paused);
    const stopped = everything.filter((f) => f.paused);
    const zones = zonesOf(game);
    const auto = settings().autoCheck;
    const sig = JSON.stringify([everything, zones, homeStatus, auto, wantStatus, wantBusy, [...wizSel], wizSig(), wizMode, [...wizExtraOff], [...wizCondOff], wizLastAt(game), rawSettings().games || {}, rulesOpen, rawSettings().lang, rawSettings().cond]);
    let box = main.querySelector('.cmf-home');
    if (box && box.dataset.sig === sig) return;
    if (!box) {
      box = el('section', { className: 'cmf-home' });
      const carousel = main.querySelector('#marketingCarousel');
      if (carousel) carousel.after(box); else main.prepend(box);
    }
    box.dataset.sig = sig;
    const head = el('div', { className: 'cmf-head' },
      el('h2', { textContent: `★ Mes cartes favorites (${list.length})` }),
      button('+ Nouvelle zone', () => addZone(game)));
    if (list.length) {
      head.append(button('↻ Vérifier les annonces', () => checkNewOffers(game, 10 * 60e3)),
        checkbox('Vérifier automatiquement (tous les jours à 9h30)', auto, (v) => { saveSettings({ autoCheck: v }); if (v) checkNewOffers(game, AUTO_DELAY); renderAll(); }),
        el('span', { className: 'cmf-status', textContent: homeStatus }));
    }
    if (list.length) {
      const busy = wiz && wiz.busy;
      const picked = [...wizSel].filter((p) => list.some((f) => f.path === p)).length;
      const wz = button('Shopping Wizard - Dr Strange', () => startWizardMode(), `cmf-wz-btn${wizMode ? ' cmf-on' : ''}`);
      wz.title = 'Choisis des cartes, puis lance la recherche des vendeurs qui en regroupent le plus (langue et état par défaut)';
      wz.disabled = !!busy;
      head.append(wz);
      if (busy) head.append(button('Arrêter la recherche', stopWizard, 'cmf-wz-stop'));
      else if (wizMode) {
        head.append(button(`Lancer la recherche (${picked})`, () => runWizard(game), 'cmf-wz-go'), button('Annuler', cancelWizardMode),
          button('Tout cocher', () => { list.forEach((f) => wizSel.add(f.path)); renderAll(); }),
          button('Tout décocher', () => { wizSel.clear(); renderAll(); }));
        head.append(wizFilterBar(GM_getValue('wizextras', []), launchConds(), renderAll));
      } else if (!wiz && wizLastAt(game)) head.append(button(`Montrer les derniers résultats (${fmtDate(wizLastAt(game))})`, () => showLastWizard(game)));
    }
    if (everything.length) {
      const want = button(`♥ Mettre à jour la wantlist "${WANT_LIST}"`, () => syncWantlist(game));
      want.disabled = wantBusy;
      want.title = 'Crée la liste de souhaits "Favori" sur Cardmarket si besoin, y ajoute les favorites manquantes et retire celles qui ne sont plus favorites';
      head.append(want, el('span', { className: 'cmf-status', textContent: wantStatus }));
    }
    box.replaceChildren(head);
    if (!everything.length) box.append(el('p', { textContent: 'Aucune favorite pour ce jeu. Utilise "☆ Ajouter aux favoris" sur la page d\'une carte.' }));
    if (!everything.length && !zones.length) return;
    const left = el('div', { className: 'cmf-main' });
    if (!list.length) left.append(el('p', { textContent: stopped.length ? 'Aucune carte suivie : glisse une carte ici depuis "Ne plus suivre".' : 'Aucune favorite pour ce jeu.' }));

    const known = new Set(zones.map((z) => z.id));
    const showLoose = !zones.length || everything.some((f) => !known.has(f.zone));
    // Mêmes zones des deux côtés : à gauche les cartes suivies, à droite celles qu'on ne suit plus
    const section = (zone, index, paused) => {
      const id = zone ? zone.id : '';
      const cards = (paused ? stopped : list).filter((f) => (known.has(f.zone) ? f.zone : '') === id);
      const title = el('div', { className: 'cmf-zone-title' }, el('h3', { textContent: `${zone ? zone.name : 'Sans zone'} (${cards.length})` }));
      if (zone && !paused) {
        const tool = (label, hint, action, disabled) => { const b = button(label, action); b.title = hint; b.disabled = !!disabled; title.append(b); };
        tool('↑', 'Monter la zone', () => moveZone(game, index, -1), index === 0);
        tool('↓', 'Descendre la zone', () => moveZone(game, index, 1), index === zones.length - 1);
        tool('✎', 'Renommer la zone', () => renameZone(game, zone));
        tool('✕', 'Supprimer la zone', () => deleteZone(game, zone));
      }
      if (wizMode && !paused && cards.length) {
        const every = cards.every((f) => wizSel.has(f.path));
        title.append(button(every ? 'Décocher la zone' : 'Cocher toute la zone', () => { cards.forEach((f) => { if (every) wizSel.delete(f.path); else wizSel.add(f.path); }); renderAll(); }, 'cmf-wz-zone'));
      }
      const grid = el('div', { className: 'cmf-grid' }, ...cards.map((f) => favCard(game, id, f, paused)));
      if (!cards.length) grid.append(el('p', { textContent: 'Glisse une carte ici.' }));
      const node = el('div', { className: 'cmf-zone' }, title, grid);
      dropTarget(node, (path) => moveCard(game, path, id, '', paused));
      return node;
    };
    zones.forEach((z, i) => left.append(section(z, i, false)));
    if (showLoose) left.append(section(null, 0, false));
    const side = el('div', { className: 'cmf-paused' },
      el('h2', { textContent: `Mes cartes favorites - Ne plus suivre (${stopped.length})` }),
      el('p', { textContent: 'Pas de vérification des nouveautés ni de recherche chez un vendeur.' }));
    zones.forEach((z, i) => side.append(section(z, i, true)));
    if (showLoose) side.append(section(null, 0, true));
    left.prepend(head); // les deux colonnes démarrent à la même hauteur
    const wizard = renderWizard(game);
    if (wizard) box.append(wizard);
    box.append(rulesZone(game));
    box.append(el('div', { className: 'cmf-cols' }, left, side));
  }

  // Règles par défaut du jeu : langues tolérées + état minimum (priment sur le réglage global)
  let rulesOpen = false;
  function rulesZone(game) {
    const own = gameRules(game);
    const g = rawSettings();
    const langs = own && Array.isArray(own.langs) ? own.langs : langList(g.lang);
    const cond = own && own.cond != null ? own.cond : Number(g.cond) || 0;
    const names = langs.map((l) => LANGS[l]).filter(Boolean).join(', ') || 'Toutes langues';
    const det = el('details', { className: 'cmf-rules' });
    det.open = rulesOpen;
    det.addEventListener('toggle', () => { rulesOpen = det.open; });
    det.append(el('summary', { textContent: `Règles par défaut - ${game} : ${names} - ${cond && cond < 7 ? `${CONDS[cond]} minimum` : 'tous états'}${own ? '' : ' (réglage global)'}` }));
    const boxes = Object.entries(LANGS).filter(([id]) => Number(id)).map(([id, label]) => {
      const c = el('input', { type: 'checkbox', checked: langs.includes(Number(id)), value: id });
      return el('label', { className: 'cmf-rule-lang' }, c, label);
    });
    const condSel = select(CONDS, cond);
    const save = () => {
      const picked = boxes.map((b) => b.firstChild).filter((c) => c.checked).map((c) => Number(c.value));
      saveGameRules(game, { langs: picked, cond: Number(condSel.value) });
      renderAll();
    };
    boxes.forEach((b) => b.firstChild.addEventListener('change', save));
    condSel.addEventListener('change', save);
    det.append(
      el('p', { textContent: 'Appliquées aux filtres à l\'arrivée sur une carte, à la vérification des nouveautés, aux recherches vendeur et au Shopping Wizard. Aucune langue cochée = toutes.' }),
      el('div', { className: 'cmf-rule-langs' }, ...boxes),
      el('div', { className: 'cmf-rule-row' }, el('label', {}, 'État minimum ', condSel),
        ...(own ? [button('Revenir au réglage global', () => { saveGameRules(game, null); renderAll(); })] : [])));
    return det;
  }

  // ---------- Nouvelles offres ----------
  // Vérification automatique : une fois par jour, à partir de 9h30 (heure locale)
  const AUTO_HOUR = 9, AUTO_MIN = 30;
  const lastAutoSlot = (now = Date.now()) => {
    const d = new Date(now);
    d.setHours(AUTO_HOUR, AUTO_MIN, 0, 0);
    if (d.getTime() > now) d.setDate(d.getDate() - 1);
    return d.getTime();
  };
  const AUTO_DELAY = 'auto';
  const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  async function fetchOffers(url) {
    const res = await fetch(url.href, { credentials: 'same-origin' });
    if (res.status === 403 || res.status === 429) throw Object.assign(new Error('bloqué'), { blocked: true });
    if (!res.ok) throw new Error(`erreur ${res.status}`);
    const doc = new DOMParser().parseFromString(await res.text(), 'text/html');
    // Page sans listing (vérification anti-robot, maintenance) : on ne conclut rien
    if (!doc.querySelector('.article-table, #FilterForm')) throw Object.assign(new Error('bloqué'), { blocked: true });
    return doc;
  }

  // Mêmes filtres que ceux appliqués à l'arrivée sur la carte, repli de langue compris
  async function fetchFiltered(f, condOverride) {
    const s = settings();
    const url = new URL(`/${langPrefix()}${f.path}`, location.origin);
    let lang = langStr(s.lang);
    if (lang) url.searchParams.set('language', lang);
    const minCond = condOverride != null ? condOverride : Number(s.cond);
    if (minCond && minCond < 7) url.searchParams.set('minCondition', minCond);
    let doc = await fetchOffers(url);
    const offered = [...doc.querySelectorAll('#FilterForm input[name^="language["]')].map((i) => Number(i.value));
    if (lang && offered.length && !langList(lang).some((l) => offered.includes(l))) {
      lang = offered.includes(FALLBACK_LANG) ? String(FALLBACK_LANG) : '';
      if (lang) url.searchParams.set('language', lang); else url.searchParams.delete('language');
      await pause(3000);
      doc = await fetchOffers(url);
    }
    return { doc, url, lang };
  }

  async function checkCard(f) {
    const { doc, url, lang } = await fetchFiltered(f);
    const ids = offerIds(doc);
    const fav = GM_getValue(FAV + f.path, null);
    if (!fav) return;
    // Premier contrôle d'une ancienne favorite : on pose seulement le repère
    const count = fav.seenMaxId ? ids.filter((id) => id > fav.seenMaxId).length : 0;
    const sig = filterSig(url);
    const snap = GM_getValue(SNAP + f.path, null);
    const offers = offerMap(doc);
    let goneCount = 0;
    // L'instantané de la dernière visite n'est pas écrasé : la fiche montrera lesquelles ont disparu
    if (snap && snap.sig === sig) goneCount = goneSince(snap, offers, isCapped(doc)).length;
    else GM_setValue(SNAP + f.path, { sig, at: Date.now(), offers, gone: [], since: Date.now() });
    patchFav(f.path, {
      newCount: count,
      goneCount,
      capped: count > 0 && !!doc.querySelector('#loadMoreButton'),
      seenMaxId: fav.seenMaxId || maxOf(...ids),
      checkedMaxId: maxOf(...ids),
      checkedAt: Date.now(),
      filters: [CONDS[url.searchParams.get('minCondition')], langList(lang).map((l) => LANGS[l]).filter(Boolean).join(' / ') || LANGS[0]].filter(Boolean).join(' '),
    });
  }

  let checking = false;
  async function checkNewOffers(game, maxAge) {
    if (checking || Date.now() - GM_getValue('checkLock', 0) < 20000) return;
    const limit = maxAge === AUTO_DELAY ? Date.now() - lastAutoSlot() : maxAge; // cartes pas vérifiées depuis le dernier 9h30
    const due = followed().filter((f) => f.game === game && Date.now() - (f.checkedAt || 0) > limit);
    if (!due.length) { homeStatus = 'Déjà vérifié récemment.'; renderAll(); return; }
    checking = true;
    try {
      for (let i = 0; i < due.length; i++) {
        GM_setValue('checkLock', Date.now());
        homeStatus = `Vérification ${i + 1} / ${due.length}...`;
        renderAll();
        if (i) await pause(3000 + Math.random() * 3000); // rythme volontairement lent
        try {
          await checkCard(due[i]);
        } catch (e) {
          if (e.blocked) throw e;
        }
      }
      homeStatus = 'Vérification terminée.';
    } catch (e) {
      homeStatus = 'Cardmarket a bloqué la vérification : ouvre une carte, puis réessaie plus tard.';
      saveSettings({ autoCheck: false });
    }
    checking = false;
    GM_setValue('checkLock', 0);
    renderAll();
  }

  // ---------- Messages types ----------
  const OUTRO = 'N\'hésitez pas à m\'indiquer les défauts que vous voyez 🙏 Merci beaucoup 😊\n\nMerci';
  const DEFAULT_TEMPLATES = [
    { title: 'Photos + NM-/NM', text: `Bonjour,\n\nJe suis potentiellement intéressé par votre {carte}\n\nAuriez-vous des photos s'il vous plait :) ?\n\nAfin de savoir si c'est plutôt un NM- ou plutôt un NM sans aucune rayure\n\n${OUTRO}` },
    { title: 'Recto / verso', text: `Bonjour,\n\nEst-ce possible d'avoir des photos recto/verso de votre {carte} svp ? :)\nJe cherche à m'assurer qu'elle ne soit pas rayée et jamais posée sur une table sans pochette.\n\n${OUTRO}` },
    { title: 'Verso rayures', text: `Bonjour,\n\nEst-ce possible d'avoir des photos du verso de votre {carte} svp ? :) Principalement le verso avec une lumière qui révèlerait les rayures au back\n\nEst-ce plutôt un NM- ou plutôt un NM sans aucune rayure ?\n\n${OUTRO}` },
    { title: 'Offre de prix', text: 'Bonjour,\n\nJe suis potentiellement intéressé par votre {carte}\nAccepteriez-vous une offre à {prix} € ? Je me permets car il y a eu quelques ventes à ce prix-là récemment sur les groupes FB\n\nMerci pour votre considération 😊' },
  ];
  const templates = () => GM_getValue('templates', DEFAULT_TEMPLATES);

  function sellerFromPage() {
    const m = location.pathname.match(/\/Account\/Messages\/([^/]+)/);
    return m ? decodeURIComponent(m[1]) : '';
  }

  const cardName = (f) => f.name || (f.product || '').replace(/\/$/, '').split('/').pop().replace(/-/g, ' ') || `Annonce ${f.id}`;

  // Cartes du vendeur : celles suivies chez lui (une par fiche), sinon la dernière consultée
    // Vérifie que les annonces marquées chez un vendeur existent encore (une fois par chargement de page,
  // une recherche par carte) ; celles qui ont disparu sont retirées des conversations et des annonces marquées
  // Miniature d'une carte : mémorisée quand on visite sa page, sinon lue une fois sur la fiche de la carte
  const imgJobs = new Map();
  let imgQueue = Promise.resolve();
  const isCmImg = (src) => /^https:\/\/[a-z0-9.-]*cardmarket\.com\//.test(src || '');
  function fetchCardImage(path) {
    if (imgJobs.has(path)) return imgJobs.get(path);
    const job = imgQueue.then(async () => {
      try {
        const res = await fetch(`/${langPrefix()}${path}`, { credentials: 'same-origin' });
        if (!res.ok) return '';
        const doc = new DOMParser().parseFromString(await res.text(), 'text/html');
        const id = (doc.querySelector('input[name="idProduct"]') || {}).value;
        const own = id && [...doc.querySelectorAll('.card-image img')].find((i) => (i.getAttribute('src') || '').split('?')[0].endsWith(`/${id}.jpg`));
        const og = doc.querySelector('meta[property="og:image"]');
        const img = (own && own.getAttribute('src')) || (og && og.content) || '';
        if (isCmImg(img)) GM_setValue(`img:${path}`, img);
        await pause(300);
        return isCmImg(img) ? img : '';
      } catch (e) { return ''; }
    });
    imgQueue = job;
    imgJobs.set(path, job);
    return job;
  }

  const VERIFY_EVERY = 15 * 60 * 1000;
  const verifiedSellers = new Set();
  async function verifySeller(seller, game) {
    const key = `${game}:${seller.toLowerCase()}`;
    if (!seller || verifiedSellers.has(key)) return;
    verifiedSellers.add(key);
    const now = Date.now();
    const onPage = new Set([...document.querySelectorAll('.article-row')].map((r) => r.id.replace(/\D/g, '')));
    const todo = allFlags().filter((f) => !f.gone && f.product && f.product.startsWith(`/${game}/`) && (f.seller || '').toLowerCase() === seller.toLowerCase());
    todo.filter((f) => onPage.has(f.id)).forEach((f) => patchFlag(f.id, { checkedAt: now }));
    const groups = new Map();
    todo.filter((f) => !onPage.has(f.id) && !(f.checkedAt && now - f.checkedAt < VERIFY_EVERY)).forEach((f) => {
      const q = baseName(cardName(f));
      if (!groups.has(q)) groups.set(q, []);
      groups.get(q).push(f);
    });
    let changed = false;
    try {
      for (const [q, list] of groups) {
        const found = new Set();
        for (let page = 1; page <= 6; page += 1) {
          const doc = await fetchSellerPage(sellerUrl(seller, game, { name: q, lang: 0, cond: 0, page }));
          const rows = sellerOffers(doc);
          rows.forEach((r) => found.add(r.id));
          if (list.every((f) => found.has(f.id)) || page >= pageCount(doc, rows.length)) break;
          await pause(300);
        }
        list.forEach((f) => {
          if (found.has(f.id)) patchFlag(f.id, { checkedAt: Date.now(), gone: null });
          else { patchFlag(f.id, { gone: Date.now(), checkedAt: Date.now() }); changed = true; }
        });
        await pause(400);
      }
    } catch (e) {
      // bloqué ou erreur : on s'arrête là pour cette page
    }
    if (changed) {
      document.querySelectorAll('.cmf-msg').forEach((n) => n.remove()); // la conversation reconstruit ses blocs sans les annonces disparues
      renderAll();
    }
  }

  // Cartes ajoutées à la main (ou via "+ Carte") dans la conversation avec ce vendeur : elles restent après un rafraîchissement
  const savedKey = (seller) => `msgcards:${location.pathname.split('/')[2]}:${seller.toLowerCase()}`;
  const savedCards = (seller) => GM_getValue(savedKey(seller), []).filter((c) => c && c.name);

  function cardSuggestions(seller) {
    const recent = GM_getValue('recent', []);
    const names = new Map(recent.concat(favorites()).map((c) => [c.path, c.name]));
    const clean = (path) => (path || '').replace(/\/$/, '');
    // Les cartes seulement "non conforme" / "trop cher" passent en dernier
    const rejected = (f) => (statusesOf(f).every((k) => k === 'bad' || k === 'expensive') ? 1 : 0);
    const mine = allFlags().filter((f) => !f.gone && f.product && (f.seller || '').toLowerCase() === seller.toLowerCase())
      .sort((a, b) => rejected(a) - rejected(b) || b.updatedAt - a.updatedAt);
    const flagged = [];
    mine.forEach((f) => {
      const path = clean(f.product);
      if (!flagged.some((c) => c.path === path)) flagged.push({ path, name: names.get(path) || cardName(f), price: f.priceText || '', cond: f.cond || '', id: f.id });
    });
    // Annonces marquées qui ne sont plus en vente : masquées, mais récupérables d'un clic
    const gone = [];
    allFlags().filter((f) => f.gone && f.product && (f.seller || '').toLowerCase() === seller.toLowerCase()).sort((a, b) => b.updatedAt - a.updatedAt).forEach((f) => {
      const path = clean(f.product);
      if (!flagged.some((c) => c.path === path) && !gone.some((c) => c.path === path)) gone.push({ path, name: names.get(path) || cardName(f), price: f.priceText || '', cond: f.cond || '', id: f.id });
    });
    const seen = recent.filter((r) => (r.sellers || []).includes(seller));
    const cards = flagged.concat(seen, recent, favorites()).filter((c) => c.name);
    const paths = new Map();
    const prices = new Map();
    const conds = new Map();
    const imgs = new Map();
    const ids = new Map(flagged.concat(gone).map((c) => [c.name, c.id]));
    gone.forEach((c) => { if (!paths.has(c.name)) paths.set(c.name, c.path); if (c.price && !prices.has(c.name)) { prices.set(c.name, c.price); if (c.cond) conds.set(c.name, c.cond); } });
    cards.forEach((c) => {
      if (!paths.has(c.name)) paths.set(c.name, c.path); // la plus probable d'abord
      if (c.price && !prices.has(c.name)) { prices.set(c.name, c.price); if (c.cond) conds.set(c.name, c.cond); }
    });
    favorites().forEach((f) => { if (f.img && f.name && !imgs.has(f.name)) imgs.set(f.name, f.img); });
    const saved = savedCards(seller);
    saved.forEach((c) => { if (c.path && !paths.has(c.name)) paths.set(c.name, c.path); });
    const shown = flagged.concat(saved.filter((c) => !flagged.some((f) => f.name === c.name || (c.path && f.path === clean(c.path)))));
    const blocks = (shown.length ? shown : seen.slice(0, 1)).map((c) => c.name);
    return { blocks: blocks.length ? blocks : [''], saved: new Set(saved.map((c) => c.name)), all: [...new Set(flagged.concat(seen, recent).map((c) => c.name))].filter(Boolean), paths, prices, conds, ids, imgs, gone };
  }

  function moveTemplate(from, to) {
    const list = templates().slice();
    if (from === to || !list[from] || !list[to]) return;
    list.splice(to, 0, list.splice(from, 1)[0]);
    GM_setValue('templates', list);
  }

  function insertTemplate(area, tpl, card, price) {
    if (area.value.trim() && area.value !== area.dataset.cmfLast && !confirm('Remplacer le message en cours ?')) return;
    const values = { carte: card.trim() || '___', prix: price.trim().replace(/\s*€$/, '') || '___', vendeur: sellerFromPage() };
    const message = tpl.text.replace(/\{(carte|prix|vendeur)\}/g, (m, k) => values[k]);
    area.value = message;
    area.dataset.cmfLast = area.value;
    area.dispatchEvent(new Event('input', { bubbles: true }));
    area.style.height = `${Math.min(area.scrollHeight + 4, window.innerHeight * 0.4)}px`;
    area.focus();
    const hole = area.value.indexOf('___');
    if (hole >= 0) area.setSelectionRange(hole, hole + 3);
    if (area.maxLength > 0 && message.length > area.maxLength) alert(`Message trop long : ${message.length} / ${area.maxLength} caractères.`);
  }

  function openEditor(onSaved) {
    if (document.querySelector('.cmf-modal')) return;
    const list = el('div');
    const addItem = (t) => {
      const title = el('input', { type: 'text', value: t.title, placeholder: 'Nom du bouton' });
      const body = el('textarea', { value: t.text, rows: 7 });
      const item = el('div', { className: 'cmf-tpl' });
      const up = button('↑', () => { if (item.previousElementSibling) item.previousElementSibling.before(item); });
      up.title = 'Monter ce message';
      const down = button('↓', () => { if (item.nextElementSibling) item.nextElementSibling.after(item); });
      down.title = 'Descendre ce message';
      item.append(el('div', {}, up, down, title, button('Supprimer', () => item.remove())), body);
      list.append(item);
    };
    templates().forEach(addItem);
    const modal = el('div', { className: 'cmf-modal' });
    const save = () => {
      const next = [...list.children].map((item) => ({ title: item.querySelector('input').value.trim() || 'Sans nom', text: item.querySelector('textarea').value }))
        .filter((t) => t.text.trim());
      GM_setValue('templates', next);
      modal.remove();
      onSaved();
    };
    modal.append(el('div', {},
      el('h3', { textContent: 'Mes messages types' }),
      el('p', { textContent: 'Variables remplacées à l\'insertion : {carte}, {prix}, {vendeur}. Les flèches changent l\'ordre des boutons.' }),
      list,
      el('div', { className: 'cmf-actions' },
        button('+ Ajouter un message', () => { addItem({ title: '', text: 'Bonjour,\n\n' }); list.lastChild.querySelector('input').focus(); }),
        button('Remettre les 4 d\'origine', () => { if (confirm('Remplacer la liste par les messages d\'origine ?')) { list.replaceChildren(); DEFAULT_TEMPLATES.forEach(addItem); } }),
        button('Annuler', () => modal.remove()),
        button('Enregistrer', save, 'cmf-primary'))));
    document.body.append(modal);
  }

  // La barre des réponses occupe toute la largeur de l'écran, quel que soit le conteneur du site
  function widenMessages() {
    const cards = document.querySelector('.cmf-msg-cards');
    const form = cards && cards.parentElement.querySelector('form');
    if (cards && form) {
      const vw = document.documentElement.clientWidth - 16;
      const base = form.getBoundingClientRect();
      const margin0 = parseFloat(cards.style.marginLeft) || 0;
      const formLeft = base.left; // le formulaire n'est pas décalé par notre marge
      const target = Math.min(vw, Math.max(base.width, 3 * 592 + 12 + 100));
      const left = Math.max(8, Math.min(formLeft + base.width / 2 - target / 2, vw + 8 - target));
      const margin = `${Math.round(left - formLeft)}px`;
      if (cards.style.width !== `${target}px`) cards.style.width = `${target}px`;
      if (cards.style.marginLeft !== margin) cards.style.marginLeft = margin;
      void margin0;
    }
    const bar = document.querySelector('.cmf-msg-replies');
    if (!bar) return;
    const width = `${document.documentElement.clientWidth - 16}px`;
    const left = bar.getBoundingClientRect().left - (parseFloat(bar.style.marginLeft) || 0);
    const margin = `${Math.round(8 - left)}px`;
    if (bar.style.width !== width) bar.style.width = width;
    if (bar.style.marginLeft !== margin) bar.style.marginLeft = margin;
  }

  // Retrouve l'annonce d'un bloc carte chez le vendeur : celle suivie, sinon la seule correspondante
  async function resolveArticle(block) {
    const name = block.card.value.trim();
    const seller = sellerFromPage();
    const game = location.pathname.split('/')[2];
    const path = block.suggestions.paths.get(name);
    const filters = path ? favFilters({ path }) : { lang: '', cond: 0 };
    const url = sellerUrl(seller, game, { name: baseName(name), lang: filters.lang, cond: 0 });
    const doc = await fetchSellerPage(url);
    let rows = [...doc.querySelectorAll('.article-row')].filter((r) => r.querySelector('form [name^="idArticle["]'));
    const link = (r) => r.querySelector('a[href*="/Products/Singles/"]');
    const pathOf = (r) => (link(r) ? stripLang(new URL(link(r).getAttribute('href'), location.origin).pathname).replace(/\/$/, '') : '');
    let row = block.articleId && rows.find((r) => r.id.replace(/\D/g, '') === block.articleId);
    if (!row) {
      rows = path ? rows.filter((r) => pathOf(r) === path.replace(/\/$/, '')) : rows.filter((r) => text(link(r)).toLowerCase().startsWith(name.toLowerCase()));
      if (rows.length !== 1) return { ok: false, count: rows.length, url };
      row = rows[0];
    }
    const d = readRow(row) || {};
    return { ok: true, row, url, id: row.id.replace(/\D/g, ''), data: Object.assign(d, { seller, product: pathOf(row), name: text(link(row)) }) };
  }

  // Ajout au panier : envoie le même formulaire que le bouton panier du site. Rien n'est envoyé sans clic.
  // Même requête que le bouton panier du site : POST AjaxAction avec idArticle et amount en JSON,
  // puis vérification dans la page du panier (true : dans le panier, false : absent, null : non vérifié)
  async function cartRequest(game, form, id) {
    const data = new FormData();
    data.set('__cmtkn', (form.querySelector('[name="__cmtkn"]') || {}).value);
    data.set('idArticle', JSON.stringify({ [id]: id }));
    data.set('amount', JSON.stringify({ [id]: '1' }));
    const res = await fetch(`/${langPrefix()}/${game}/AjaxAction/${form.getAttribute('data-ajax-action')}`, { method: 'POST', body: data, credentials: 'same-origin' });
    if (res.status === 403 || res.status === 429) throw Object.assign(new Error('bloqué'), { blocked: true });
    if (!res.ok) throw new Error(`erreur ${res.status}`);
    // La page panier est relue sans cache, avec un 2e essai : juste après l'ajout elle peut encore être périmée
    for (let attempt = 0; attempt < 3; attempt++) {
      if (attempt) await new Promise((r) => setTimeout(r, 900));
      try {
        const cart = await fetch(`/${langPrefix()}/${game}/ShoppingCart?_=${Date.now()}`, { credentials: 'same-origin', cache: 'no-store' });
        if (!cart.ok) return null;
        if (new DOMParser().parseFromString(await cart.text(), 'text/html').querySelector(`[data-article-id="${id}"]`) !== null) return true;
      } catch (e) { return null; /* non vérifié */ }
    }
    return false;
  }

  async function addToCart(block) {
    const name = block.card.value.trim();
    if (!name || block.cart.disabled) return;
    const game = location.pathname.split('/')[2];
    const note = block.cartNote;
    const say = (msg, ...links) => note.replaceChildren(msg, ...links);
    block.cart.disabled = true;
    say('Recherche de l\'annonce...');
    try {
      const found = await resolveArticle(block);
      if (!found.ok) {
        block.cart.disabled = false;
        say(found.count ? `${found.count} annonces : ` : 'Aucune annonce : ', el('a', { href: found.url.pathname + found.url.search, target: '_blank', rel: 'noopener', textContent: 'choisir à la main' }));
        return;
      }
      const form = found.row.querySelector('form [name^="idArticle["]').form;
      const cartLink = el('a', { href: `/${langPrefix()}/${game}/ShoppingCart`, target: '_blank', rel: 'noopener', textContent: 'Voir le panier' });
      const inCart = await cartRequest(game, form, found.id);
      const what = [found.data.cond, found.data.priceText].filter(Boolean).join(' ');
      if (inCart === false) {
        block.cart.disabled = false;
        say(`Envoyé mais absent du panier (${what}) : `, cartLink);
        return;
      }
      say(`${inCart ? '✓ Dans le panier' : '✓ Envoyé'} (${what}) `, cartLink);
    } catch (e) {
      block.cart.disabled = false;
      say(e.blocked ? 'Bloqué par Cardmarket, réessaie plus tard' : `Échec (${e.message})`);
    }
  }

  // Marqueurs d'état et de prix depuis un bloc carte (mêmes règles de cumul que dans le listing)
  const BLOCK_STATUS = ['sent', 'relance', 'ok', 'meh', 'bad', 'offer', 'firm', 'expensive'];
  const BLOCK_GAPS = new Set(['ok', 'offer']); // espace entre les groupes : suivi | état | prix
  const CAM_ICON = 'M3 7h4l2-2h6l2 2h4v12H3z M12 10a3.5 3.5 0 1 0 0.01 0';
  const CART_ICON = 'M2 3h3l2.4 11.5h10.6l2-8H6.2 M9 20a1 1 0 1 0 0.01 0 M17 20a1 1 0 1 0 0.01 0';
  function refreshStatus(block) {
    const on = statusesOf(block.articleId ? getFlag(block.articleId) : null);
    block.statusBtns.forEach((b) => {
      const key = b.dataset.status;
      const active = on.includes(key);
      b.setAttribute('aria-pressed', active);
      b.style.background = active ? STATUS[key].color : '';
      b.style.borderColor = active ? STATUS[key].color : '';
      b.style.color = active ? STATUS[key].ink : '';
    });
  }
  async function toggleBlockStatus(block, key) {
    if (!block.card.value.trim()) return;
    const flag = block.articleId && getFlag(block.articleId);
    let data = flag && { id: flag.id, price: flag.price, priceText: flag.priceText, cond: flag.cond, comment: flag.comment, seller: flag.seller, product: flag.product, name: flag.name };
    if (!data) {
      block.cartNote.textContent = 'Recherche de l\'annonce...';
      try {
        const found = await resolveArticle(block);
        if (!found.ok) {
          block.cartNote.replaceChildren(found.count ? `${found.count} annonces : ` : 'Aucune annonce : ', el('a', { href: found.url.pathname + found.url.search, target: '_blank', rel: 'noopener', textContent: 'marque-la depuis le listing' }));
          return;
        }
        data = found.data;
        block.articleId = found.id;
        block.cartNote.replaceChildren();
      } catch (e) {
        block.cartNote.textContent = e.blocked ? 'Bloqué par Cardmarket, réessaie plus tard' : `Échec (${e.message})`;
        return;
      }
    }
    const next = toggled(statusesOf(getFlag(data.id)), key);
    if (next.length) setStatuses(data, next);
    else GM_deleteValue(FLAG + data.id);
    refreshStatus(block);
    renderAll();
  }

  let addCard = null; // ajoute un bloc carte dans la messagerie
  function renderMessages() {
    const area = document.querySelector('textarea[name="textMessage"]');
    if (!area || !area.form) return;
    if (document.querySelector('.cmf-msg')) { widenMessages(); return; }
    verifySeller(sellerFromPage(), location.pathname.split('/')[2]);
    const suggestions = cardSuggestions(sellerFromPage());
    const cards = el('datalist', { id: 'cmf-cards' }, ...suggestions.all.map((n) => el('option', { value: n })));
    const blocks = []; // { node, card, price, num }
    let active = null;
    const line = el('div', { className: 'cmf-blocks' });
    const select = (block) => {
      active = block;
      blocks.forEach((x) => {
        x.node.classList.toggle('cmf-active', x === block);
        x.num.setAttribute('aria-pressed', x === block);
      });
    };
    const renumber = () => blocks.forEach((x, i) => {
      x.num.textContent = String(i + 1);
      x.num.title = `Carte ${i + 1} : les messages pré-rédigés utiliseront cette carte`;
      x.remove.hidden = blocks.length < 2;
    });
    const seller = sellerFromPage();
    // Garde (ou retire) le nom de la carte de ce bloc dans la liste enregistrée pour ce vendeur
    const persist = (block) => {
      const list = savedCards(seller);
      const name = block.card.value.trim();
      const at = list.findIndex((c) => c.name === block.savedName);
      const entry = { name, path: suggestions.paths.get(name) || '' };
      if (!name) { if (at >= 0) list.splice(at, 1); } else if (at >= 0) list[at] = entry; else if (!list.some((c) => c.name === name)) list.push(entry);
      block.savedName = name && list.some((c) => c.name === name) ? name : '';
      GM_setValue(savedKey(seller), list);
    };
    const addBlock = (name) => {
      const block = { suggestions, savedName: suggestions.saved.has(name) ? name : '' };
      block.num = button('', () => select(block), 'cmf-num');
      block.num.title = 'Utiliser cette carte pour les réponses';
      block.card = el('input', { type: 'text', value: name, placeholder: 'Nom de la carte', className: 'cmf-card-name' });
      block.card.setAttribute('list', 'cmf-cards');
      // Lien vers le listing de la carte ; nom saisi à la main : recherche Cardmarket
      const listing = el('a', { className: 'cmf-listing', target: '_blank', rel: 'noopener', textContent: '↗' });
      const listed = el('span', { className: 'cmf-listed' });
      const state = el('a', { className: 'cmf-listed-cond' });
      const update = () => {
        const value = block.card.value.trim();
        const path = suggestions.paths.get(value);
        const game = location.pathname.split('/')[2];
        listing.hidden = !value;
        listing.href = path ? `/${langPrefix()}${path}` : `/${langPrefix()}/${game}/Products/Search?searchString=${encodeURIComponent(value)}`;
        listing.title = path ? 'Ouvrir le listing de la carte (nouvel onglet)' : 'Chercher cette carte (nouvel onglet)';
        listed.textContent = suggestions.prices.get(value) || '';
        listed.title = 'Prix de l\'annonce suivie chez ce vendeur';
        listed.hidden = !listed.textContent;
        const cond = (listed.textContent && suggestions.conds.get(value)) || '';
        state.className = `article-condition cmf-listed-cond${cond ? ` condition-${cond.toLowerCase()}` : ''}`;
        state.replaceChildren(...(cond ? [el('span', { className: 'badge', textContent: cond })] : []));
        state.title = 'État de l\'annonce suivie chez ce vendeur';
        state.hidden = !cond;
      };
      block.card.addEventListener('input', update);
      let saveTimer = 0;
      block.card.addEventListener('input', () => { clearTimeout(saveTimer); saveTimer = setTimeout(() => { if (block.node && blocks.includes(block)) persist(block); }, 700); });
      block.card.addEventListener('change', () => { clearTimeout(saveTimer); if (blocks.includes(block)) persist(block); });
      update();
      block.price = el('input', { type: 'text', inputMode: 'decimal', placeholder: 'Offre', className: 'cmf-offer' });
      block.remove = button('✕', () => {
        block.card.value = '';
        persist(block);
        blocks.splice(blocks.indexOf(block), 1);
        block.node.remove();
        if (active === block) select(blocks[0]);
        renumber();
      }, 'cmf-drop');
      block.remove.title = 'Retirer ce bloc';
      // Entrée dans un champ ne doit pas envoyer le message
      [block.card, block.price].forEach((i) => i.addEventListener('keydown', (e) => { if (e.key === 'Enter') e.preventDefault(); }));
      block.cart = button('', () => addToCart(block), 'cmf-cart');
      block.cart.append(icon(CART_ICON));
      block.cart.title = 'Ajouter l\'annonce de ce vendeur au panier';
      block.cart.setAttribute('aria-label', 'Ajouter au panier');
      block.cartNote = el('span', { className: 'cmf-cart-note' });
      let noteTimer = 0; // le message flotte sous le bloc, puis s'efface
      new MutationObserver(() => { clearTimeout(noteTimer); if (block.cartNote.childNodes.length) noteTimer = setTimeout(() => block.cartNote.replaceChildren(), 12000); })
        .observe(block.cartNote, { childList: true });
      block.card.addEventListener('input', () => { block.cartNote.replaceChildren(); block.cart.disabled = false; });
      block.statusBtns = BLOCK_STATUS.map((key) => {
        const st = STATUS[key];
        const b = button('', () => toggleBlockStatus(block, key), BLOCK_GAPS.has(key) ? 'cmf-btn cmf-gap' : 'cmf-btn');
        b.dataset.status = key;
        b.title = st.label;
        b.append(icon(st.icon));
        return b;
      });
      const statusRow = el('div', { className: 'cmf-block-btns' }, ...block.statusBtns);
      const thumb = hoverPreview(el('img', { className: 'cmf-thumb', alt: '', draggable: false, hidden: true }), () => thumb.getAttribute('src'));
      const showThumb = (fetchIfMissing = true) => {
        const n = block.card.value.trim();
        const path = suggestions.paths.get(n);
        const src = suggestions.imgs.get(n) || (path && GM_getValue(`img:${path}`, '')) || '';
        const ok = isCmImg(src);
        if (ok) thumb.src = src; else thumb.removeAttribute('src');
        thumb.hidden = !ok;
        if (!ok && path && fetchIfMissing) fetchCardImage(path).then(() => { if (block.card.value.trim() === n) showThumb(false); });
      };
      block.card.addEventListener('input', () => showThumb());
      showThumb();
      block.card.addEventListener('input', () => { block.articleId = suggestions.ids.get(block.card.value.trim()) || ''; refreshStatus(block); });
      block.articleId = suggestions.ids.get(name) || '';
      refreshStatus(block);
      block.node = el('div', { className: 'cmf-block' }, block.remove, block.num, thumb, block.card, listing, state, listed, block.price, block.cart, statusRow, block.cartNote);
      ['focusin', 'click'].forEach((type) => block.node.addEventListener(type, (e) => { if (e.target !== block.remove) select(block); }));
      blocks.push(block);
      addRow.before(block.node);
      renumber();
      return block;
    };
    const add = button('+ Carte', () => { const block = addBlock(''); select(block); block.card.focus(); }, 'cmf-add');
    add.title = 'Ajouter un bloc carte';
    const addRow = el('div', { className: 'cmf-add-row' }, add);
    line.append(addRow);
    if (suggestions.gone.length) {
      const goneBtn = button(`↺ ${suggestions.gone.length} disparue${suggestions.gone.length > 1 ? 's' : ''}`, () => {
        suggestions.gone.forEach((c) => { const b = addBlock(c.name); b.node.classList.add('cmf-gone'); b.cart.disabled = true; b.cart.title = 'Annonce disparue : plus en vente chez ce vendeur'; });
        goneBtn.remove();
      }, 'cmf-add');
      goneBtn.title = `Marquées chez ce vendeur mais plus en vente (masquées) :\n${suggestions.gone.map((c) => c.name).join('\n')}\n\nClique pour les réafficher`;
      addRow.append(goneBtn);
    }
    suggestions.blocks.forEach(addBlock);
    select(blocks[0]);

    const buttons = el('span', { className: 'cmf-tpls' });
    let from = -1;
    const fill = () => buttons.replaceChildren(...templates().map((t, i) => {
      const b = button(t.title, () => insertTemplate(area, t, active.card.value, active.price.value));
      b.title = `${t.text}\n\n(glisser pour changer l'ordre)`;
      b.draggable = true;
      b.addEventListener('dragstart', (e) => { from = i; e.dataTransfer.setData('text/plain', t.title); e.dataTransfer.effectAllowed = 'move'; });
      b.addEventListener('dragend', () => { from = -1; });
      b.addEventListener('dragover', (e) => { if (from >= 0) { e.preventDefault(); b.classList.add('cmf-over'); } });
      b.addEventListener('dragleave', () => b.classList.remove('cmf-over'));
      b.addEventListener('drop', (e) => {
        if (from < 0) return;
        e.preventDefault();
        moveTemplate(from, i);
        from = -1;
        fill();
      });
      return b;
    }));
    fill();
    const replies = el('div', { className: 'cmf-replies' }, buttons, button('✎ Modifier / ajouter', () => openEditor(fill), 'cmf-primary'));
    area.form.before(el('div', { className: 'cmf-msg cmf-msg-cards' }, line, cards));
    area.form.after(el('div', { className: 'cmf-msg cmf-msg-replies' }, replies));
    // Replier les cartes, et laisser la conversation défiler au-dessus du bloc fixe
    const panel = document.querySelector('.cmf-msg-cards');
    const fold = button('', () => { GM_setValue('msgFolded', !GM_getValue('msgFolded', false)); applyFold(); }, 'cmf-fold');
    panel.prepend(fold);
    // La barre de saisie reste collée en bas de l'écran ; le fil se raccourcit pour ne jamais passer dessous
    const composer = area.form.closest('#MessageComposer') || area.form.parentElement;
    const thread = document.getElementById('MessageThread');
    const fit = () => {
      const h = Math.ceil(composer.getBoundingClientRect().height);
      document.body.style.paddingBottom = `${h + 12}px`;
      if (!thread) return;
      const atEnd = thread.scrollTop + thread.clientHeight >= thread.scrollHeight - 2;
      const top = thread.getBoundingClientRect().top + window.scrollY;
      const height = `${Math.max(160, Math.floor(window.innerHeight - top - h - 12))}px`;
      if (thread.style.height !== height) {
        thread.style.height = height;
        thread.style.maxHeight = 'none';
        if (atEnd) thread.scrollTop = thread.scrollHeight;
      }
    };
    const applyFold = () => {
      const folded = GM_getValue('msgFolded', false);
      panel.classList.toggle('cmf-folded', folded);
      fold.textContent = folded ? '▸ Déplier' : '▾ Replier';
      fit();
    };
    if (window.ResizeObserver) new ResizeObserver(fit).observe(composer);
    window.addEventListener('resize', fit);
    applyFold();
    widenMessages();
    addCard = (name, path) => {
      if (path) suggestions.paths.set(name, path);
      const empty = blocks.find((x) => !x.card.value.trim());
      if (empty) { empty.node.remove(); blocks.splice(blocks.indexOf(empty), 1); }
      const added = addBlock(name);
      persist(added);
      select(added);
    };
  }

  // ---------- Photos reçues dans une conversation ----------
  function receivedPhotos() {
    return [...document.querySelectorAll('.single-message:not(.is-own-message) .message-attachment')].map((box) => {
      const link = box.querySelector('a[data-modal]');
      const thumb = box.querySelector('img');
      if (!link || !thumb) return null;
      return { modal: link.getAttribute('data-modal'), thumb, name: text(box.querySelector('.message-filename')) };
    }).filter(Boolean);
  }

  // Le lien de la photo en pleine résolution n'est valable que 60 s : on le demande au dernier moment
  async function fullPhotoUrl(modal) {
    const url = new URL(modal, location.origin);
    if (url.origin !== location.origin) throw new Error('origine inattendue');
    const res = await fetch(url.href, { credentials: 'same-origin', headers: { 'X-Requested-With': 'XMLHttpRequest' } });
    if (!res.ok) throw new Error(`erreur ${res.status}`);
    const doc = new DOMParser().parseFromString(await res.text(), 'text/html');
    const a = doc.querySelector('a[href*="amazonaws.com"]');
    if (!a || !a.getAttribute('href').startsWith('https://')) throw new Error('lien introuvable');
    return a.getAttribute('href');
  }

  const loadImage = (img, src) => new Promise((resolve, reject) => {
    img.onload = resolve;
    img.onerror = () => reject(new Error('image illisible'));
    img.src = src;
  });

  function openGallery() {
    const photos = receivedPhotos();
    if (!photos.length) return;
    // L'onglet doit être ouvert directement par le clic, sinon le navigateur le bloque
    const win = window.open('', '_blank');
    if (!win) { alert('Onglet bloqué : autorise les pop-ups pour cardmarket.com.'); return; }
    const doc = win.document;
    const make = (tag, props = {}, ...children) => {
      const n = doc.createElement(tag);
      Object.assign(n, props);
      n.append(...children);
      return n;
    };
    doc.title = `Photos - ${sellerFromPage()} (${photos.length})`;
    doc.head.append(make('style', { textContent: `
      html,body{margin:0;height:100%;overflow:hidden;background:#151515;color:#eee;font:13px sans-serif}
      body{display:flex}
      nav{flex:0 0 108px;overflow-y:auto;padding:6px;box-sizing:border-box;background:#222}
      nav button{display:block;position:relative;width:100%;height:96px;margin:0 0 6px;padding:0;border:3px solid transparent;border-radius:6px;background:#000;cursor:pointer;opacity:.6}
      nav button[aria-current=true]{border-color:#3d9bff;opacity:1}
      nav img{display:block;width:100%;height:100%;object-fit:contain}
      nav span{position:absolute;left:2px;bottom:2px;padding:0 5px;border-radius:3px;background:rgba(0,0,0,.75);color:#fff;font-size:11px}
      main{flex:1;position:relative;overflow:hidden;min-width:0;cursor:zoom-in;touch-action:none}
      main.zoom{cursor:zoom-out}
      main img{position:absolute;left:0;top:0;width:100%;height:100%;object-fit:contain;user-select:none}
      main img[hidden]{display:none}
      .info{position:absolute;top:8px;left:8px;right:8px;display:flex;gap:8px;align-items:center;pointer-events:none}
      .info span,.info button{padding:5px 10px;border-radius:5px;background:rgba(0,0,0,.7);color:#eee;font:13px sans-serif}
      .info button{margin-left:auto;border:1px solid #888;cursor:pointer;pointer-events:auto}` }));
    const nav = make('nav');
    const stage = make('main');
    const label = make('span');
    const loupe = make('button', { type: 'button' });
    doc.body.append(nav, stage);

    let current = 0;
    let zoom = false;
    let point = { x: 0.5, y: 0.5 };
    // Vue ajustée : photo entière à l'écran. Loupe : pixels réels, la souris déplace la zone visible
    const place = () => {
      const { img, status } = items[current];
      const W = stage.clientWidth;
      const H = stage.clientHeight;
      if (zoom && img.naturalWidth) {
        const scale = Math.max(1, 2 * Math.min(W / img.naturalWidth, H / img.naturalHeight));
        const w = img.naturalWidth * scale;
        const h = img.naturalHeight * scale;
        const x = w <= W ? (W - w) / 2 : -point.x * (w - W);
        const y = h <= H ? (H - h) / 2 : -point.y * (h - H);
        Object.assign(img.style, { width: `${w}px`, height: `${h}px`, left: `${x}px`, top: `${y}px` });
      } else {
        img.removeAttribute('style');
      }
      stage.classList.toggle('zoom', zoom);
      label.textContent = `${current + 1} / ${items.length} - ${status}`;
      loupe.textContent = zoom ? '✕ Quitter la loupe (Échap)' : '🔍 Loupe (clic sur la photo)';
    };
    const show = (index) => {
      current = (index + items.length) % items.length;
      zoom = false;
      items.forEach((item, i) => {
        item.img.hidden = i !== current;
        item.img.removeAttribute('style');
        item.button.setAttribute('aria-current', i === current);
      });
      items[current].button.scrollIntoView({ block: 'nearest' });
      place();
    };
    const track = (e) => {
      const r = stage.getBoundingClientRect();
      // Marge de 10 % pour atteindre les bords de la carte sans viser le bord de l'écran
      const ratio = (v) => Math.min(1, Math.max(0, (v - 0.1) / 0.8));
      point = { x: ratio((e.clientX - r.left) / r.width), y: ratio((e.clientY - r.top) / r.height) };
    };

    const items = photos.map((photo, i) => {
      const img = make('img', { alt: photo.name, src: photo.thumb.src, draggable: false }); // vignette en attendant
      const button = make('button', { type: 'button', title: photo.name },
        make('img', { alt: photo.name, src: photo.thumb.src }), make('span', { textContent: `${i + 1}` }));
      button.addEventListener('click', () => show(i));
      nav.append(button);
      stage.append(img);
      return { photo, img, button, status: 'Chargement...' };
    });
    stage.append(make('div', { className: 'info' }, label, loupe));
    stage.addEventListener('click', (e) => { track(e); zoom = !zoom; place(); });
    stage.addEventListener('pointermove', (e) => { if (zoom) { track(e); place(); } });
    loupe.addEventListener('click', (e) => { e.stopPropagation(); point = { x: 0.5, y: 0.5 }; zoom = !zoom; place(); });
    doc.addEventListener('keydown', (e) => {
      const step = { ArrowUp: -1, ArrowLeft: -1, ArrowDown: 1, ArrowRight: 1 }[e.key];
      if (step) { e.preventDefault(); show(current + step); }
      if (e.key === 'Escape' && zoom) { zoom = false; place(); }
    });
    win.addEventListener('resize', place);
    show(0);

    const jobs = items.slice();
    const loadNext = async () => {
      const job = jobs.shift();
      if (!job || win.closed) return;
      const { photo, img } = job;
      for (let attempt = 1; ; attempt++) {
        try {
          await loadImage(img, await fullPhotoUrl(photo.modal));
          job.status = `${img.naturalWidth} x ${img.naturalHeight} px`;
          break;
        } catch (e) {
          if (attempt < 3) continue;
          img.onload = img.onerror = null;
          img.src = photo.thumb.src;
          job.status = `Pleine résolution indisponible (${e.message}) : utilise "Download" dans la conversation.`;
          break;
        }
      }
      if (win.closed) return;
      place();
      await loadNext();
    };
    for (let n = 0; n < 4; n++) loadNext(); // 4 chargements en parallèle
  }

  function renderPhotos() {
    const bar = document.querySelector('.cmf-msg-cards');
    if (!bar) return;
    const count = receivedPhotos().length;
    let b = bar.querySelector('.cmf-photos');
    if (!count) { if (b) b.remove(); return; }
    if (!b) {
      b = button('', openGallery, 'cmf-photos');
      bar.prepend(b); // au-dessus des blocs carte
    }
    const label = `📷 Voir les ${count} photo(s) reçue(s)`;
    if (b.textContent !== label) b.textContent = label;
  }

  // ---------- Barre en haut du listing ----------
  function goTo(lang, cond) {
    const p = pageType();
    const url = new URL(location.href);
    url.searchParams.delete('site');
    if (Number(lang)) url.searchParams.set(p.lang, lang); else url.searchParams.delete(p.lang);
    if (Number(cond)) url.searchParams.set(p.cond, cond); else url.searchParams.delete(p.cond);
    markManual();
    location.assign(url.href);
  }

  function select(options, value) {
    const s = el('select');
    Object.entries(options).forEach(([v, label]) => s.append(el('option', { value: v, textContent: label })));
    s.value = String(value);
    return s;
  }
  function checkbox(label, checked, onChange) {
    const c = el('input', { type: 'checkbox', checked });
    c.onchange = () => onChange(c.checked);
    return el('label', {}, c, label);
  }

  function exportData() {
    const zones = Object.fromEntries(GM_listValues().filter((k) => k.startsWith('zones:')).map((k) => [k.slice(6), GM_getValue(k)]));
    const data = { flags: allFlags(), favorites: favorites(), zones, templates: templates() };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const a = el('a', { href: URL.createObjectURL(blob), download: `cardmarket-suivi-${new Date().toISOString().slice(0, 10)}.json` });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  function importData() {
    const input = el('input', { type: 'file', accept: '.json' });
    input.onchange = async () => {
      try {
        const data = JSON.parse(await input.files[0].text());
        // Les anciens exports ne contenaient que la liste des flags
        const list = Array.isArray(data) ? data : data.flags || [];
        const valid = list.filter((f) => f && /^\d+$/.test(f.id) && STATUS[f.status]);
        valid.forEach((f) => {
          const cur = getFlag(f.id);
          if (!cur || cur.updatedAt < f.updatedAt) GM_setValue(FLAG + f.id, f);
        });
        const favs = (data.favorites || []).filter((f) => f && typeof f.path === 'string' && f.name);
        favs.forEach((f) => GM_setValue(favKey(f), f));
        Object.entries(data.zones || {}).forEach(([game, list2]) => {
          if (!Array.isArray(list2)) return;
          const have = zonesOf(game);
          saveZones(game, have.concat(list2.filter((z) => z && z.id && z.name && !have.some((h) => h.id === z.id))));
        });
        if (Array.isArray(data.templates) && data.templates.every((t) => t && typeof t.text === 'string') &&
          confirm('Remplacer aussi les messages types par ceux du fichier ?')) GM_setValue('templates', data.templates);
        alert(`${valid.length} flag(s) et ${favs.length} favori(s) lus.`);
        renderAll();
      } catch (e) { alert('Fichier invalide.'); }
    };
    input.click();
  }

  function buildBar() {
    if (!pageType() || document.querySelector('.cmf-bar')) return;
    const table = document.querySelector('.article-table');
    const anchor = table || document.querySelector('#table') || document.querySelector('main');
    if (!anchor) return;
    const s = settings();
    const lang = select(LANGS, s.lang);
    const cond = select(CONDS, s.cond);
    const bar = el('div', { className: 'cmf-bar' },
      el('div', { className: 'cmf-line' },
        el('label', {}, 'Langue', lang),
        el('label', {}, 'État minimum', cond),
        button('Appliquer et mémoriser', () => {
          if (gameRules(gameOfPage())) saveGameRules(gameOfPage(), { langs: Number(lang.value) ? [Number(lang.value)] : [], cond: Number(cond.value) });
          else saveSettings({ lang: Number(lang.value), cond: Number(cond.value) });
          goTo(lang.value, cond.value);
        }, 'cmf-primary'),
        button('Juste cette page', () => goTo(lang.value, cond.value)),
        button('Sans filtre', () => goTo(0, 0)),
        checkbox('Filtres auto', s.auto, (v) => saveSettings({ auto: v })),
        checkbox('Aller au listing', s.scroll, (v) => saveSettings({ scroll: v })),
        button('Exporter', exportData),
        button('Importer', importData)),
      el('div', { className: 'cmf-extras' }),
      el('div', { className: 'cmf-blockfilter' }),
      el('div', { className: 'cmf-missing' }));
    if (table) table.before(bar); else anchor.prepend(bar);
    if (s.scroll && !samePage) {
      const scroll = () => bar.scrollIntoView({ block: 'start' });
      scroll();
      window.addEventListener('load', scroll, { once: true });
    }
  }

  function renderMissing(flags, visibleIds) {
    const box = document.querySelector('.cmf-missing');
    const p = pageType();
    if (!box || !p || p.type !== 'product') return;
    const product = stripLang(location.pathname);
    const missing = flags.filter((f) => f.product === product && !visibleIds.has(f.id));
    const sig = JSON.stringify(missing.map((f) => [f.id, f.updatedAt]));
    if (box.dataset.sig === sig) return;
    box.dataset.sig = sig;
    box.replaceChildren();
    if (!missing.length) return;
    const details = el('details', {}, el('summary', { textContent: `⚠ ${missing.length} offre(s) suivie(s) non affichée(s) : filtres, "Show more results", vendue ou modifiée` }));
    missing.forEach((f) => {
      const line = el('div', {}, `${f.seller} - ${f.cond} - ${f.priceText} - ${labelOf(f)} (${fmtDate(f.updatedAt)})`);
      line.append(button('Retirer', () => { GM_deleteValue(FLAG + f.id); renderAll(); }));
      details.append(line);
    });
    box.append(details);
  }

  // ---------- Annonces marquées d'un vendeur ----------
  // La liste vient des flags enregistrés : elle ignore les filtres et la pagination du site
  let showMarked = location.hash === '#cmf-marked';
  const profileSeller = () => decodeURIComponent((location.pathname.match(/^\/[a-z]{2}\/[^/]+\/Users\/([^/]+)/) || [])[1] || '');
  function sellerFlags(flags) {
    const seller = profileSeller().toLowerCase();
    const game = location.pathname.split('/')[2];
    return flags.filter((f) => !f.gone && (f.seller || '').toLowerCase() === seller && (!f.product || f.product.startsWith(`/${game}/`)))
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }

  function markedRow(f, names, row) {
    const list = statusesOf(f);
    const state = list.find((k) => SLOT[k] === 'state');
    const priceKey = list.find((k) => SLOT[k] === 'price');
    const data = row && readRow(row);
    const changes = data ? diff(f, data) : [];
    const name = names.get((f.product || '').replace(/\/$/, '')) || cardName(f);
    const title = f.product ? el('a', { href: `/${langPrefix()}${f.product}`, target: '_blank', rel: 'noopener', textContent: name }) : el('span', { textContent: name });
    const price = el('span', { className: 'cmf-mprice' }, f.priceText);
    const pk = list.find((k) => SLOT[k] === 'price');
    if (pk) price.prepend(priceIcon(pk));
    if (state && priceKey) price.dataset.cmfPrice = priceKey;
    const chips = el('span', { className: 'cmf-chips' }, ...list.map((k) => {
      const chip = el('span', { textContent: STATUS[k].short });
      chip.style.background = STATUS[k].color;
      chip.style.color = STATUS[k].ink;
      return chip;
    }));
    const where = changes.length ? `⚠ ${shortDiff(f, data)}` : row ? 'sur cette page' : '';
    const here = el('span', { className: changes.length ? 'cmf-where cmf-changed' : 'cmf-where', textContent: where, title: changes.join('\n') });
    const remove = button('Retirer', () => { GM_deleteValue(FLAG + f.id); renderAll(); });
    remove.title = 'Supprimer les marqueurs de cette annonce';
    const line = el('div', { className: 'cmf-mrow' }, title, el('span', { textContent: f.cond }), price,
      el('span', { textContent: f.comment || '' }), chips, el('span', { textContent: fmtDate(f.updatedAt) }), here, remove);
    line.dataset.id = f.id;
    line.dataset.status = state || list[0];
    return line;
  }

  // Annonces marquées : même tuile que le Shopping Wizard (miniature, extras, état, prix, flags, panier, photo vendeur)
  function markedTile(mine, names, rows) {
    const game = location.pathname.split('/')[2];
    const seller = profileSeller();
    const cards = mine.map((f) => {
      const path = (f.product || '').replace(/\/$/, '');
      const name = names.get(path) || cardName(f);
      const row = rows.get(f.id);
      const d = (row && readRow(row)) || {};
      const input = row && row.querySelector('form [name^="idArticle["]');
      const offer = Object.assign({
        id: f.id, price: d.price != null ? d.price : f.price, priceText: d.priceText || f.priceText, cond: d.cond || f.cond, comment: d.comment || f.comment || '',
        form: input && input.form, url: ((u) => u.pathname + u.search)(sellerUrl(seller, game, { name: baseName(name), lang: 0, cond: 0 })),
      }, row ? Object.assign(listingLook(row), { cartHtml: cartButtonHtml(row) }) : {});
      return { path, name, img: GM_getValue(`img:${path}`, ''), offer };
    });
    const total = cards.reduce((n, c) => n + (c.offer.price || 0), 0);
    return el('div', { className: 'cmf-wz-grid cmf-marked-tile' }, wizTile(game, { seller, cards, count: cards.length, total, rank: 0 }, { noRank: true, noIgnore: true }));
  }

  function renderMarked(flags) {
    const bar = document.querySelector('.cmf-bar');
    const p = pageType();
    if (!bar || !p || p.type !== 'seller') return;
    const mine = sellerFlags(flags);
    if (mine.length) verifySeller(profileSeller(), location.pathname.split('/')[2]);
    if (!mine.length) showMarked = false;
    let toggle = bar.querySelector('.cmf-only-btn');
    if (!toggle) {
      toggle = button('', () => { showMarked = !showMarked; renderAll(); }, 'cmf-only-btn');
      bar.querySelector('.cmf-line').prepend(toggle);
      bar.append(el('div', { className: 'cmf-marked' }));
    }
    const label = showMarked ? '✕ Revenir au listing complet' : mine.length ? `⚑ Mes annonces marquées (${mine.length})` : '⚑ Aucune annonce marquée';
    if (toggle.textContent !== label) toggle.textContent = label;
    toggle.disabled = !mine.length;
    toggle.setAttribute('aria-pressed', showMarked);
    document.documentElement.classList.toggle('cmf-only', showMarked);
    const box = bar.querySelector('.cmf-marked');
    const rows = new Map([...document.querySelectorAll('.article-row')].map((r) => [r.id.replace(/\D/g, ''), r]));
    const sig = showMarked ? JSON.stringify(mine.map((f) => {
      const data = rows.has(f.id) && readRow(rows.get(f.id));
      return [f.id, f.updatedAt, data && [data.price, data.cond]];
    })) : '';
    if (box.dataset.sig === sig) return;
    box.dataset.sig = sig;
    box.replaceChildren();
    if (!showMarked) return;
    const names = new Map(GM_getValue('recent', []).concat(favorites()).map((c) => [c.path.replace(/\/$/, ''), c.name]));
    box.append(markedTile(mine, names, rows),
      el('p', { textContent: 'Prix et état : ceux enregistrés au moment du marquage. La liste inclut les annonces masquées par les filtres ou sur une autre page ; celles qui ont disparu du catalogue du vendeur en sont retirées.' }));
  }

  // Page de profil du vendeur : accès direct à ses annonces marquées
  function renderProfileLink(flags) {
    if (!/^\/[a-z]{2}\/[^/]+\/Users\/[^/]+\/?$/.test(location.pathname)) return;
    const main = document.querySelector('main');
    if (!main) return;
    const count = sellerFlags(flags).length;
    let link = main.querySelector('.cmf-profile');
    if (!count) { if (link) link.remove(); return; }
    if (!link) {
      link = el('a', { className: 'cmf-profile', href: `${location.pathname.replace(/\/$/, '')}/Offers/Singles#cmf-marked` });
      main.prepend(link);
    }
    const label = `⚑ Voir mes annonces marquées chez ce vendeur (${count})`;
    if (link.textContent !== label) link.textContent = label;
  }

  // ---------- Cartes favorites proposées par un vendeur ----------
  // Uniquement sur demande, en un minimum de requêtes : catalogue entier s'il est petit, sinon recherche par mot commun
  const SELLER_FAV = 'sellerfav:';
  const SELLER_CACHE = 3600e3;
  const search = { open: false, running: false, status: '' };
  const gameHere = () => location.pathname.split('/')[2] || '';
  const baseName = (name) => name.replace(/\s*[([].*$/, '').trim() || name;

  // Langue et état minimum : ceux avec lesquels la favorite a été vue, sinon les réglages
  function favFilters(f) {
    const snap = GM_getValue(SNAP + f.path, null);
    const s = settings();
    const q = new URLSearchParams(snap ? snap.sig : `language=${langStr(s.lang)}&minCondition=${s.cond}`);
    return { lang: langStr(q.get('language')), cond: Number(q.get('minCondition')) || 0 };
  }

  function sellerUrl(seller, game, query) {
    const url = new URL(`/${langPrefix()}/${game}/Users/${encodeURIComponent(seller)}/Offers/Singles`, location.origin);
    if (query.name) url.searchParams.set('name', query.name);
    if (query.lang) url.searchParams.set('idLanguages', query.lang); // plusieurs langues : "2,7"
    if (query.cond) url.searchParams.set('condition', query.cond);
    if (query.page > 1) url.searchParams.set('site', query.page);
    return url;
  }

  async function fetchSellerPage(url) {
    const res = await fetch(url.href, { credentials: 'same-origin' });
    if (res.status === 403 || res.status === 429) throw Object.assign(new Error('bloqué'), { blocked: true });
    if (!res.ok) throw new Error(`erreur ${res.status}`);
    const doc = new DOMParser().parseFromString(await res.text(), 'text/html');
    if (!doc.querySelector('.article-table, input[name="userInventoryFilterMode"]')) throw Object.assign(new Error('bloqué'), { blocked: true });
    return doc;
  }

  // Ce que montre une annonce en plus du prix : badge d'état, extras (icônes après la langue), quantité, bouton panier
  const iconLabel = (x) => x.getAttribute('data-bs-original-title') || x.getAttribute('data-original-title') || x.getAttribute('title') || x.getAttribute('aria-label') || String(x.className).replace(/\s*\bicon\b\s*/, ' ').trim();
  function listingLook(row) {
    const icons = [...row.querySelectorAll('.product-attributes > span.icon')].slice(1);
    const cond = row.querySelector('.article-condition');
    const qty = parseInt(text(row.querySelector('.item-count')), 10);
    // Photo du vendeur : <a href=scan><span class="fonticon-camera" title="<img src=...>"> (hors .thumbnail-icon, qui n'est que l'image de la carte)
    const cam = [...row.querySelectorAll('.fonticon-camera')].find((c) => !c.closest('.thumbnail-icon'));
    const link = cam && cam.closest('a[href]');
    const tip = cam ? cam.getAttribute('title') || cam.getAttribute('data-bs-title') || cam.getAttribute('data-bs-original-title') || '' : '';
    const prev = (tip.match(/src\s*=\s*["']([^"']+)["']/) || [])[1] || (link && link.getAttribute('href')) || '';
    const full = (link && link.getAttribute('href')) || prev;
    const photo = isCmImg(prev) && isCmImg(full) ? { src: prev, href: full } : null;
    return { photo, condHtml: cond ? cond.outerHTML.slice(0, 1500) : '', extraHtml: icons.map((x) => x.outerHTML.slice(0, 800)), extras: icons.map(iconLabel).filter(Boolean), qty: qty > 0 ? qty : 1 };
  }
  const cartButtonHtml = (row) => { const b = row.querySelector('.actions-container button, .actions-container .btn, form button, form .btn'); return b ? b.outerHTML.slice(0, 1500) : ''; };
  // Même prix, état et extras : une seule ligne avec la quantité cumulée. Prix différents : lignes séparées.
  function addListing(list, offer, keep) {
    const key = (o) => [o.price, o.cond, (o.extras || []).join('+')].join('|');
    const same = list.find((o) => key(o) === key(offer));
    if (same) {
      same.qty = (same.qty || 1) + (offer.qty || 1);
      if (!same.photo && offer.photo) same.photo = offer.photo;
      if (offer.id && offer.id !== same.id) same.alts = [...new Set([...(same.alts || []), offer.id, ...(offer.alts || [])])];
    } else list.push(offer);
    list.sort((a, b) => (a.price || 1e9) - (b.price || 1e9));
    list.length = Math.min(list.length, keep);
  }

  const sellerOffers = (doc) => [...doc.querySelectorAll('.article-row')].map((row) => {
    const a = row.querySelector('a[href*="/Products/Singles/"]');
    if (!a) return null;
    const d = readRow(row) || {};
    const flag = row.querySelector('.product-attributes > span.icon');
    const language = flag ? flag.getAttribute('title') || flag.getAttribute('data-bs-original-title') || flag.getAttribute('aria-label') || '' : '';
    return Object.assign({ id: d.id, path: stripLang(new URL(a.getAttribute('href'), location.origin).pathname).replace(/\/$/, ''), cond: d.cond, price: d.price, priceText: d.priceText, comment: d.comment, language, cartHtml: cartButtonHtml(row) }, listingLook(row));
  }).filter(Boolean);

  // "1716 Hits Page 1 of 86" : le dernier nombre est le total de pages, quelle que soit la langue
  function pageCount(doc, rows) {
    const m = text(doc.querySelector('.pagination')).match(/(\d+)\s*$/);
    if (m) return Number(m[1]) || 1;
    return rows < 20 ? 1 : Infinity;
  }

  // Un même mot (ex. "Charizard") commun à plusieurs favorites : une seule recherche pour toutes
  const COMMON = new Set(['team', 'dark', 'light', 'mega', 'vmax', 'vstar', 'delta', 'species', 'star', 'prime', 'break', 'promo']);
  const keywords = (name) => baseName(name).split(/[\s&]+/).filter((w) => w.length >= 4 && !COMMON.has(w.toLowerCase()));
  function planQueries(list) {
    let left = list.slice();
    const plan = [];
    for (;;) {
      const words = new Map();
      left.forEach((f) => new Set(keywords(f.name).map((w) => w.toLowerCase())).forEach((w) => words.set(w, (words.get(w) || []).concat(f))));
      const best = [...words].filter(([, favs]) => new Set(favs.map((f) => baseName(f.name))).size > 1).sort((a, b) => b[1].length - a[1].length)[0];
      if (!best) break;
      plan.push({ name: keywords(best[1][0].name).find((w) => w.toLowerCase() === best[0]), favs: best[1] });
      left = left.filter((f) => !best[1].includes(f));
    }
    return plan.concat(byName(left));
  }
  const byName = (list) => [...new Set(list.map((f) => baseName(f.name)))].map((name) => ({ name, favs: list.filter((f) => baseName(f.name) === name) }));

  const RANK = { MT: 1, NM: 2, EX: 3, GD: 4, LP: 5, PL: 6, PO: 7 };
  const MAX_PAGES = 5;

  async function searchSeller(seller, game) {
    if (search.running) return;
    const list = followed().filter((f) => f.game === game);
    if (!list.length) return;
    if (Date.now() - GM_getValue('checkLock', 0) < 20000) { search.status = 'Une vérification est déjà en cours, réessaie dans un instant.'; renderAll(); return; }
    const key = `${SELLER_FAV}${game}:${seller.toLowerCase()}`;
    // Toutes les langues suivies et l'état le moins exigeant dans la même requête
    const wanted = new Map(list.map((f) => [f.path, favFilters(f)]));
    const all = [...wanted.values()];
    const langs = all.some((w) => !w.lang) ? '' : [...new Set(all.flatMap((w) => langList(w.lang)))].sort((a, b) => a - b).join(',');
    const cond = all.some((w) => !w.cond || w.cond >= 7) ? 0 : Math.max(...all.map((w) => w.cond));
    const urlFor = (name, page) => sellerUrl(seller, game, { name, lang: langs, cond, page });
    const result = { v: 2, at: Date.now(), total: list.length, found: [], unsure: [], complete: false, requests: 0 };
    const seen = new Set();

    const collect = (favs, offers, pageUrl) => favs.forEach((f) => {
      const limit = wanted.get(f.path).cond;
      offers.filter((o) => o.path === f.path.replace(/\/$/, '') && !seen.has(o.id) && (!limit || !RANK[o.cond] || RANK[o.cond] <= limit)).forEach((o) => {
        seen.add(o.id);
        let hit = result.found.find((c) => c.path === f.path);
        const url = urlFor(baseName(f.name), 1);
        if (!hit) result.found.push(hit = { path: f.path, name: f.name, img: f.img, url: url.pathname + url.search, offers: [] });
        if (o.cartHtml && !result.cartHtml) result.cartHtml = o.cartHtml;
        addListing(hit.offers, { id: o.id, price: o.price, url: pageUrl, cond: o.cond, priceText: o.priceText, comment: o.comment, condHtml: o.condHtml, extraHtml: o.extraHtml, extras: o.extras, qty: o.qty, photo: o.photo, alts: o.alts }, 8);
      });
    });
    const request = async (name, page, label) => {
      GM_setValue('checkLock', Date.now());
      GM_setValue(key, result);
      search.status = `Requête ${result.requests + 1} : ${label}...`;
      renderAll();
      if (result.requests) await pause(1200 + Math.random() * 800); // rythme volontairement mesuré
      result.requests++;
      const pageUrl = urlFor(name, page);
      const doc = await fetchSellerPage(pageUrl);
      const offers = sellerOffers(doc);
      return { offers, pages: pageCount(doc, offers.length), url: pageUrl.pathname + pageUrl.search };
    };

    search.running = true;
    GM_setValue(key, result);
    try {
      const queue = planQueries(list);
      let scanned = false;
      // Petit catalogue : le lire en entier coûte moins que chercher carte par carte
      if (queue.length > 1) {
        const first = await request('', 1, 'taille du catalogue');
        collect(list, first.offers, first.url);
        if (first.pages <= queue.length) {
          for (let page = 2; page <= first.pages; page++) { const got = await request('', page, `catalogue ${page} / ${first.pages}`); collect(list, got.offers, got.url); }
          scanned = true;
        }
      }
      while (!scanned && queue.length) {
        const query = queue.shift();
        try {
          const first = await request(query.name, 1, query.name);
          const split = byName(query.favs);
          // Mot commun trop large : revenir à une recherche par nom
          if (split.length > 1 && first.pages > split.length) { collect(query.favs, first.offers, first.url); queue.unshift(...split); continue; }
          collect(query.favs, first.offers, first.url);
          const last = Math.min(first.pages, MAX_PAGES);
          for (let page = 2; page <= last; page++) { const got = await request(query.name, page, `${query.name} ${page} / ${last}`); collect(query.favs, got.offers, got.url); }
          if (first.pages > MAX_PAGES) {
            const url = urlFor(query.name, 1);
            query.favs.forEach((f) => result.unsure.push({ name: f.name, url: url.pathname + url.search }));
          }
        } catch (e) {
          if (e.blocked) throw e;
          const url = urlFor(query.name, 1);
          query.favs.forEach((f) => result.unsure.push({ name: f.name, url: url.pathname + url.search }));
        }
        GM_setValue(key, result);
      }
      result.complete = true;
      search.status = '';
    } catch (e) {
      search.status = e.blocked ? 'Cardmarket a bloqué la recherche : recharge la page, puis réessaie plus tard.' : `Recherche interrompue (${e.message}).`;
    }
    GM_setValue(key, result);
    search.running = false;
    GM_setValue('checkLock', 0);
    renderAll();
  }

  // Morceau de HTML du site (badge d'état, bouton panier) rendu sans lien ni script
  // Petit appareil photo des annonces, avec aperçu au survol
  // Aperçu agrandi au survol (miniatures et photos vendeur). Un seul aperçu à la fois, fermé par tout événement
  // qui prouve que la souris n'est plus dessus (le nœud peut être remplacé par un rendu pendant le survol).
  let hoverPop = null;
  const closeHover = () => { if (hoverPop) hoverPop.pop.remove(); hoverPop = null; };
  document.addEventListener('mouseover', (e) => { if (hoverPop && !hoverPop.node.contains(e.target)) closeHover(); }, true);
  ['wheel', 'keydown', 'mousedown', 'blur', 'visibilitychange'].forEach((ev) => window.addEventListener(ev, closeHover, true));
  setInterval(() => { if (hoverPop && (!hoverPop.node.isConnected || !hoverPop.node.matches(':hover'))) closeHover(); }, 400);
  function hoverPreview(node, getSrc) {
    node.addEventListener('mouseenter', () => {
      const src = getSrc();
      closeHover();
      if (!isCmImg(src)) return;
      const pop = el('img', { className: 'cmf-photo-pop', src, alt: '' });
      document.body.append(pop);
      hoverPop = { node, pop };
      const r = node.getBoundingClientRect();
      pop.style.left = `${Math.max(4, Math.min(r.right + 8, innerWidth - 300))}px`;
      pop.style.top = `${Math.max(4, Math.min(r.top - 20, innerHeight - 330))}px`;
    });
    node.addEventListener('mouseleave', closeHover);
    node.addEventListener('click', closeHover);
    return node;
  }
  function photoIcon(photo) {
    if (!photo || !isCmImg(photo.src) || !isCmImg(photo.href)) return null;
    return hoverPreview(el('a', { className: 'cmf-photo', href: photo.href, target: '_blank', rel: 'noopener', title: 'Photo du vendeur (nouvel onglet)' }, icon(CAM_ICON)), () => photo.src);
  }
  function inertNode(html) {
    const n = html && new DOMParser().parseFromString(html, 'text/html').body.firstElementChild;
    if (!n) return null;
    n.querySelectorAll('script,style,iframe,form,input').forEach((x) => x.remove());
    [n, ...n.querySelectorAll('*')].forEach((x) => { // l'infobulle du site vit dans data-*, on la garde en title
      const tip = x.getAttribute('data-bs-original-title') || x.getAttribute('data-original-title');
      if (tip && !x.getAttribute('title')) x.setAttribute('title', tip);
    });
    [n, ...n.querySelectorAll('*')].forEach((x) => [...x.attributes].forEach((a) => {
      if (/^on|^id$|^data-|^href$|^name$|^form|^action$/i.test(a.name) || /^\s*javascript:/i.test(a.value)) x.removeAttribute(a.name);
    }));
    n.removeAttribute('disabled');
    if (n.tagName === 'BUTTON') n.type = 'button';
    return document.importNode(n, true);
  }

  const cartDone = new Set(); // annonces ajoutées au panier pendant cette page, gardées d'un rendu à l'autre
  const offerFlagData = (seller, c, o) => ({ id: o.id, price: o.price, priceText: o.priceText, cond: o.cond, comment: o.comment || '', seller, product: c.path, name: c.name });

  // Flags et panier d'une annonce : mêmes boutons que dans les conversations
  function offerControls(seller, game, c, o, compact) {
    const on = statusesOf(getFlag(o.id));
    const note = el('span', { className: 'cmf-sf-note' });
    const btns = ['mark'].concat(BLOCK_STATUS).map((key) => {
      const st = STATUS[key];
      const active = on.includes(key);
      const b = button('', () => {
        const next = toggled(statusesOf(getFlag(o.id)), key);
        if (next.length) setStatuses(offerFlagData(seller, c, o), next);
        else GM_deleteValue(FLAG + o.id);
        renderAll();
      }, BLOCK_GAPS.has(key) || key === 'ok' ? 'cmf-btn cmf-gap' : 'cmf-btn');
      b.dataset.status = key;
      b.title = st.label;
      b.setAttribute('aria-pressed', active);
      if (active) { b.style.background = st.color; b.style.borderColor = st.color; b.style.color = st.ink; }
      b.append(icon(st.icon));
      return b;
    });
    const real = inertNode(o.cartHtml);
    const cart = real || button('', () => {}, 'cmf-cart');
    if (!real) cart.append(icon(CART_ICON));
    cart.classList.add('cmf-cartbtn');
    cart.title = 'Ajouter cette annonce au panier';
    cart.setAttribute('aria-label', 'Ajouter au panier');
    const lock = (v) => { cart.classList.toggle('cmf-lock', v); if ('disabled' in cart) cart.disabled = v; };
    const locked = () => cart.classList.contains('cmf-lock');
    const done = (text) => {
      o.inCart = true;
      cartDone.add(o.id);
      lock(true);
      if (compact) { cart.classList.add('cmf-done'); cart.title = 'Dans le panier'; note.textContent = ''; return; }
      note.replaceChildren(text, el('a', { href: `/${langPrefix()}/${game}/ShoppingCart`, target: '_blank', rel: 'noopener', textContent: 'Voir le panier' }));
    };
    const add = async () => {
      if (locked()) return;
      lock(true);
      note.textContent = 'Ajout...';
      try {
        let form = o.form;
        if (!form) {
          const doc = o.card ? await fetchOffers(new URL(o.url, location.origin)) : await fetchSellerPage(new URL(o.url, location.origin));
          const row = doc.querySelector(`#stockRow${o.id}, #articleRow${o.id}`);
          const input = row && row.querySelector('form [name^="idArticle["]');
          form = input && input.form;
        }
        if (!form) { lock(false); note.textContent = 'Annonce introuvable (vendue ?)'; return; }
        let inCart = false;
        for (const id of [o.id, ...(o.alts || [])]) { // annonces fusionnées (même prix/état) : on ajoute une unité de la première qui passe
          inCart = await cartRequest(game, form, id);
          if (inCart !== false) break;
        }
        if (inCart === false) { lock(false); note.textContent = 'Envoyé, à vérifier dans le panier'; return; }
        done(inCart ? '✓ Dans le panier ' : '✓ Envoyé ');
      } catch (e) {
        lock(false);
        note.textContent = e.blocked ? 'Bloqué par Cardmarket, réessaie plus tard' : `Échec (${e.message})`;
      }
    };
    cart.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); add(); });
    if (o.inCart || cartDone.has(o.id)) done('✓ Dans le panier ');
    return { cart, group: el('span', { className: 'cmf-block-btns' }, ...btns), note, add, locked };
  }

  // Liste des cartes trouvées, prête à coller : • [Nom](lien vendeur) - NM
  function foundList(found) {
    return copyLines(found.map((c) => ({ name: c.name, offers: c.offers })));
  }
  // • Titre - Extras (séparés par des tirets) - État, une ligne par annonce différente, sans lien
  function copyLines(cards) {
    const lines = [];
    cards.forEach((c) => (c.offers.length ? c.offers : [{}]).forEach((o) => {
      const l = ['• ' + c.name, ...(o.extras || []), o.cond].filter(Boolean).join(' - ');
      if (!lines.includes(l)) lines.push(l);
    }));
    return lines.join('\n');
  }
  async function copyText(textToCopy) {
    try { await navigator.clipboard.writeText(textToCopy); return true; } catch (e) { /* repli ci-dessous */ }
    const area = el('textarea', { value: textToCopy });
    area.style.cssText = 'position:fixed;left:-9999px;top:0';
    document.body.append(area);
    area.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { /* refusé */ }
    area.remove();
    return ok;
  }

  function renderSellerSearch() {
    const messages = document.querySelector('.cmf-msg-cards');
    const onSeller = /^\/[a-z]{2}\/[^/]+\/Users\/[^/]+(\/Offers\/Singles.*)?\/?$/.test(location.pathname);
    const seller = messages ? sellerFromPage() : onSeller ? profileSeller() : '';
    const host = messages || (onSeller && (document.querySelector('.cmf-bar') || document.querySelector('main')));
    if (!seller || !host) return;
    const game = gameHere();
    const count = followed().filter((f) => f.game === game).length;
    const result = GM_getValue(`${SELLER_FAV}${game}:${seller.toLowerCase()}`, null);
    let box = host.querySelector('.cmf-sf');
    const marks = result ? result.found.flatMap((c) => c.offers.map((o) => [(o.id && statusesOf(getFlag(o.id)).join('+')) || '', cartDone.has(o.id)])) : [];
    const sig = JSON.stringify([count, search, result, !!addCard, marks]);
    if (box && box.dataset.sig === sig) return;
    if (!box) {
      box = el('div', { className: 'cmf-sf' });
      if (messages || host.classList.contains('cmf-bar')) host.append(box); else host.prepend(box);
    }
    box.dataset.sig = sig;
    const toggle = button(search.open ? '✕ Fermer les favorites' : `★ Quelles favorites a ce vendeur ? (${count} à chercher)`, () => {
      search.open = !search.open;
      if (search.open && (!result || result.v !== 2 || !result.complete || Date.now() - result.at > SELLER_CACHE)) searchSeller(seller, game);
      renderAll();
    }, 'cmf-sf-btn');
    toggle.disabled = !count;
    if (!count) toggle.title = 'Aucune carte favorite pour ce jeu';
    box.replaceChildren(toggle);
    if (!search.open) return;
    const body = el('div', { className: 'cmf-sf-body' });
    if (search.status) body.append(el('p', { textContent: search.status }));
    if (result) {
      const again = button('↻ Relancer', () => searchSeller(seller, game));
      again.disabled = search.running;
      const copy = button('Copier la liste', async () => {
        const ok = await copyText(foundList(result.found));
        copy.textContent = ok ? 'Copié ✓' : 'Copie impossible';
        setTimeout(() => { copy.textContent = 'Copier la liste'; }, 2000);
      });
      copy.title = 'Copie les cartes trouvées : • [Nom](lien chez le vendeur) - état';
      copy.disabled = !result.found.length;
      body.append(el('p', {}, `${result.found.length} favorite(s) trouvée(s) sur ${result.total} - ${result.requests ? `${result.requests} requête(s), ` : ''}recherche du ${fmtDate(result.at)}${result.complete || search.running ? '' : ' (incomplète)'} `, again, copy));
      if (result.found.length) {
        // Même présentation que les tuiles du Shopping Wizard (état, extras, quantité, prix, panier, flags)
        const cards = result.found.flatMap((c) => c.offers.map((o) => ({ path: c.path, name: c.name, img: c.img, url: c.url, offer: Object.assign({}, o, { cartHtml: result.cartHtml }) })));
        const tile = { seller, cards, count: result.found.length, total: result.found.reduce((sum, c) => sum + ((c.offers[0] && c.offers[0].price) || 0), 0), rank: 1 };
        const urls = new Map(result.found.map((c) => [c.path, c.url]));
        body.append(el('div', { className: 'cmf-sf-tiles' }, wizTile(game, tile, { noRank: true, noIgnore: true, addCard: messages && addCard ? addCard : null, cardUrl: (c) => urls.get(c.path) || `/${langPrefix()}${c.path}` })));
      }
      if (result.unsure.length) {
        body.append(el('p', {}, 'À vérifier à la main : ', ...result.unsure.map((c) => el('a', { href: c.url, target: '_blank', rel: 'noopener', textContent: `${c.name} ` }))));
      }
    }
    box.append(body);
  }

  // Filtre d'extras (1st Edition, Reverse Holo...) : coché = seules les annonces qui les portent restent visibles
  const NO_EXTRA = '__none';
  const extraSel = () => { try { return new Set(JSON.parse(store.get('cmf-extra-filter') || '[]')); } catch (e) { return new Set(); } };
  const rowExtras = (row) => [...row.querySelectorAll('.product-attributes > span.icon')].slice(1).map(iconLabel).filter(Boolean);
  function renderExtraFilter() {
    const box = document.querySelector('.cmf-extras');
    if (!box) return;
    const rows = [...document.querySelectorAll('.article-row:not(.cmf-ghost)')];
    const names = [...new Set(rows.flatMap(rowExtras))].sort();
    const sel = extraSel();
    const sig = JSON.stringify([names, [...sel]]);
    if (box.dataset.sig !== sig) {
      box.dataset.sig = sig;
      const save = () => { store.set('cmf-extra-filter', JSON.stringify([...sel])); renderAll(); };
      const toggle = (key, on) => {
        if (on) { if (key === NO_EXTRA) sel.clear(); else sel.delete(NO_EXTRA); sel.add(key); } else sel.delete(key);
        save();
      };
      const items = [...names, NO_EXTRA].map((n) => checkbox(n === NO_EXTRA ? 'Sans extra' : n, sel.has(n), (v) => toggle(n, v)));
      [...sel].filter((n) => n !== NO_EXTRA && !names.includes(n)).forEach((n) => items.unshift(checkbox(n, true, (v) => toggle(n, v))));
      box.replaceChildren(el('strong', { textContent: 'Extras :' }), ...(names.length || sel.size ? items : [el('span', { textContent: 'aucun sur cette page' })]));
    }
    rows.forEach((r) => {
      const ex = rowExtras(r);
      const want = [...sel].filter((n) => n !== NO_EXTRA);
      const ok = sel.has(NO_EXTRA) ? !ex.length : want.every((n) => ex.includes(n));
      r.classList.toggle('cmf-xhide', !ok);
    });
  }

  // Filtres par bloc d'extensions (pages vendeur Pokémon, temporaires) : seules les cartes du bloc et à 5 € ou plus restent visibles
  const BLOCK_MIN_PRICE = 5;
  const BLOCKS = [
    ['EX', 'Bloc EX', 'EX-Ruby-Sapphire,EX-Sandstorm,EX-Dragon,EX-Team-Magma-vs-Team-Aqua,EX-Hidden-Legends,EX-FireRed-LeafGreen,EX-Team-Rocket-Returns,EX-Deoxys,EX-Emerald,EX-Unseen-Forces,EX-Delta-Species,EX-Legend-Maker,EX-Holon-Phantoms,EX-Crystal-Guardians,EX-Dragon-Frontiers,EX-Power-Keepers'],
    ['DP', 'D&P / Plat.', 'Diamond-Pearl,Mysterious-Treasures,Secret-Wonders,Great-Encounters,Majestic-Dawn,Legends-Awakened,Stormfront,Platinum,Rising-Rivals,Supreme-Victors,Arceus'],
    ['HGSS', 'HGSS', 'HeartGold-SoulSilver,Unleashed,Undaunted,Triumphant,Call-of-Legends'],
    ['BW', 'N&B', 'Black-White,Emerging-Powers,Noble-Victories,Next-Destinies,Dark-Explorers,Dragons-Exalted,Dragon-Vault,Boundaries-Crossed,Plasma-Storm,Plasma-Freeze,Plasma-Blast,Legendary-Treasures'],
    ['XY', 'XY', 'XY,Flashfire,Furious-Fists,Phantom-Forces,Primal-Clash,Double-Crisis,Roaring-Skies,Ancient-Origins,BREAKthrough,BREAKpoint,Generations,Fates-Collide,Steam-Siege,Evolutions'],
  ];
  // Le filtre est appliqué par Cardmarket lui-même (idExpansions + minPrice dans l'adresse) : il porte sur tout le stock du vendeur
  const baseOf = (t) => t.replace(/\s*\(\d+\)\s*$/, '').trim();
  let expMap = null; // [{ n: nom, s: identifiant d'adresse }], du plus récent au plus ancien, dans la langue du site
  let expLoading = false;
  async function loadExpansions() {
    if (expMap || expLoading) return;
    const key = `expmap:${langPrefix()}`;
    const saved = GM_getValue(key, null);
    if (saved && Date.now() - saved.at < 7 * 864e5) { expMap = saved.list; return; }
    expLoading = true;
    try {
      const res = await fetch(`/${langPrefix()}/Pokemon/Expansions`, { credentials: 'same-origin', cache: 'no-store' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const doc = new DOMParser().parseFromString(await res.text(), 'text/html');
      const seen = new Set();
      const list = [];
      doc.querySelectorAll('a[href*="/Pokemon/Expansions/"]').forEach((a) => {
        const sl = a.getAttribute('href').split('/').pop();
        const n = text(a);
        if (sl && n && !seen.has(sl)) { seen.add(sl); list.push({ n, s: sl }); }
      });
      if (!list.some((e) => e.s === 'Sword-Shield')) throw new Error('liste des extensions illisible');
      expMap = list;
      GM_setValue(key, { at: Date.now(), list });
    } catch (e) { expMap = null; } finally { expLoading = false; }
    renderAll();
  }
  const filterForm = () => [...document.forms].find((f) => f.elements['idExpansions[]']);
  // Identifiants Cardmarket des extensions du vendeur, par bloc
  function blockIds() {
    const fm = filterForm();
    if (!fm || !expMap) return null;
    const byName = new Map(expMap.map((e) => [e.n.toLowerCase(), e.s]));
    const cut = expMap.findIndex((e) => e.s === 'Sword-Shield');
    const recent = new Set(expMap.slice(0, cut + 1).map((e) => e.s));
    const mine = [...fm.elements['idExpansions[]'].options].map((o) => ({ id: o.value, slug: byName.get(baseOf(o.text).toLowerCase()) })).filter((o) => o.slug);
    const out = {};
    BLOCKS.forEach(([k, , slugs]) => { const set = new Set(slugs.split(',')); out[k] = mine.filter((o) => set.has(o.slug)).map((o) => o.id); });
    out.recent = mine.filter((o) => !recent.has(o.slug)).map((o) => o.id);
    return out;
  }
  const sameIds = (a, b) => a.length === b.length && [...a].sort().join() === [...b].sort().join();
  function applyBlock(ids) {
    const url = new URL(location.href);
    ['site', 'page'].forEach((k) => url.searchParams.delete(k));
    if (ids) { url.searchParams.set('idExpansions', ids.join(',')); url.searchParams.set('minPrice', String(BLOCK_MIN_PRICE)); } else { url.searchParams.delete('idExpansions'); url.searchParams.delete('minPrice'); }
    location.assign(url.href);
  }
  function renderBlockFilter() {
    const box = document.querySelector('.cmf-blockfilter');
    const p = pageType();
    if (!box) return;
    const here = p && p.type === 'seller' && location.pathname.split('/')[2] === 'Pokemon' && filterForm();
    if (!here) { box.replaceChildren(); return; }
    if (!expMap) { loadExpansions(); }
    const ids = blockIds();
    const cur = (new URL(location.href).searchParams.get('idExpansions') || '').split(',').filter(Boolean);
    const sig = JSON.stringify([!!ids, cur, ids && Object.keys(ids).map((k) => ids[k].length)]);
    if (box.dataset.sig === sig) return;
    box.dataset.sig = sig;
    const entries = [...BLOCKS.map(([k, label]) => [k, label]), ['recent', 'Tout sauf récent']];
    box.replaceChildren(el('strong', { textContent: 'Blocs :' }), ...entries.map(([k, label]) => {
      const mine = ids ? ids[k] : [];
      const active = !!ids && cur.length > 0 && sameIds(cur, mine);
      const b = button(label, () => applyBlock(active ? null : mine), 'cmf-block-filter');
      b.disabled = !ids || (!mine.length && !active);
      b.setAttribute('aria-pressed', active);
      b.title = !ids ? 'Chargement de la liste des extensions...' : !mine.length ? 'Aucune carte de ce bloc chez ce vendeur'
        : `${k === 'recent' ? 'Masque Épée et Bouclier et les extensions suivantes' : 'Seulement ce bloc'}, cartes à moins de ${BLOCK_MIN_PRICE} € exclues (filtre Cardmarket, tout le stock du vendeur)`;
      return b;
    }), el('span', { textContent: 'Filtre appliqué par Cardmarket sur tout le stock ; recliquer pour l\'enlever' }));
  }

  function renderAll() {
    buildBar();
    renderExtraFilter();
    renderBlockFilter();
    if (document.readyState !== 'loading') renderProductExtras();
    const rows = [...document.querySelectorAll('.article-row:not(.cmf-ghost)')];
    const visibleIds = new Set(rows.map((r) => r.id.replace(/\D/g, '')));
    const flags = allFlags();
    // Une annonce de nouveau visible n'est plus disparue
    flags.forEach((f) => { if (f.gone && visibleIds.has(f.id)) { patchFlag(f.id, { gone: null, checkedAt: Date.now() }); f.gone = null; } });
    rows.forEach((r) => renderRow(r, flags, visibleIds));
    layout();
    renderHome();
    renderMessages();
    renderPhotos();
    renderProfileLink(flags);
    renderSellerSearch();
    // Pas d'alerte "absente" tant que le listing n'est pas chargé
    if (document.readyState !== 'loading') renderMissing(flags, visibleIds);
    renderMarked(flags);
  }

  function init() {
    if (fallbackLanguage()) return;
    document.head.append(el('style', { textContent: CSS }));
    window.addEventListener('resize', () => { layout(); widenMessages(); });
    document.addEventListener('submit', (e) => {
      const f = e.target;
      if (f.getAttribute('id') === 'FilterForm' || f.querySelector('[name="userInventoryFilterMode"]')) markManual();
    }, true);
    renderAll();
    if (homeGame() && settings().autoCheck) {
      checkNewOffers(homeGame(), AUTO_DELAY);
      // Page laissée ouverte : relance à la prochaine échéance de 9h30
      const next = lastAutoSlot() + 24 * 3600e3;
      setTimeout(() => { if (settings().autoCheck && homeGame()) checkNewOffers(homeGame(), AUTO_DELAY); }, Math.min(next - Date.now() + 5000, 2 ** 31 - 1));
    }
    // "Show more results" et autres chargements dynamiques
    let timer = null;
    new MutationObserver(() => { clearTimeout(timer); timer = setTimeout(renderAll, 200); })
      .observe(document.body, { childList: true, subtree: true, characterData: true });
    // Resynchronise au retour sur l'onglet (flags posés ailleurs)
    document.addEventListener('visibilitychange', () => { if (!document.hidden) renderAll(); });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
