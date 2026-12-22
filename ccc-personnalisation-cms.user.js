// ==UserScript==
// @name         CCC - Personnalisation du CMS
// @namespace    https://www.cccgrading.com/
// @version      1.19.0
// @description  Commentaire CMS sur les clients, les extensions et les blocs (partagé entre tous les Macs), commandes en retard, vue d'attente des listes de commandes, de cartes et de clients, Ultra-Express en jaune fluo, coins arrondis, icônes d'onglet, titre d'onglet des commandes, double clic = dernier label dans le GradeReport. Sur la préprod : apparence seulement, et une barre bleue en haut de toutes ses pages
// @match        https://www.cccgrading.com/*/admin*
// @match        https://preprod.cccgrading.com/*
// @run-at       document-start
// @noframes
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_addValueChangeListener
// @grant        GM_xmlhttpRequest
// @grant        GM_registerMenuCommand
// @grant        unsafeWindow
// @connect      script.google.com
// @connect      script.googleusercontent.com
// @updateURL    https://raw.githubusercontent.com/scripts-dr-strange/scripts-navigateur/main/ccc-personnalisation-cms.user.js
// @downloadURL  https://raw.githubusercontent.com/scripts-dr-strange/scripts-navigateur/main/ccc-personnalisation-cms.user.js
// ==/UserScript==

const CCC_GM = [GM_getValue, GM_setValue, GM_addValueChangeListener];

// Icône d'onglet de la préprod : barre verticale bleue à gauche de l'icône habituelle (adresse data: ou image du site)
// Logo CCC (forme seule), utilisé par la préprod et par les icônes du CMS
const LOGO_CCC = 'M240,47.57a4.39,4.39,0,0,1,3,4.18v39.8c0,2.15-.11,2.26-2.21,2.26H212.32c-2,0-2.12-.16-2.13-2.08,0-6.45-.05-12.89-.05-19.33,0-.88-.21-1.17-1.46-1.57l-18.3-6c-2-.84-2.71-.79-3.67.53l-42.83,58.9c-2.43,3.34-2.43,3.32,0,6.69l43,59a2.24,2.24,0,0,0,2.48.78q9.14-3,18.16-5.93a3.84,3.84,0,0,0,2.66-3.63c0-5.92,0-11.84,0-17.75,0-1.94.17-2.1,2.12-2.1H241c2,0,2.1.14,2.1,2.11V204.2a3.53,3.53,0,0,1-2.44,3.36L94.62,255c-1.89.61-2.17.54-3.4-1.14L1.71,130.76c-2.3-3.16-2.28-3.17.06-6.4,0,0,88.54-121.58,89.59-123s1.5-1.54,3.13-1ZM102.9,217.5a1.61,1.61,0,0,0,2,.49c3.31-.93,6.58-2,10-3.05-.44-.61-.75-1.06-1.08-1.5L53.27,130.19c-1.76-2.42-1.77-2.77,0-5.16L115,40.19c-3-1-5.83-1.9-8.7-2.77-2.52-.76-3-.59-4.52,1.48L38.92,125.19c-1.39,1.92-1.42,2.73,0,4.68ZM157,201.11,105.57,130.3c-1.87-2.58-1.87-2.84,0-5.36L157.1,54l-11.18-3.63a.62.62,0,0,0-.7.23l-54.3,74.58c-1.41,1.94-1.42,2.84,0,4.8l53.91,74a1.33,1.33,0,0,0,1.83.59Z';
const BLEU_PREPROD = '#2f86b5';
// Logo tricolore du site, redessiné en vecteur d'après son favicon (bandes bleue, blanche, rouge sur le logo noir)
const LOGO_TRICOLORE = `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 243.07 255.32"><path d="${LOGO_CCC}"/><path fill="#005f93" d="M4 124.7L74.2 29.1L99.1 36.6L34.3 125.3Z"/><path fill="#fff" d="M57.7 124.7L114.6 46.9L139.7 50.4L82.2 126Z"/><path fill="#920000" d="M109 124.7L157.3 57.9L183.8 63.8L139.4 124.7Z"/></svg>`)}`;
const iconePreprod = adresse => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240"><rect width="46" height="240" rx="23" fill="${BLEU_PREPROD}"/><image href="${adresse.replace(/&/g, '&amp;').replace(/"/g, '&quot;')}" x="62" width="178" height="240"/></svg>`)}`;

// ======================= BARRE PRÉPROD =======================
// Sur toute la préprod (CMS et site client) : barre bleue en haut. La page est décalée d'autant, y compris ses en-têtes
// fixes, pour que la barre ne cache rien
(function () {
    'use strict';
    if (!/^preprod\./.test(location.hostname)) return;
    const HAUTEUR = 30;   // place réservée en haut de la page, en px
    const style = document.createElement('style');
    style.textContent = `
        html { margin-top: ${HAUTEUR}px !important; }
        #ccc-preprod { position: fixed; top: 0; left: 8px; right: 8px; height: ${HAUTEUR - 4}px; z-index: 2147483647; box-sizing: border-box;
            display: flex; align-items: center; justify-content: center; border-radius: 0 0 10px 10px; background: ${BLEU_PREPROD};
            color: #fff; font: 600 12px/1 Poppins, "Source Sans Pro", sans-serif; letter-spacing: .12em; text-transform: uppercase;
            box-shadow: 0 2px 8px #0003; pointer-events: none; }
        `;
    (document.head || document.documentElement).append(style);

    // En-têtes et bandeaux fixes ou collants : descendus sous la barre, remis en place s'ils ne le sont plus
    const decaler = e => {
        if (e.nodeType !== 1 || e.id === 'ccc-preprod') return;
        const c = getComputedStyle(e), fixe = c.position === 'fixed' || c.position === 'sticky';
        if ('cccPreprod' in e.dataset) {
            if (!fixe) { e.style.top = e.dataset.cccPreprod; delete e.dataset.cccPreprod; }
            return;
        }
        if (!fixe || c.top === 'auto' || parseFloat(c.top) >= HAUTEUR) return;
        e.dataset.cccPreprod = e.style.top;
        e.style.setProperty('top', `${parseFloat(c.top) + HAUTEUR}px`, 'important');
    };
    const parcourir = racine => { if (racine.nodeType === 1) { decaler(racine); racine.querySelectorAll('*').forEach(decaler); } };
    const demarrer = () => {
        if (!document.getElementById('ccc-preprod')) {
            const barre = document.createElement('div');
            barre.id = 'ccc-preprod';
            barre.textContent = 'Preprod';
            document.body.append(barre);
        }
        parcourir(document.body);
        // Site client : logo tricolore du site, avec la barre bleue (sur le CMS, le reste du script s'en charge)
        if (!/^\/[a-z]{2}\/admin/.test(location.pathname)) {
            const poser = () => {
                const voulu = iconePreprod(LOGO_TRICOLORE), liens = [...document.querySelectorAll('link[rel~="icon"]')];
                if (liens.length === 1 && liens[0].href === voulu) return;
                liens.forEach(l => l.remove());
                const nouveau = document.createElement('link');
                Object.assign(nouveau, { rel: 'icon', href: voulu });
                document.head.append(nouveau);
            };
            poser();
            // Le site peut remettre son icône en changeant de page sans recharger
            new MutationObserver(poser).observe(document.head, { childList: true, subtree: true, attributes: true, attributeFilter: ['href'] });
        }
        // Une classe changée sur un parent (en-tête qui se fixe au défilement) peut fixer ses enfants : tout son contenu est revu
        let aRevoir = new Set(), prevu = false;
        new MutationObserver(liste => {
            for (const m of liste) {
                if (m.type === 'attributes') aRevoir.add(m.target === document.documentElement ? document.body : m.target);
                else m.addedNodes.forEach(n => aRevoir.add(n));
            }
            if (prevu) return;
            prevu = true;
            requestAnimationFrame(() => {
                const lot = aRevoir, dejaVu = p => { for (; p; p = p.parentNode) if (lot.has(p)) return true; return false; };
                aRevoir = new Set();
                prevu = false;
                lot.forEach(n => { if (n.isConnected && !dejaVu(n.parentNode)) parcourir(n); });
            });
        }).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style'] });
    };
    if (document.body) demarrer(); else document.addEventListener('DOMContentLoaded', demarrer, { once: true });
})();

(function () {
    'use strict';
    // Préprod : le site client n'a que la barre ci-dessus, le reste du script ne concerne que le CMS
    if (!/^\/[a-z]{2}\/admin/.test(location.pathname)) return;

    // ======================= PRÉPROD =======================
    // Apparence seulement : ni commentaires, ni droits, ni retards, ni garanties, ni scans (voir PREPROD plus bas).
    // Par sécurité, ce qu'elle mémoriserait quand même est gardé à part du vrai site
    const PREPROD = /^preprod\./.test(location.hostname);
    const PROPRE_AU_SITE = /^(retards|finsTraitement|jeux)/;
    const cleSite = cle => (PREPROD && PROPRE_AU_SITE.test(cle) ? `preprod:${cle}` : cle);
    const GM_getValue = (cle, defaut) => CCC_GM[0](cleSite(cle), defaut);
    const GM_setValue = (cle, valeur) => CCC_GM[1](cleSite(cle), valeur);
    const GM_addValueChangeListener = (cle, rappel) => CCC_GM[2](cleSite(cle), rappel);

    // ======================= RÉGLAGES =======================
    const ARRONDI = '5px';              // coins des boutons, champs et petites zones
    const ARRONDI_BLOC = '10px';        // blocs blancs qui les contiennent : plus l'élément est grand, plus l'arrondi doit l'être pour sembler identique
    const TITRE_EXTENSION = 'Spécificité série';   // affiché après le jeu et le nom de l'extension
    const TITRE_BLOC = 'Spécificité bloc';
    const COLONNES = [['Défaut', 'Ex : Petit poc (bordure droite)'], ['Autre info ?', 'Ex : Recto'], ['Impact', 'Ex : 9.5 à 9 le plus souvent'], ['Fréquence', 'Ex : 30%'],
        ['N° de carte', 'Toutes, ou : 187-196,199']];   // titre, exemple grisé
    const ATTENTE_MAX_MS = 20000;       // au-delà, la liste du CMS s'affiche quoi qu'il arrive
    const DELAI_MAX_MS = 30000;         // réponse maximum du Google Sheets
    const RELECTURE_MS = 2 * 60000;     // page restée ouverte : commentaires relus au-delà de ce délai
    const BLOCS_VALABLES_MS = 24 * 36e5;   // liste extension -> bloc d'un jeu, relue au-delà de ce délai
    const JOURS_MASQUEE = 50;           // une commande en retard masquée ne revient pas avant ce délai
    const SCAN_AU_DELA_DE = 500;   // valeur déclarée, en € : scans inclus au-delà
    const SERRAGE = 0.9;   // 1 = jamais deux lignes ; plus bas = texte plus gros, mais plus de noms sur deux lignes
    const TEXTE_MIN_PX = 12;
    const MARGE_BOUTONS = 8;   // espace minimal entre un bouton et le bord droit de son cadre blanc, en px   // taille minimale du texte du tableau des cartes, à l'écran
    const INDICATEUR_MS = 2000;   // durée du rappel "Mettre l'indicateur Scan"
    const LECTURES_PARALLELES = 6;      // commandes lues en même temps
    const JOURS_CACHE_CLIENT = 30;      // durée de conservation d'un commentaire client sur le Mac

    const RACINE = location.pathname.match(/^\/[a-z]{2}(?=\/admin)/)?.[0] || '/fr';
    const chemin = location.pathname.slice(RACINE.length).replace(/\/$/, '');
    const texteDe = e => (e?.textContent || '').replace(/\s+/g, ' ').trim();

    const creer = (balise, props = {}, ...enfants) => {
        const e = Object.assign(document.createElement(balise), props);
        e.append(...enfants);
        return e;
    };

    // ======================== STYLES ========================
    (document.head || document.documentElement).append(creer('style', { textContent: `
        /* Coins arrondis. ":where" : les exceptions qui suivent l'emportent.
           Barre d'outils bleue du GradeReport laissée telle quelle : ses boutons sont collés */
        :where(.btn, button[type="submit"]:not(.report-tools-button), .dataTables_paginate .paginate_button, .form-control, textarea, select,
            input:not([type="checkbox"]):not([type="radio"]), .chosen-container .chosen-single, .chosen-container .chosen-choices, .form-image-choose, .report-notation, .report-centering-wrapper) { border-radius: ${ARRONDI} !important; }
        :where(fieldset, form.form) { border-radius: ${ARRONDI_BLOC} !important; }
        .new-navbar .btn { border-radius: 0 !important; }
        /* Factures (Pennylane et CMS) : masquées d'office, affichées une fois le compte reconnu super admin */
        html:not(.ccc-cms-super-admin) :is(a[href*="/orders/invoices/"], a[href*="/documents/orders/"][href*="/invoice"]) { display: none !important; }
        /* Menus et listes déroulantes : le bas seulement, le haut reste collé à ce qui les ouvre */
        .chosen-container.chosen-with-drop .chosen-single, .chosen-container.chosen-with-drop .chosen-choices { border-radius: ${ARRONDI} ${ARRONDI} 0 0 !important; }
        .dropdown-menu, .chosen-container .chosen-drop, .chosen-container .chosen-results { border-radius: 0 0 ${ARRONDI} ${ARRONDI} !important; }
        .dropdown-menu.ccc-cms-depasse-droite { border-top-right-radius: ${ARRONDI} !important; }
        .dropdown-menu.ccc-cms-depasse-gauche { border-top-left-radius: ${ARRONDI} !important; }
        /* Champ suivi d'une unité (€) : arrondi aux extrémités seulement */
        .input-group > :not(:last-child) { border-top-right-radius: 0 !important; border-bottom-right-radius: 0 !important; }
        .input-group > :not(:first-child) { border-top-left-radius: 0 !important; border-bottom-left-radius: 0 !important; }
        .input-group > .input-group-addon:last-child { border-top-right-radius: ${ARRONDI} !important; border-bottom-right-radius: ${ARRONDI} !important; }
        .input-group > .input-group-addon:first-child { border-top-left-radius: ${ARRONDI} !important; border-bottom-left-radius: ${ARRONDI} !important; }
        .report-notation-row--final { border-radius: 0 0 4px 4px; }
        .report-centering-wrapper-resume { border-radius: 0 4px 4px 0; }
        /* Trait bleu au début des lignes */
        .dataTable > tbody > tr > td:first-child::before, .table > tbody > tr[id] > td:first-child::before { border-radius: 3px; }
        [class*="label-processing-"][class*="_ultra-express"] { background: #eaff00 !important; color: #222 !important; }

        .ccc-cms-squelette table { table-layout: fixed; width: 100%; }
        .ccc-cms-squelette td, .ccc-cms-squelette th { vertical-align: middle !important; overflow: hidden; }
        .ccc-cms-onde, .ccc-cms-relit > tbody > tr > td::after { display: block; height: 11px; border-radius: 6px; background: linear-gradient(90deg, #dfe3e8 25%, #f1f3f6 50%, #dfe3e8 75%) 0 0 / 300% 100%; animation: ccc-cms-onde 1.4s linear infinite; }
        .ccc-cms-relit > tbody > tr > td { position: relative; color: transparent !important; }
        .ccc-cms-relit > tbody > tr > td > * { visibility: hidden; }
        .ccc-cms-relit > tbody > tr > td::after { content: ''; position: absolute; left: 10px; width: 65%; top: calc(50% - 6px); }
        @keyframes ccc-cms-onde { from { background-position: 150% 0; } to { background-position: -150% 0; } }
        @media (prefers-reduced-motion: reduce) { .ccc-cms-onde, .ccc-cms-relit > tbody > tr > td::after { animation: none; } }
        /* Hauteur nulle et non "display: none" : le CMS a besoin de mesurer ses colonnes */
        html.ccc-cms-charge #datatable { height: 0 !important; overflow: hidden !important; }

        .ccc-cms-icone { all: unset; box-sizing: border-box; display: inline-block; width: 18px; height: 18px; line-height: 0; color: #3f5066; cursor: pointer; }
        .ccc-cms-icone svg { width: 100%; height: 100%; }
        .ccc-cms-icone.plein { color: #2f86b5; }
        .ccc-cms-icone:hover, .ccc-cms-icone:focus-visible { color: #14587f; }
        .ccc-cms-icone.lecture { cursor: help; }
        .ccc-cms-hote { position: relative; }
        .ccc-cms-hote > .ccc-cms-icone { position: absolute; top: 5px; right: 4px; }
        td.ccc-cms-hote { padding-right: 25px !important; }
        fieldset.ccc-cms-hote > .ccc-cms-icone { top: 16px; right: 18px; width: 24px; height: 24px; }
        .report-subtitle.ccc-cms-hote > .ccc-cms-icone { top: -2px; right: 0; width: 21px; height: 21px; }

        .ccc-cms-zone { display: flow-root; padding-right: 20px; }
        .ccc-cms-zone > strong { display: block; margin: 0 0 4px; }
        .ccc-cms-texte { position: relative; padding: 11px 44px 11px 15px; border-radius: ${ARRONDI}; background: #ff9d2e; color: #222; font-size: 15px; font-weight: 600; line-height: 1.45; text-align: left; overflow-wrap: anywhere; }
        .ccc-cms-texte > .ccc-cms-icone { position: absolute; top: 10px; right: 12px; width: 20px; height: 20px; color: #222; }
        .ccc-cms-texte p { margin: 0; min-height: 1.45em; font: inherit; color: inherit; }
        .ccc-cms-texte p.puce { padding-left: 1.1em; text-indent: -1.1em; }
        .ccc-cms-texte p.puce::before { content: '•'; display: inline-block; width: 1.1em; text-indent: 0; }
        .ccc-cms-texte.serie { margin: 0 0 18px; background: #e6f1f8; border-left: 5px solid #2f86b5; font-size: 14px; font-weight: 400; }
        .ccc-cms-zone .ccc-cms-texte + .ccc-cms-texte { margin-top: 8px; }
        .ccc-cms-texte.client > b { display: block; margin-bottom: 2px; font-size: 13px; }
        .ccc-cms-texte.serie > b { display: block; margin-bottom: 4px; }
        .ccc-cms-texte.serie > b small { font-size: 11px; font-weight: 400; opacity: .75; }

        .ccc-cms-texte.serie:has(+ .ccc-cms-texte) { margin-bottom: 8px; }
        .ccc-cms-bas { display: flex; justify-content: space-between; gap: 16px; margin: 14px 0 0; }
        .ccc-cms-lien { all: unset; cursor: pointer; color: #3f5066; text-decoration: underline; text-underline-offset: 2px; white-space: nowrap; }
        .ccc-cms-lien:hover, .ccc-cms-lien:focus-visible { color: #14587f; }
        .ccc-cms-fiche { margin-top: 24px; }
        .ccc-cms-grille { display: grid; gap: 6px; margin-bottom: 8px; }
        .ccc-cms-rang { display: grid; grid-template-columns: 2.1fr 1.1fr 1.7fr .8fr 1.7fr 26px; gap: 6px; align-items: center; }
        .ccc-cms-rang > b { font-size: 13px; font-weight: 600; }
        .ccc-cms-rang > input { box-sizing: border-box; width: 100%; min-width: 0; height: 36px; padding: 6px 9px; border: 1px solid #999; border-radius: ${ARRONDI}; background: #fff; color: #222; font-family: inherit; font-size: 14px; }
        .ccc-cms-rang > input::placeholder, .ccc-cms-libre::placeholder { color: #222; opacity: .35; }
        .ccc-cms-retirer { all: unset; text-align: center; font-size: 20px; line-height: 1; color: #777; cursor: pointer; }
        .ccc-cms-retirer:hover, .ccc-cms-retirer:focus-visible { color: #d00000; }
        .ccc-cms-sous { margin: 16px 0 5px; font-size: 13px; font-weight: 600; }
        textarea.ccc-cms-libre.ccc-cms-libre { min-height: 90px; }
        .ccc-cms-pop.large { width: min(1120px, 94vw); }
        .ccc-cms-fiche textarea, .ccc-cms-pop textarea { display: block; box-sizing: border-box; width: 100%; min-height: 170px; padding: 10px 12px; border: 1px solid #999; border-radius: ${ARRONDI}; background: #fff; color: #222; font-family: inherit; font-size: 15px; line-height: 1.5; resize: vertical; }
        .ccc-cms-pied { display: flex; justify-content: flex-end; align-items: center; gap: 12px; margin-top: 12px; }
        .ccc-cms-info { font-size: 13px; }
        .ccc-cms-info.erreur { color: #d00000; font-weight: 600; }
        .ccc-cms-info.ok { color: #1d7a33; }
        .ccc-cms-aide { margin: 0 0 8px; font-size: 13px; opacity: .75; }

        .ccc-cms-retards ~ #datatable .dataTables_wrapper { padding-top: 0; }
        .ccc-cms-retards { box-sizing: border-box; margin: 0 0 12px; padding: 12px 20px 8px; border-radius: ${ARRONDI_BLOC}; background: #fff; color: #222; }
        .ccc-cms-retards > div:first-child { display: flex; align-items: center; gap: 14px; min-height: 36px; }
        .ccc-cms-retards b { font-size: 16px; }
        .ccc-cms-retards .etat { margin-left: auto; }
        .ccc-cms-retards .cadre { max-height: 330px; margin-top: 10px; overflow: auto; }
        .ccc-cms-retards table { width: 100%; border-collapse: collapse; }
        .ccc-cms-retards th { position: sticky; top: 0; z-index: 1; padding: 6px 10px; background: #fff; font-size: 13px; text-align: left; white-space: nowrap; }
        .ccc-cms-retards td { padding: 7px 10px; white-space: nowrap; }
        .ccc-cms-retards tbody tr:nth-child(odd) > td { background: #f3f3f3; }
        .ccc-cms-retards tr.masquee td:not(:last-child) { opacity: .45; }
        .ccc-cms-retards .ccc-cms-lien { font-size: 13px; }
        .ccc-cms-retards .ccc-cms-lien svg { vertical-align: 0; }
        .ccc-cms-retards td.com { width: 30%; max-width: 0; overflow: hidden; text-overflow: ellipsis; }
        .ccc-cms-retards td span[class*="label-"] { display: inline-block; width: auto; }
        .ccc-cms-retards .fin { padding: 4px 10px; border-radius: 8px; background: #ff5a5a; color: #fff; }
        .ccc-cms-retards .vide { font-style: italic; opacity: .6; }

        /* Service "Réévaluation" : même forme que les modes de traitement. Marges négatives : le cadre n'agrandit ni la ligne ni la colonne */
        .ccc-cms-reeval { background: #7b4bd6 !important; color: #fff !important; margin: -6px -12px -4px 0; white-space: nowrap; }
        /* Carte avec scan : petit indicateur en mousse penché après les boutons, sans largeur pour ne rien déplacer */
        .ccc-cms-mousse { position: relative; display: inline-block; width: 0; height: 0; vertical-align: middle; }
        .ccc-cms-mousse::before { content: ''; position: absolute; left: 12px; top: -14px; width: 5.6px; height: 28px; border-radius: 1.5px; background: #ff5a5a; transform: rotate(20deg); }
        /* Rappel de l'indicateur en mousse, à l'enregistrement d'une notation */
        .ccc-cms-indicateur { position: fixed; z-index: 99999; padding: 16px 18px 13px; white-space: nowrap; border-radius: ${ARRONDI_BLOC}; background: #fff; box-shadow: 0 8px 30px #0007; color: #222; font-size: 15px; font-weight: 700; line-height: 1.25; text-align: center; pointer-events: none; animation: ccc-cms-indicateur ${INDICATEUR_MS}ms ease-out both; }
        .ccc-cms-indicateur i { display: block; width: 24px; height: 120px; margin: 0 auto 12px; border-radius: 3px; background: #ff5a5a; }
        @keyframes ccc-cms-indicateur { 0% { opacity: 0; transform: scale(.85); } 5%, 94% { opacity: 1; transform: none; } 100% { opacity: 0; } }
        /* Garantie : en CSS seul, sans texte ajouté dans la case, que d'autres scripts lisent pour le prix */
        td[data-ccc-cms-garantie] { position: relative; }
        td[data-ccc-cms-garantie]::after { content: attr(data-ccc-cms-garantie); position: absolute; left: 5px; top: calc(50% + 8px); padding: 0 5px; border-radius: 7px; background: #2e9e5b; color: #fff; font-size: 9px; font-weight: 700; line-height: 12px; white-space: nowrap; pointer-events: none; }
        /* Commande : "Message Client" et "Commentaire CCC" à la hauteur de leur texte, sans barre de défilement */
        fieldset:has(> .order-title) textarea { field-sizing: content; min-height: 52px; }
        .ccc-cms-serre tr > :not(.ccc-cms-hote) { padding-right: 4px !important; }
        .ccc-cms-serre tr > :not(:first-child) { padding-left: 4px !important; }
        .ccc-cms-serre td .label-color { padding-left: 8px !important; padding-right: 8px !important; }
        .ccc-cms-serre td .ccc-cms-reeval { margin-right: -8px; }
        .ccc-cms-serre td[data-ccc-cms-garantie]::after { left: 0; }
        .ccc-cms-voile { position: fixed; inset: 0; background: #0007; z-index: 99990; display: flex; align-items: center; justify-content: center; }
        .ccc-cms-pop { box-sizing: border-box; background: #fff; color: #222; width: min(640px, 92vw); max-height: 90vh; overflow: auto; border-radius: ${ARRONDI_BLOC}; padding: 22px 26px; box-shadow: 0 10px 40px #0006; }
        .ccc-cms-pop h3 { margin: 0 0 4px; }
        .ccc-cms-pop input { box-sizing: border-box; width: 100%; padding: 8px; border: 1px solid #999; border-radius: ${ARRONDI}; }
        .ccc-cms-bulle { position: fixed; z-index: 99998; max-width: 420px; padding: 8px 11px; border-radius: 5px; background: #222; color: #fff; font-size: 13px; line-height: 1.45; white-space: pre-wrap; overflow-wrap: anywhere; pointer-events: none; box-shadow: 0 3px 12px #0005; }
    ` }));

    // =================== LOGIQUE (testée) ===================
    const normaliser = t => String(t || '').replace(/\r\n?/g, '\n').replace(/[ \t]+$/gm, '').trim();
    const cleTexte = t => String(t || '').normalize('NFC').replace(/\s+/g, ' ').trim().toLowerCase();
    // Une extension = jeu + nom, toutes langues et tous codes confondus (une extension peut avoir plusieurs codes)
    const cleSerie = (jeu, nom) => jeu && nom ? `${cleTexte(jeu)} | ${cleTexte(nom)}` : null;
    // Un bloc = son numéro dans le CMS (il peut être renommé, ex : année de fin) ; jeu et nom rendent le Sheets lisible
    const cleBloc = (numero, jeu, nom, connues) => connues.find(k => k.startsWith(`bloc ${numero} | `)) || `bloc ${numero} | ${cleSerie(jeu, nom)}`;

    // Langue abrégée sur une carte (FR) -> nom dans la liste des extensions (Francais)
    const LANGUES = { FR: 'fran', EN: 'angl', JP: 'japon', JA: 'japon', KR: 'cor', KO: 'cor', DE: 'allem', IT: 'ital', ES: 'espa', PT: 'portu', CN: 'chin', ZH: 'chin', TH: 'tha', ID: 'indo' };

    // Bloc d'une carte parmi les extensions de même nom ; null s'il reste un doute
    function choisirBloc(lignes, code, langue) {
        const seul = l => new Set(l.map(x => x[0])).size === 1 ? l[0][0] : null;
        const l = LANGUES[langue.toUpperCase()], garder = (liste, f) => { const g = liste.filter(f); return g.length ? g : liste; };
        const parCode = garder(lignes, x => x[1] === cleTexte(code));
        return seul(lignes) || seul(parCode) || seul(garder(parCode, x => l && cleTexte(x[2]).includes(l)));
    }

    const PUCE = /^\s*[-*•](?:\s+|$)/;

    // Sans puces vides à la fin
    const sansPucesVides = t => normaliser(normaliser(t).replace(/(?:(?:^|\n)\s*[-*•]?)+$/, ''));

    // Commentaire d'extension, enregistré en texte lisible dans le Sheets : une ligne "| défaut | info | impact | fréquence | cartes |" (cartes : facultatif)
    // par défaut d'usine, puis la saisie libre
    function decouper(texte) {
        // Titre proposé par la version 1.0.0
        const lignes = normaliser(texte).replace(/^Défaut\(s\) d'usine connus\s*:[^\S\n]*\n?/i, '').split('\n'), defauts = [];
        while (/^\|.*\|$/.test(lignes[0]?.trim())) {
            const c = lignes.shift().trim().slice(1, -1).split('|').map(x => x.trim());
            defauts.push(COLONNES.map((_, i) => c[i] || ''));
        }
        return { defauts, libre: sansPucesVides(lignes.join('\n')) };
    }

    function assembler(defauts, libre) {
        const lignes = defauts.map(d => d.map(x => String(x).replace(/\|/g, '/').replace(/\s+/g, ' ').trim()))
            .filter(d => d.slice(0, 4).some(Boolean)).map(d => `| ${(d[4] ? d : d.slice(0, 4)).join(' | ')} |`);
        return [lignes.join('\n'), sansPucesVides(libre)].filter(Boolean).join('\n\n');
    }

    // "30%" ou "30" -> "30% des cartes" ; un texte libre ("rare") reste tel quel
    const frequence = f => /^\d[\d\s.,àa-]*%?$/.test(f) ? `${f.replace(/\s*%$/, '')}% des cartes` : /%$/.test(f) ? `${f} des cartes` : f;

    // Numéro d'une carte : "005" -> 5, "TG12" -> TG + 12, "199*" -> 199 + * ; null s'il est vide ou illisible
    function lireNumero(t) {
        const m = String(t || '').toUpperCase().split('/')[0].trim().match(/^([A-Z]*)\s*(\d+)([A-Z*]*)$/);
        return m && { prefixe: m[1], n: +m[2], suffixe: m[3] };
    }

    // Filtre de cartes : "187-196" (de 187 à 196), "187,199" (ces deux-là), "TG1-TG12". Ce qui n'est pas compris va dans "erreurs"
    function lireFiltre(filtre) {
        const plages = [], erreurs = [];
        const t = String(filtre || '').toUpperCase().replace(/[\u2010-\u2015\u2212]/g, '-').replace(/(\d)\s*À\s*(?=[A-Z]*\d)/g, '$1-').replace(/\sET\s/g, ',').replace(/\s*-\s*/g, '-').replace(/([A-Z])\s+(?=\d)/g, '$1');
        for (const x of t.split(/[,;\s]+/).filter(Boolean)) {
            const [de, a = de] = x.split('-').map(lireNumero);
            if (x.split('-').length > 2 || !de || !a || (a.prefixe && a.prefixe !== de.prefixe)) erreurs.push(x);
            else plages.push({ prefixe: de.prefixe, de: Math.min(de.n, a.n), a: Math.max(de.n, a.n), suffixe: x.includes('-') ? '' : de.suffixe });
        }
        return { plages, erreurs };
    }

    // true, false, ou null si on ne peut pas le savoir (numéro de la carte absent, filtre illisible)
    function concerne(filtre, carte) {
        const { plages } = lireFiltre(filtre), c = lireNumero(carte);
        if (!String(filtre || '').trim()) return true;
        if (!plages.length || !c) return null;
        return plages.some(p => p.prefixe === c.prefixe && c.n >= p.de && c.n <= p.a && (!p.suffixe || p.suffixe === c.suffixe));
    }

    // "15% des cartes: Défaut - Info = Impact"
    function phrase([defaut, info, impact, freq]) {
        const joindre = (...x) => x.filter(Boolean).join(' - ');
        const quand = freq && frequence(freq).replace(/^./, x => x.toUpperCase());
        return [quand, [joindre(defaut, info), impact].filter(Boolean).join(' = ')].filter(Boolean).join(': ');
    }

    // Texte tel qu'il est montré. Avec un numéro de carte : seulement les lignes qui la concernent ; sans, ou dans le doute : filtre indiqué
    function texteAffiche(type, texte, carte) {
        if (type !== 'series') return normaliser(texte);
        const { defauts, libre } = decouper(texte);
        const lignes = defauts.map(d => [d, carte === undefined ? (d[4] ? null : true) : concerne(d[4], carte)]).filter(([, oui]) => oui !== false)
            .map(([d, oui]) => `• ${phrase(d)}${oui === null ? ` (seulement : ${d[4]})` : ''}`);
        return [lignes.join('\n'), libre].filter(Boolean).join(PUCE.test(libre) ? '\n' : '\n\n');
    }

    // Texte réellement à enregistrer
    function contenuUtile(type, texte) {
        if (type !== 'series') return sansPucesVides(texte);
        const { defauts, libre } = decouper(texte);
        return assembler(defauts, libre);
    }

    // Touche Entrée dans une liste : la puce suit ; sur une puce vide, la liste s'arrête
    function suiteDePuce(valeur, position) {
        const debut = valeur.lastIndexOf('\n', position - 1) + 1, ligne = valeur.slice(debut, position);
        const puce = ligne.match(PUCE)?.[0];
        if (!puce) return null;
        if (ligne === puce) return { valeur: valeur.slice(0, debut) + valeur.slice(position), position: debut };
        return { valeur: `${valeur.slice(0, position)}\n${puce}${valeur.slice(position)}`, position: position + 1 + puce.length };
    }

    const MOIS = ['Janv.', 'Févr.', 'Mars', 'Avr.', 'Mai', 'Juin', 'Juil.', 'Août', 'Sept.', 'Oct.', 'Nov.', 'Déc.'];
    function dateCourte(d, maintenant) {
        const heure = `${d.getHours()}h${String(d.getMinutes()).padStart(2, '0')}`;
        const jours = Math.round((new Date(maintenant).setHours(0, 0, 0, 0) - new Date(d).setHours(0, 0, 0, 0)) / 864e5);
        if (jours === 0) return `Aujourd'hui à ${heure}`;
        if (jours === 1) return `Hier à ${heure}`;
        return `${d.getDate()} ${MOIS[d.getMonth()]}${d.getFullYear() === maintenant.getFullYear() ? '' : ` ${d.getFullYear()}`} à ${heure}`;
    }
    // ---- Garantie de la valeur déclarée ----
    // Garantie d'une carte : 2 % de sa valeur déclarée, ajoutés au tarif. Le CMS ne l'indique pas : elle est déduite du prix.
    // Tarif = base selon la valeur déclarée (jusqu'à 50, 100, 500 €, au-delà) + supplément du mode. Nouveau tarif : ajouter une ligne en haut
    const TARIFS = [['2026-05-20', [20, 23, 27, 31]], ['2026-01-01', [17, 20, 24, 28]], ['', [15, 18, 22, 26]]];
    const SUPPLEMENTS = { economique: 0, express: 5, 'super-express': 20, 'ultra-express': 40 };
    const TAUX_GARANTIE = 0.02;
    // Parfois un même coefficient s'applique à toute la commande : frais, ou prix hors taxes
    const COEFFICIENTS = [1, 1 / 1.2, 1.02, 1.0075, 1.006];

    // cartes : [{ type, vd, prix }] ; jour : "2026-12-16". Rend, par carte, le montant de la garantie, 0 sans garantie, null si on ne peut pas savoir
    function calculerGaranties(cartes, mode, jour) {
        const tranche = vd => vd <= 50 ? 0 : vd <= 100 ? 1 : vd <= 500 ? 2 : 3, proche = (a, b) => Math.abs(a - b) < 0.011;
        const supplement = SUPPLEMENTS[String(mode).normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase()];
        const utiles = cartes.filter(c => c.vd > 0 && c.prix > 0 && /^(certification|authenti|réévaluation|crossover)/i.test(c.type));
        const groupe = c => /^(certification|authenti)/i.test(c.type) ? tranche(c.vd) : 'r';
        // prix = base, ou base + garantie
        const lire = (c, base, k) => proche(c.prix, base * k) ? 0 : proche(c.prix, (base + c.vd * TAUX_GARANTIE) * k) ? c.vd * TAUX_GARANTIE * k : null;
        const resultat = new Map(), rendre = () => cartes.map(c => resultat.get(c) ?? null);
        if (!utiles.length) return rendre();
        if (supplement !== undefined) {
            // Grille du jour de la commande ; la voisine aussi dans la semaine qui suit un changement (panier commencé avant)
            const i = TARIFS.findIndex(([debut]) => jour >= debut), debut = TARIFS[i][0];
            const grilles = [TARIFS[i][1], ...debut && TARIFS[i + 1] && new Date(jour) - new Date(debut) < 7 * 864e5 ? [TARIFS[i + 1][1]] : []];
            let meilleur = { n: 0 };
            for (const k of COEFFICIENTS) for (const g of grilles) {
                const lus = utiles.map(c => lire(c, (groupe(c) === 'r' ? g[0] : g[groupe(c)]) + supplement, k)), n = lus.filter(x => x !== null).length;
                if (n > meilleur.n) meilleur = { n, lus };
            }
            if (meilleur.n * 2 > utiles.length) { utiles.forEach((c, j) => resultat.set(c, meilleur.lus[j])); return rendre(); }
        }
        // Tarif particulier : la base est retrouvée en comparant les cartes entre elles, il en faut au moins deux de valeurs différentes
        for (const g of new Set(utiles.map(groupe))) {
            const lot = utiles.filter(c => groupe(c) === g), essais = [];
            for (const base of new Set(lot.flatMap(c => [c.prix, c.prix - c.vd * TAUX_GARANTIE]))) {
                const lus = lot.map(c => lire(c, base, 1)), avec = new Set(lot.filter((c, j) => lus[j] !== null).map(c => c.vd));
                essais.push({ valeurs: avec.size, n: lus.filter(x => x !== null).length, lus });
            }
            essais.sort((a, b) => b.valeurs - a.valeurs || b.n - a.n);
            const [un, deux] = essais, meme = deux && un.lus.every((x, j) => x === deux.lus[j]);
            if (un.valeurs >= 2 && un.n * 2 > lot.length && (!deux || meme || un.valeurs > deux.valeurs)) lot.forEach((c, j) => resultat.set(c, un.lus[j]));
        }
        return rendre();
    }
    // ================= FIN LOGIQUE (testée) =================

    // =================== DONNÉES PARTAGÉES ===================
    // Le Google Sheets fait foi. Une copie par Mac permet un affichage immédiat, puis est rafraîchie.
    const utilisateur = () => texteDe(document.querySelector('.new-navbar .navbar-text.pull-right')).replace(/^(bonjour|hello)\s+/i, '');
    const acces = () => GM_getValue('acces', null);
    // Droits lus dans les onglets "Autorisations" et "Super admin" du Sheets
    const peutEcrire = type => !!acces() && GM_getValue('droits', {})[cleTexte(utilisateur())]?.[type] === true;
    const etat = { erreur: '', lu: 0, enCours: null };

    const lireCache = (type, id) => GM_getValue(type, {})[id];

    function garderCache(type, id, c) {
        const tout = GM_getValue(type, {});
        if (type === 'series' && !c) delete tout[id];
        // "proches" : clients ressemblants trouvés par le Sheets, gardés quand seul le commentaire change
        else tout[id] = type === 'clients' ? { proches: tout[id]?.proches || [], ...(c || { texte: '' }), garde: Date.now() } : c;
        if (type === 'clients') for (const [k, v] of Object.entries(tout)) if (Date.now() - v.garde > JOURS_CACHE_CLIENT * 864e5) delete tout[k];
        GM_setValue(type, tout);
    }

    function appeler(demande) {
        const a = acces();
        if (!a) return Promise.reject(new Error("L'accès aux commentaires n'est pas configuré sur ce Mac."));
        return new Promise((ok, ko) => GM_xmlhttpRequest({
            method: 'POST', url: a.url, data: JSON.stringify({ cle: a.cle, utilisateur: utilisateur(), ...demande }),
            headers: { 'Content-Type': 'text/plain;charset=utf-8' }, anonymous: true, timeout: DELAI_MAX_MS,
            onload: r => {
                let j;
                try { j = JSON.parse(r.responseText); } catch { return ko(new Error("Le Google Sheets des commentaires ne répond pas correctement (vérifier l'adresse et le déploiement).")); }
                if (j.erreur === 'cle') return ko(new Error("Code d'accès refusé : le ressaisir."));
                if (j.erreur === 'droits') return ko(new Error("Ce compte du CMS n'est pas autorisé à modifier ce commentaire (onglet Autorisations du Sheets)."));
                if (j.erreur === 'conflit') return ko(Object.assign(new Error("Ce commentaire vient d'être modifié par quelqu'un d'autre."), { actuel: j.actuel, type: demande.type }));
                if (j.erreur) return ko(new Error(`Google Sheets : ${j.erreur}`));
                ok(j);
            },
            onerror: () => ko(new Error('Google Sheets des commentaires injoignable.')),
            ontimeout: () => ko(new Error('Google Sheets des commentaires : délai dépassé.')),
        }));
    }

    function actualiser() {
        if (!acces()) return Promise.resolve();
        return etat.enCours ||= (async () => {
            try {
                const client = emailClient();
                const r = await appeler({ action: 'lire', clients: client ? [client] : [], client: client && ficheClient() });
                GM_setValue('droits', { ...GM_getValue('droits', {}), [cleTexte(utilisateur())]: r.droits });
                GM_setValue('series', r.series);
                if (client) {
                    const proches = r.proches || [];
                    for (const { email, nom, motif, ...c } of proches) garderCache('clients', email, c);
                    garderCache('clients', client, { ...(r.clients[client] || { texte: '' }), proches: proches.map(({ email, nom, motif }) => ({ email, nom, motif })) });
                }
                etat.erreur = '';
            } catch (e) {
                etat.erreur = e.message;
                console.warn('[CCC personnalisation]', e);
            } finally { etat.enCours = null; etat.lu = Date.now(); }
            rendre();
        })();
    }

    async function enregistrer(type, id, texte, vu) {
        const erreurs = type === 'series' ? decouper(texte).defauts.flatMap(d => lireFiltre(d[4]).erreurs) : [];
        if (erreurs.length) throw new Error(`N° de carte non compris : "${erreurs.join(', ')}". Exemples : 187-196 ou 187,199.`);
        // Une relecture partie avant l'enregistrement ne doit pas réafficher l'ancien texte
        await etat.enCours;
        const r = await appeler({ action: 'ecrire', type, id, texte: contenuUtile(type, texte), vu: vu || 0, ...type === 'clients' && id === emailClient() ? { client: ficheClient() } : {} });
        garderCache(type, id, r.commentaire);
        rendre();
        return r.commentaire;
    }

    // ======================= ÉLÉMENTS =======================
    const bulleSvg = plein => `<svg viewBox="0 0 24 24" fill="${plein ? 'currentColor' : 'none'}" aria-hidden="true"><path d="M5 2.5h14A2.5 2.5 0 0 1 21.5 5v10a2.5 2.5 0 0 1-2.5 2.5h-6.5L7 22v-4.5H5A2.5 2.5 0 0 1 2.5 15V5A2.5 2.5 0 0 1 5 2.5z" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>${plein
        ? '<path d="M7 8h10M7 12h6.5" stroke="#fff" stroke-width="1.7" stroke-linecap="round"/>'
        : '<path d="M12 6.2v7.600M8.200 10h7.600" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/>'}</svg>`;
    const CRAYON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M4 20l1-4.500L16.500 4 20 7.500 8.500 19z"/></svg>';

    function bouton(dessin, classe, bulle, ouvrir) {
        const b = creer('button', { type: 'button', className: `ccc-cms-icone ${classe}`, innerHTML: dessin });
        b.dataset.cccCmsBulle = bulle;
        b.setAttribute('aria-label', bulle);
        b.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); ouvrir?.(); });
        return b;
    }

    // Remplace un élément du script seulement si son contenu a changé
    function poser(hote, selecteur, etiquette, fabriquer, placer) {
        const ancien = hote.querySelector(selecteur);
        if (ancien?.dataset.cccCmsEtat === etiquette) return;
        const neuf = fabriquer();
        if (!neuf) { ancien?.remove(); return; }
        neuf.dataset.cccCmsEtat = etiquette;
        if (ancien) ancien.replaceWith(neuf); else placer(neuf);
    }

    function poserIcone(hote, type, id, titre, chercherBloc) {
        const c = lireCache(type, id), editeur = peutEcrire(type), visible = editeur || (type === 'clients' && !!c?.texte);
        hote.classList.toggle('ccc-cms-hote', visible);
        poser(hote, ':scope > .ccc-cms-icone', JSON.stringify([id, c?.texte, c?.le, editeur]),
            () => visible && bouton(bulleSvg(!!c?.texte), `${c?.texte ? 'plein' : ''} ${editeur ? '' : 'lecture'}`,
                c?.texte ? texteAffiche(type, c.texte) : 'Ajouter un commentaire CMS', editeur ? () => ouvrirEditeur(type, id, titre, chercherBloc) : null),
            e => hote.append(e));
    }

    function encadre(type, c, titre, modifier, carte) {
        const d = creer('div', { className: `ccc-cms-texte ${type === 'series' ? 'serie' : 'client'}` });
        // "Spécificité série" ou "Spécificité bloc" en petit, après le nom
        const fin = [TITRE_EXTENSION, TITRE_BLOC].find(t => titre.endsWith(` - ${t}`));
        if (titre) d.append(creer('b', {}, fin ? titre.slice(0, -fin.length) : titre, ...fin ? [creer('small', { textContent: fin })] : []));
        for (const l of texteAffiche(type, c.texte, carte).split('\n')) d.append(creer('p', { className: PUCE.test(l) ? 'puce' : '', textContent: l.replace(PUCE, '') }));
        if (modifier) d.append(bouton(CRAYON, '', 'Modifier le commentaire CMS', modifier));
        return d;
    }

    function zoneSaisie() {
        const t = creer('textarea');
        const mettre = r => { t.value = r.valeur; t.setSelectionRange(r.position, r.position); t.focus(); t.dispatchEvent(new Event('input')); };
        t.addEventListener('keydown', e => {
            if (e.key !== 'Enter' || e.metaKey || e.ctrlKey || e.shiftKey || e.isComposing || t.selectionStart !== t.selectionEnd) return;
            const r = suiteDePuce(t.value, t.selectionStart);
            if (r) { e.preventDefault(); mettre(r); }
        });
        return t;
    }

    // Champs de saisie d'un commentaire : texte seul pour un client, tableau des défauts puis texte libre pour une extension
    function creerSaisie(type) {
        const t = zoneSaisie();
        const changement = { avertir: () => {} };
        t.addEventListener('input', () => changement.avertir());
        if (type !== 'series') {
            return { noeuds: [t], changement, lire: () => t.value, charger: x => { t.value = x || ''; }, viser: () => { t.focus(); t.setSelectionRange(t.value.length, t.value.length); } };
        }
        t.classList.add('ccc-cms-libre');
        const corps = creer('div', { className: 'ccc-cms-grille' });
        const rangs = () => [...corps.children], champs = rang => [...rang.querySelectorAll('input')];
        function ajouter(valeurs = []) {
            const rang = creer('div', { className: 'ccc-cms-rang' }, ...COLONNES.map(([titre, exemple], i) => {
                const c = creer('input', { type: 'text', value: valeurs[i] || '', placeholder: exemple, autocomplete: 'off' });
                c.setAttribute('aria-label', titre);
                return c;
            }), creer('button', { type: 'button', className: 'ccc-cms-retirer', textContent: '×', title: 'Retirer cette ligne', onclick: () => {
                rang.remove();
                if (!rangs().length) ajouter();
                changement.avertir();
            } }));
            rang.addEventListener('input', () => changement.avertir());
            // Entrée : case suivante, puis nouvelle ligne (et jamais l'envoi du formulaire du CMS)
            rang.addEventListener('keydown', e => {
                if (e.key !== 'Enter' || e.metaKey || e.ctrlKey || e.isComposing || e.target.tagName !== 'INPUT') return;
                e.preventDefault();
                const suivant = champs(rang)[champs(rang).indexOf(e.target) + 1] || champs(rang.nextElementSibling || ajouter())[0];
                suivant.focus();
            });
            corps.append(rang);
            return rang;
        }
        const plus = creer('button', { type: 'button', className: 'btn btn-default', textContent: '+ Ajouter une ligne', onclick: () => champs(ajouter())[0].focus() });
        return {
            noeuds: [creer('div', { className: 'ccc-cms-rang', style: 'margin-bottom: 4px' }, ...COLONNES.map(([titre]) => creer('b', { textContent: titre }))), corps, plus,
                creer('div', { className: 'ccc-cms-sous', textContent: 'Saisie libre' }), t],
            changement,
            lire: () => assembler(rangs().map(r => champs(r).map(c => c.value)), t.value),
            charger: x => {
                const { defauts, libre } = decouper(x);
                corps.replaceChildren();
                (defauts.length ? defauts : [[]]).forEach(d => ajouter(d));
                t.value = libre || '• ';
            },
            viser: () => champs(corps.firstElementChild)[0].focus(),
        };
    }

    const messageConflit = e => `${e.message} Version actuelle : "${e.actuel ? texteAffiche(e.type, e.actuel.texte) : 'supprimé'}". Enregistrer à nouveau pour la remplacer.`;

    // ======================== POP-UPS ========================
    function ouvrirPop(titre, contenu, peutFermer = () => true, large = false) {
        document.querySelector('.ccc-cms-voile')?.remove();
        const voile = creer('div', { className: 'ccc-cms-voile' }, creer('div', { className: `ccc-cms-pop ${large ? 'large' : ''}` }, creer('h3', { textContent: titre }), ...contenu));
        const fermer = () => { voile.remove(); removeEventListener('keydown', clavier, true); };
        // Échap ne doit pas fermer aussi la fenêtre de notation ouverte derrière
        const clavier = e => {
            if (!voile.isConnected) { fermer(); return; }
            if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); if (peutFermer()) fermer(); }
        };
        addEventListener('keydown', clavier, true);
        voile.addEventListener('mousedown', e => { if (e.target === voile && peutFermer()) fermer(); });
        for (const t of ['keydown', 'keyup', 'keypress', 'click', 'mousedown']) voile.addEventListener(t, e => e.stopPropagation());
        document.body.append(voile);
        return fermer;
    }

    function ouvrirEditeur(type, id, titre, chercherBloc) {
        let c = lireCache(type, id), abandon = false;
        const saisie = creerSaisie(type);
        saisie.charger(c?.texte);
        const info = creer('span', { className: 'ccc-cms-info' });
        const dire = (m, erreur) => { info.textContent = m; info.classList.toggle('erreur', !!erreur); };
        const valider = creer('button', { type: 'button', className: 'btn btn-primary', textContent: 'Enregistrer', onclick: async () => {
            if (valider.disabled) return;
            if (contenuUtile(type, saisie.lire()) === contenuUtile(type, c?.texte)) { fermer(); return; }
            valider.disabled = true;
            dire('Enregistrement...');
            try { await enregistrer(type, id, saisie.lire(), c?.le); fermer(); } catch (e) {
                if ('actuel' in e) {
                    c = e.actuel;
                    garderCache(type, id, c);
                    rendre();
                }
                dire('actuel' in e ? messageConflit(e) : e.message, true);
            }
            valider.disabled = false;
        } });
        const b = chercherBloc?.();
        const versBloc = b && creer('button', { type: 'button', className: 'ccc-cms-lien', textContent: `${lireCache('series', b.id)?.texte ? 'Modifier le' : 'Ajouter un'} commentaire bloc`, onclick: () => {
            if (!peutFermer()) return;
            fermer();
            ouvrirEditeur('series', b.id, b.titre);
        } });
        if (versBloc) versBloc.dataset.cccCmsBulle = b.titre;
        const peutFermer = () => {
            if (abandon || contenuUtile(type, saisie.lire()) === contenuUtile(type, c?.texte)) return true;
            abandon = true;
            dire('Texte non enregistré : recommencer pour fermer sans enregistrer.', true);
            return false;
        };
        const fermer = ouvrirPop(`Commentaire CMS - ${type === 'clients' ? 'client' : id.startsWith('bloc ') ? 'bloc' : 'extension'}`, [
            creer('p', { className: 'ccc-cms-aide', textContent: titre }), ...saisie.noeuds,
            creer('div', { className: 'ccc-cms-pied' }, info, valider),
            creer('div', { className: 'ccc-cms-bas' }, creer('span', { className: 'ccc-cms-aide', style: 'margin: 0', textContent: `${c?.texte ? 'Tout vider puis enregistrer pour supprimer. ' : ''}Cmd + Entrée pour enregistrer.` }), ...versBloc ? [versBloc] : []),
        ], peutFermer, type === 'series');
        saisie.changement.avertir = () => { abandon = false; };
        for (const n of saisie.noeuds) n.addEventListener('keydown', e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); valider.click(); } });
        saisie.viser();
    }

    function configurer() {
        const champ = creer('input', { type: 'password', placeholder: 'https://script.google.com/macros/s/.../exec#clé', autocomplete: 'off' });
        const info = creer('span', { className: 'ccc-cms-info erreur' });
        const fermer = ouvrirPop('Commentaires CMS : accès de ce Mac', [
            creer('p', { className: 'ccc-cms-aide', textContent: "Coller le code d'accès (adresse en /exec, #, puis la clé)." }), champ,
            creer('div', { className: 'ccc-cms-pied' }, info, creer('button', { type: 'button', className: 'btn btn-primary', textContent: 'Enregistrer', onclick: async () => {
                // Forme "/a/macros/domaine/" réservée aux comptes du domaine : on la ramène à la forme publique
                const m = champ.value.trim().replace(/\/a\/macros\/[^/]+\/s\//, '/macros/s/').match(/^(https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec)#(\S+)$/);
                if (!m) { info.textContent = "Code d'accès incomplet : adresse en /exec, puis #, puis la clé."; return; }
                const ancien = acces();
                await etat.enCours;
                GM_setValue('acces', { url: m[1], cle: m[2] });
                info.textContent = 'Vérification...';
                await actualiser();
                if (!etat.erreur) { fermer(); return; }
                info.textContent = etat.erreur;
                GM_setValue('acces', ancien);
            } })),
        ]);
        champ.focus();
    }

    const lienConfigurer = () => creer('a', { href: '#', textContent: 'Configurer ce Mac', onclick: e => { e.preventDefault(); configurer(); } });

    // Infobulle immédiate (celle du navigateur met une seconde à apparaître)
    function activerBulles() {
        let bulle;
        const fermer = () => { bulle?.remove(); bulle = null; };
        document.addEventListener('mouseover', e => {
            fermer();
            const cible = e.target.closest?.('[data-ccc-cms-bulle]');
            if (!cible) return;
            bulle = creer('div', { className: 'ccc-cms-bulle', textContent: cible.dataset.cccCmsBulle });
            document.body.append(bulle);
            const c = cible.getBoundingClientRect(), b = bulle.getBoundingClientRect();
            bulle.style.left = `${Math.max(6, Math.min(c.left, innerWidth - b.width - 6))}px`;
            bulle.style.top = `${c.bottom + b.height + 8 < innerHeight ? c.bottom + 6 : Math.max(6, c.top - b.height - 6)}px`;
        });
        document.addEventListener('scroll', fermer, { capture: true, passive: true });
        document.addEventListener('mousedown', fermer, true);
    }

    // ================== PAGE D'UNE COMMANDE ==================
    const estCommande = /^\/admin\/ecommerce\/orders\/\d+\/show$/.test(chemin);
    const blocClient = () => estCommande ? [...document.querySelectorAll('fieldset > h4')].find(h => /^(client|customer)$/i.test(texteDe(h)))?.parentElement : null;
    const emailClient = () => cleTexte(blocClient()?.querySelector('a[href^="mailto:"]')?.textContent) || null;

    // Nom et adresses de la commande, pour retrouver un client commenté sous un autre compte
    function ficheClient() {
        const adresses = ['.shipping-address-form', '.billing-address-form'].map(f => ['street', 'complement', 'postcode', 'city'].map(n => document.querySelector(`${f} [name="address[${n}]"]`)?.getAttribute('value') || ''));
        return { email: emailClient(), nom: texteDe(blocClient()?.querySelector('p')), adresses: adresses.filter(a => a.some(Boolean)) };
    }

    const MOTIFS = { 'les deux': 'Même nom et même adresse que', adresse: 'Même adresse que', nom: 'Même nom, autre adresse (à vérifier) :' };

    function rendreCommande() {
        const client = blocClient(), email = emailClient();
        const titre = `${texteDe(client?.querySelector('p'))} - ${email}`;
        if (email) poserIcone(client, 'clients', email, titre);

        const form = document.querySelector('[name="order[commentCCC]"]')?.form;
        if (form && email) {
            const c = lireCache('clients', email), editeur = peutEcrire('clients'), lu = !!c, configure = !!acces();
            // Aucun commentaire, ou réponse pas encore arrivée : rien n'est affiché
            const proches = (c?.proches || []).map(p => ({ ...p, c: lireCache('clients', p.email) })).filter(p => p.c?.texte);
            const modifier = (id, t) => editeur ? () => ouvrirEditeur('clients', id, t) : null;
            const contenu = () => {
                const blocs = [...c?.texte ? [encadre('clients', c, '', modifier(email, titre))] : [],
                    ...proches.map(p => encadre('clients', p.c, `${MOTIFS[p.motif]} ${p.nom} (${p.email})`, modifier(p.email, `${p.nom} - ${p.email}`)))];
                if (blocs.length) return blocs;
                if (!configure) return [lienConfigurer()];
                return !lu && etat.erreur ? [creer('span', { className: 'ccc-cms-info erreur', textContent: etat.erreur })] : [];
            };
            poser(form, ':scope > .ccc-cms-zone', JSON.stringify([c?.texte, c?.le, proches.map(p => [p.email, p.motif, p.c.texte, p.c.le]), editeur, configure, lu || etat.erreur]), () => {
                const x = contenu();
                return x.length ? creer('div', { className: 'ccc-cms-zone' }, creer('strong', { textContent: 'Commentaire CMS' }), ...x) : null;
            }, e => form.append(e));
        }

        for (const n of document.querySelectorAll('table tr .card-number')) {
            const s = serieDeLigne(n.closest('tr'));
            if (!s) continue;
            poserIcone(s.cellule, 'series', s.id, s.titre, s.bloc);
            if (acces()) s.bloc();   // blocs du jeu chargés d'avance, pour une fenêtre de notation immédiate
        }
        isoler(rendreGaranties);
        isoler(rendreScans);
        rendreNotation();
    }

    // ---- Tableau des cartes à la taille de l'écran ----
    // Trop large pour l'écran (Chrome à 150 % pour le GradeReport) : marges des colonnes resserrées, puis réduction juste suffisante.
    // Les noms les plus longs passent sur deux lignes (SERRAGE), pour garder un texte plus gros.
    // Le texte ne descend pas sous TEXTE_MIN_PX à l'écran, sauf si c'est le seul moyen de ne pas dépasser du cadre
    const ajustes = new WeakMap();
    function ajusterTableau() {
        const t = document.querySelector('table tr .card-number')?.closest('table'), cadre = t?.parentElement;
        if (!cadre?.clientWidth) return;
        const c = getComputedStyle(cadre), utile = cadre.clientWidth - parseFloat(c.paddingLeft) - parseFloat(c.paddingRight);
        const zoomChrome = Math.max(0.5, Math.min(3, outerWidth / innerWidth || 1));
        const cle = [utile, zoomChrome.toFixed(2), t.textContent.length, t.querySelectorAll('.btn').length, document.fonts.status].join('|');
        if (ajustes.get(t) === cle) return;
        ajustes.set(t, cle);
        // Largeur nécessaire sans aucun retour à la ligne
        t.classList.remove('ccc-cms-serre');
        Object.assign(t.style, { zoom: '', maxWidth: 'none', width: 'max-content' });
        let voulue = t.offsetWidth;
        if (voulue > utile) { t.classList.add('ccc-cms-serre'); voulue = t.offsetWidth * SERRAGE; }
        const texte = parseFloat(getComputedStyle(t.tBodies[0]?.rows[0]?.cells[0] || t).fontSize);
        Object.assign(t.style, { maxWidth: '', width: '' });
        let zoom = Math.min(1, Math.max(utile / voulue, TEXTE_MIN_PX / (texte * zoomChrome)));
        for (let i = 0; i < 5; i++) {
            t.style.zoom = zoom < 1 ? zoom.toFixed(4) : '';
            const largeur = t.getBoundingClientRect().width;
            if (largeur <= utile + 1) break;
            zoom *= utile / largeur;
        }
    }

    // Boutons de la commande (récapitulatif, factures, étiquettes...) réduits comme le tableau, et jamais hors de leur cadre blanc
    let boutonsAjustes = '';
    function ajusterBoutons() {
        const t = document.querySelector('table tr .card-number')?.closest('table');
        const boutons = [...document.querySelectorAll('fieldset .btn')].filter(b => !b.closest('table, .popin, .popin-wrapper, .ccc-cms-pop') && b.offsetParent);
        const reduction = +(t?.style.zoom || 1);
        const cle = [innerWidth, outerWidth, reduction, boutons.length, boutons.map(b => b.textContent.length).join(), document.fonts.status].join('|');
        if (!boutons.length || cle === boutonsAjustes) return;
        boutonsAjustes = cle;
        for (const b of boutons) b.style.zoom = reduction < 1 ? reduction.toFixed(4) : '';
        // Ce qui dépasse encore à droite du cadre est réduit davantage (deux passes : les boutons d'une même ligne se décalent)
        for (let passe = 0; passe < 2; passe++) {
            for (const b of boutons) {
                const fin = b.closest('fieldset').getBoundingClientRect().right - MARGE_BOUTONS;
                const r = b.getBoundingClientRect();
                if (r.right > fin + 1 && r.width > 0) b.style.zoom = Math.max(0.4, (+(b.style.zoom || 1)) * Math.max(0.4, (fin - r.left) / r.width)).toFixed(4);
            }
        }
    }

    // ---- Cartes à scanner : valeur déclarée de plus de 500 €, ou "Option : Scans" sur une ligne sous la carte ----
    const eurosDe = td => { const m = texteDe(td).replace(/\s/g, '').match(/^(\d+(?:[.,]\d+)?)€$/); return m ? +m[1].replace(',', '.') : 0; };

    function aScan(tr) {
        const iVd = [...(tr.closest('table').tHead?.rows[0]?.cells || [])].findIndex(th => texteDe(th) === 'VD');
        if (eurosDe(tr.cells[iVd]) > SCAN_AU_DELA_DE) return true;
        for (let l = tr.nextElementSibling; l && !l.querySelector('.card-number'); l = l.nextElementSibling) {
            if ([...l.cells].some(td => /^option\s*:\s*scans?$/i.test(texteDe(td)))) return true;
        }
        return false;
    }

    function rendreScans() {
        for (const bouton of document.querySelectorAll('table tr a[data-grade-report]')) {
            const tr = bouton.closest('tr');
            if (!tr.querySelector('.card-number')) continue;
            // Une carte refusée n'a pas d'indicateur
            const oui = !PREPROD && !tr.classList.contains('card-rejected') && aScan(tr);
            poser(bouton.parentElement, ':scope > .ccc-cms-mousse', String(oui), () => {
                if (!oui) return null;
                const e = creer('i', { className: 'ccc-cms-mousse' });
                e.dataset.cccCmsBulle = "Carte avec scan : mettre l'indicateur";
                return e;
            }, e => [...bouton.parentElement.querySelectorAll(':scope > .btn')].at(-1).after(e));
        }
        // Service "Réévaluation" en violet
        for (const n of document.querySelectorAll('table tr .card-number + span:not(.ccc-cms-reeval)')) {
            if (/^(réévaluation|re-?evaluation|crossover)$/i.test(texteDe(n))) n.classList.add('label-color', 'ccc-cms-reeval');
        }
    }

    // Notation enregistrée ou GradeReport généré, y compris après correction d'une erreur : rappel de l'indicateur à poser sur la carte.
    // L'envoi bloqué par le contrôle des notations n'arrive pas jusqu'ici
    function rappelerIndicateur(e) {
        const form = e.target, carte = form.closest?.('.popin-report') && form.getAttribute('action')?.match(/\/cards\/(\d+)\//)?.[1];
        const tr = carte && document.querySelector(`tr a[href$="/cards/${carte}/edit_grade_report"]`)?.closest('tr');
        if (!tr || !aScan(tr) || form.querySelector('[name*="[rejected]"]:checked')) return;
        const b = (form.querySelector('button[type="submit"]') || form).getBoundingClientRect();
        document.querySelector('.ccc-cms-indicateur')?.remove();
        const pop = creer('div', { className: 'ccc-cms-indicateur' }, creer('i'), "Mettre l'indicateur Scan");
        document.body.append(pop);
        // Centré sur le bouton, sans sortir de l'écran
        const placer = (milieu, taille, ecran) => `${Math.max(8, Math.min(milieu - taille / 2, ecran - taille - 8))}px`;
        pop.style.left = placer(b.left + b.width / 2, pop.offsetWidth, innerWidth);
        pop.style.top = placer(b.top + b.height / 2, pop.offsetHeight, innerHeight);
        setTimeout(() => pop.remove(), INDICATEUR_MS);
    }

    // Pastille verte sous le prix des cartes garanties, pour les super admins
    function rendreGaranties() {
        const lignes = [...document.querySelectorAll('table tr')].filter(tr => tr.querySelector('.card-number'));
        const entetes = [...(lignes[0]?.closest('table').tHead?.rows[0]?.cells || [])].map(texteDe), iVd = entetes.indexOf('VD'), iPrix = entetes.lastIndexOf('€');
        if (iVd < 0 || iPrix < 0) return;
        const jour = texteDe(document.querySelector('.order-title')).match(/(\d{2})\/(\d{2})\/(\d{4})/);
        const mode = texteDe(document.querySelector('fieldset > h4 > span.label-color[class*="label-processing-"]'));
        const cartes = lignes.map(tr => ({ type: texteDe(tr.cells[0]).replace(/^\d+\s*/, ''), vd: eurosDe(tr.cells[iVd]), prix: eurosDe(tr.cells[iPrix]) }));
        const montants = peutEcrire('superAdmin') && jour ? calculerGaranties(cartes, mode, `${jour[3]}-${jour[2]}-${jour[1]}`) : [];
        lignes.forEach((tr, i) => {
            const td = tr.cells[iPrix], texte = montants[i] > 0 ? `Ass. VD ${montants[i].toFixed(2).replace('.', ',')}€` : '';
            if (!td || (td.dataset.cccCmsGarantie || '') === texte) return;
            if (texte) td.dataset.cccCmsGarantie = texte; else delete td.dataset.cccCmsGarantie;
        });
    }

    function serieDeLigne(tr) {
        const entetes = [...(tr.closest('table')?.tHead?.rows[0]?.cells || [])].map(texteDe);
        const cellules = [/^(jeu|game)$/i, /^ext\.?$/i, /^code$/i, /^(langue|language)$/i, /^n[º°o]\.?\s*ext|^ext\.?\s*n/i].map(r => tr.cells[entetes.findIndex(t => r.test(t))]);
        const [jeu, nom, code, langue, carte] = cellules.map(texteDe), id = cleSerie(jeu, nom);
        return id && { id, jeu, carte, cellule: cellules[1], titre: `${jeu} - ${nom} - ${TITRE_EXTENSION}`, bloc: () => trouverBloc(jeu, nom, code, langue) };
    }

    let notationVue = null;
    function rendreNotation() {
        const notation = document.querySelector('.popin-report .report-notation'), zone = notation?.parentElement;
        if (!zone) { notationVue = null; return; }
        // Fenêtre ouverte sur une page restée longtemps à l'écran : commentaires relus
        if (notationVue !== zone) { notationVue = zone; if (Date.now() - etat.lu > RELECTURE_MS) actualiser(); }
        const carte = notation.closest('form')?.getAttribute('action')?.match(/\/cards\/(\d+)\//)?.[1];
        const tr = carte && document.querySelector(`tr a[href$="/cards/${carte}/edit_grade_report"]`)?.closest('tr');
        const s = tr && serieDeLigne(tr);
        if (!s) return;
        const mot = [...zone.querySelectorAll(':scope > .report-subtitle')].find(e => e.compareDocumentPosition(notation) & Node.DOCUMENT_POSITION_FOLLOWING);
        const c = lireCache('series', s.id), editeur = peutEcrire('series');
        const b = s.bloc(), cb = b && lireCache('series', b.id);
        // Lignes filtrées sur d'autres cartes : masquées ; s'il ne reste rien, pas d'encadré
        const montre = x => !!x?.texte && !!texteAffiche('series', x.texte, s.carte), serieMontree = montre(c);
        poser(zone, ':scope > .ccc-cms-texte.bloc', JSON.stringify([b?.id, b?.titre, cb?.texte, cb?.le, s.carte]), () => {
            const e = montre(cb) && encadre('series', cb, b.titre, null, s.carte);
            if (e) e.classList.add('bloc');
            return e;
        }, e => (mot || notation).before(e));
        poser(zone, ':scope > .ccc-cms-texte:not(.bloc)', JSON.stringify([s.id, c?.texte, c?.le, editeur, s.carte]),
            () => serieMontree && encadre('series', c, s.titre, editeur ? () => ouvrirEditeur('series', s.id, s.titre, s.bloc) : null, s.carte),
            e => (zone.querySelector(':scope > .ccc-cms-texte.bloc') || mot || notation).before(e));
        if (!mot) return;
        // Commentaire affiché : son crayon suffit, la bulle disparaît
        if (serieMontree) { mot.querySelector(':scope > .ccc-cms-icone')?.remove(); mot.classList.remove('ccc-cms-hote'); } else poserIcone(mot, 'series', s.id, s.titre, s.bloc);
    }

    // ================ JEUX, EXTENSIONS ET BLOCS ================
    async function lirePage(adresse, racine = RACINE) {
        const r = await fetch(`${racine}${adresse}`, { credentials: 'same-origin' });
        if (!r.ok || /\/login/.test(r.url)) throw new Error(`page ${adresse} illisible`);
        return new DOMParser().parseFromString(await r.text(), 'text/html');
    }

    // Les cartes affichent l'abréviation du jeu (POK), les pages des extensions et des blocs son numéro
    async function listerJeux(convient) {
        const connus = GM_getValue('jeux', {});
        if (convient(connus)) return connus;
        const jeux = {};
        for (const tr of (await lirePage('/admin/games/list')).querySelectorAll('table tbody tr')) {
            const n = tr.querySelector('a[href*="/extensions/list"]')?.getAttribute('href').match(/games\/(\d+)\//)?.[1];
            if (n) jeux[n] = texteDe(tr.cells[1]);
        }
        GM_setValue('jeux', jeux);
        return jeux;
    }

    const blocsLus = {}, blocsEssayes = {};

    // Blocs d'un jeu : { noms: extension -> [[bloc, code, langues]], numeros: bloc -> numéro dans le CMS }
    async function lireBlocs(jeu) {
        const jeux = await listerJeux(j => Object.values(j).includes(jeu));
        const n = Object.keys(jeux).find(k => jeux[k] === jeu);
        if (!n) throw new Error(`jeu ${jeu} introuvable`);
        const [extensions, liste] = await Promise.all([lirePage(`/admin/games/${n}/extensions/list`), lirePage(`/admin/games/${n}/blocks/list`)]);
        const entetes = [...extensions.querySelectorAll('table thead th')].map(texteDe), col = r => entetes.findIndex(t => r.test(t));
        const [iNom, iBloc, iCode, iLangue] = [/^(nom|name)$/i, /bloc/i, /code/i, /lang/i].map(col);
        if (iNom < 0 || iBloc < 0) throw new Error('colonnes de la liste des extensions non reconnues');
        const noms = {}, numeros = {};
        for (const tr of extensions.querySelectorAll('table tbody tr')) {
            if (tr.cells.length > iBloc) (noms[cleTexte(texteDe(tr.cells[iNom]))] ||= []).push([texteDe(tr.cells[iBloc]), cleTexte(texteDe(tr.cells[iCode])), texteDe(tr.cells[iLangue])]);
        }
        for (const a of liste.querySelectorAll('table tbody a[href$="/edit"]')) {
            const m = a.getAttribute('href').match(/blocks\/(\d+)\/edit/);
            if (m) numeros[texteDe(a.closest('tr').cells[0])] = m[1];
        }
        return { le: Date.now(), noms, numeros };
    }

    function trouverBloc(jeu, nom, code, langue) {
        const d = blocsLus[jeu] ||= GM_getValue(`blocs-${jeu}`, null), lignes = d?.noms[cleTexte(nom)];
        // Liste absente, ancienne, ou extension créée depuis : relue, au plus une fois toutes les 10 min
        if ((!lignes || Date.now() - d.le > BLOCS_VALABLES_MS) && !(Date.now() - blocsEssayes[jeu] < 6e5)) {
            blocsEssayes[jeu] = Date.now();
            lireBlocs(jeu).then(x => { blocsLus[jeu] = x; GM_setValue(`blocs-${jeu}`, x); rendre(); }).catch(e => console.warn('[CCC personnalisation]', e));
        }
        const bloc = lignes && choisirBloc(lignes, code, langue), numero = bloc && d.numeros[bloc];
        return numero ? { id: idBloc(numero, jeu, bloc), titre: `${jeu} - ${bloc} - ${TITRE_BLOC}` } : null;
    }

    const idBloc = (numero, jeu, nom) => cleBloc(numero, jeu, nom, Object.keys(GM_getValue('series', {})));

    // ============ PAGES DES EXTENSIONS ET DES BLOCS ============
    const [, jeuId, extId] = chemin.match(/^\/admin\/games\/(\d+)\/(?:extensions\/(?:(\d+)\/edit|list)|blocks\/\d+\/edit)$/) || [];
    const blocId = chemin.match(/\/blocks\/(\d+)\/edit$/)?.[1];
    let jeu = null;

    async function trouverJeu() {
        jeu = (await listerJeux(j => jeuId in j))[jeuId];
        if (!jeu) throw new Error(`jeu ${jeuId} introuvable dans la liste des jeux`);
    }

    function rendreListeExtensions() {
        const table = document.querySelector('table.dataTable');
        if (!jeu || !table?.tHead) return;
        const iNom = [...table.tHead.rows[0].cells].findIndex(t => /^(nom|name)$/i.test(texteDe(t)));
        if (iNom < 0) return;
        for (const tr of table.tBodies[0].rows) {
            if (!tr.querySelector('a[href*="/extensions/"]')) continue;
            const nom = texteDe(tr.cells[iNom]), id = cleSerie(jeu, nom);
            if (id) poserIcone(tr.cells[iNom], 'series', id, `${jeu} - ${nom} - ${TITRE_EXTENSION}`);
        }
    }

    let fiche = null;
    function rendreFiche() {
        const champNom = document.querySelector(blocId ? '[name="card_block[name]"]' : '[name="card_extension[name]"]'), form = champNom?.form;
        if (!jeu || !form) return;
        fiche ||= construireFiche(form, champNom.defaultValue);
        if (blocId && !lireCache('series', fiche.id)) fiche.id = idBloc(blocId, jeu, champNom.defaultValue);
        const c = lireCache('series', fiche.id), editeur = peutEcrire('series');
        fiche.edition.style.display = editeur ? '' : 'none';
        // Un texte en cours de saisie n'est jamais écrasé par une relecture
        if (editeur && contenuUtile('series', fiche.saisie.lire()) === fiche.initial) {
            const u = contenuUtile('series', c?.texte);
            if (fiche.initial !== u) fiche.saisie.charger(u);
            Object.assign(fiche, { initial: u, vu: c?.le || 0 });
        }
        const etiquette = JSON.stringify([editeur, c?.texte, c?.le, !!acces(), etat.erreur]);
        if (fiche.lecture.dataset.etat === etiquette) return;
        fiche.lecture.dataset.etat = etiquette;
        const vue = editeur ? null : c?.texte ? encadre('series', c, fiche.titre) : !acces() ? lienConfigurer()
            : etat.erreur ? creer('span', { className: 'ccc-cms-info erreur', textContent: etat.erreur }) : null;
        fiche.lecture.replaceChildren(...vue ? [vue] : []);
        fiche.zone.style.display = editeur || vue ? '' : 'none';
    }

    function construireFiche(form, nom) {
        const saisie = creerSaisie('series'), info = creer('span', { className: 'ccc-cms-info' }), lecture = creer('div');
        saisie.charger('');
        const valider = creer('button', { type: 'button', className: 'btn btn-primary', textContent: 'Enregistrer le commentaire' });
        const titre = `${jeu} - ${nom} - ${blocId ? TITRE_BLOC : TITRE_EXTENSION}`;
        const edition = creer('div', {}, creer('label', { className: 'control-label', textContent: 'Commentaire CMS' }),
            creer('p', { className: 'ccc-cms-aide', textContent: `Affiché au-dessus de "Notation" pour toutes les cartes de ${blocId ? 'ce bloc' : 'cette extension'}. S'enregistre à part du bouton "Valider" ci-dessus.` }),
            ...saisie.noeuds, creer('div', { className: 'ccc-cms-pied' }, info, valider));
        const zone = creer('div', { className: 'ccc-cms-fiche' }, lecture, edition);
        const f = { id: blocId ? idBloc(blocId, jeu, nom) : cleSerie(jeu, nom), titre, saisie, lecture, edition, zone, initial: '', vu: 0 };
        const dire = (m, classe = '') => { info.textContent = m; info.className = `ccc-cms-info ${classe}`; };
        saisie.changement.avertir = () => dire('');
        valider.onclick = async () => {
            const envoye = contenuUtile('series', saisie.lire());
            if (envoye === f.initial) { dire('Aucun changement à enregistrer'); return; }
            valider.disabled = true;
            dire('Enregistrement...');
            try {
                const c = await enregistrer('series', f.id, envoye, f.vu);
                Object.assign(f, { initial: envoye, vu: c?.le || 0 });
                dire(c ? 'Commentaire enregistré' : 'Commentaire supprimé', 'ok');
            } catch (e) {
                if ('actuel' in e) f.vu = e.actuel?.le || 0;
                dire('actuel' in e ? messageConflit(e) : e.message, 'erreur');
            }
            valider.disabled = false;
        };
        form.append(zone);
        return f;
    }

    // ============ LISTES LONGUES : COMMANDES, CARTES ET CLIENTS ============
    // Forme de départ de chaque liste ; ensuite, celle du dernier affichage sur ce Mac
    const LISTES = {
        '/admin/ecommerce/orders': {
            memoire: 'gabarit', titres: ['Numéro de commande', 'Date', 'Prénom', 'Nom', 'Total', 'Item', 'Traitement', 'Status', 'Status Livraison', 'Livraison', 'Commentaire CCC', 'Actions'],
            largeurs: [103, 58, 99, 102, 53, 25, 77, 55, 72, 128, 112, 41], filtres: [0, 2, 3, 6, 7, 8, 9, 10], haut: 90, entete: 62, filtre: 58, ligne: 57, nombre: 50,
        },
        '/admin/card-order-items': {
            memoire: 'gabarit-cartes', titres: ['Commande n°', 'Date Commande', 'Client', 'Nº certif.', 'Certifié par', 'Certifié le', 'Jeu', 'Langue', 'Nom', 'Ext.', 'Code', 'Nº ext.', 'Année', 'S.1', 'S.2', 'S.3', 'S.4', 'Note finale', 'VD', 'Refusée'],
            largeurs: [126, 117, 135, 117, 111, 114, 95, 95, 127, 157, 105, 106, 89, 95, 149, 95, 95, 85, 99, 95], filtres: [...Array(20).keys()], haut: 104, entete: 62, filtre: 58, ligne: 65, nombre: 50,
        },
        '/admin/ecommerce/customers': {
            memoire: 'gabarit-clients', titres: ['Prénom', 'Nom', 'Addresse email', 'Status', 'Actions'],
            largeurs: [374, 354, 447, 174, 121], filtres: [0, 1, 2, 3], haut: 104, entete: 39, filtre: 58, ligne: 58, nombre: 50,
        },
    };
    const liste = LISTES[chemin];

    async function pageListe() {
        const racine = document.documentElement;
        let squelette;
        racine.classList.add('ccc-cms-charge');
        const devoiler = () => { racine.classList.remove('ccc-cms-charge'); squelette?.remove(); squelette = null; };
        setTimeout(devoiler, ATTENTE_MAX_MS);
        try {
            const zone = await attendre(() => document.querySelector('#datatable'));
            if (!zone) return;
            squelette = construireSquelette();
            zone.before(squelette);
            if (chemin === '/admin/ecommerce/orders') isoler(() => majRetards(squelette));
            // Prête quand les lignes ET les listes de filtres du CMS sont en place
            const table = await attendre(() => {
                const t = zone.querySelector('.dataTables_wrapper table');
                return t?.tBodies[0]?.rows.length && t.tHead.querySelector('.chosen-container') ? t : null;
            });
            if (!table) return;
            devoiler();
            memoriser(zone, table);
            // Filtre, tri, page suivante : les lignes sont redemandées au CMS, barres animées à leur place
            let secours;
            const finir = () => { clearTimeout(secours); table.classList.remove('ccc-cms-relit'); };
            unsafeWindow.jQuery(table).on('preXhr.dt', () => { table.classList.add('ccc-cms-relit'); clearTimeout(secours); secours = setTimeout(finir, ATTENTE_MAX_MS); }).on('draw.dt error.dt', finir);
            // Après la liste, pour ne pas la ralentir. Droits relus dans le Sheets avant toute vérification
            if (chemin === '/admin/ecommerce/orders' && !PREPROD) actualiser().then(() => { majRetards(zone); if (retards) return verifierRetards(); }).catch(e => console.error('[CCC personnalisation]', e));
        } finally { devoiler(); }
    }

    // ================= COMMANDES EN RETARD =================
    // Commandes "Traitement" et "Traitement 2" dont la date de fin de traitement est passée.
    // La date n'est que dans la page de chaque commande : elle est lue une fois puis gardée sur le Mac.
    // En Traitement 2, elle est modifiable : relue à chaque vérification.
    let retards = null;
    const REGLE_RETARDS = 2;   // à augmenter quand la règle change : la liste du jour est alors refaite une fois
    const jourLocal = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const joursEntre = (a, b) => Math.round((new Date(`${b}T12:00`) - new Date(`${a}T12:00`)) / 864e5);

    function lireFin(page) {
        const champ = page.querySelector('[name="order[reprocessingEstimatedEndDate]"]');
        if (champ) return champ.getAttribute('value') || null;
        const m = [...page.querySelectorAll('fieldset')].map(texteDe).join(' ').match(/Fin de traitement[^\d]{0,30}(\d{2})\/(\d{2})\/(\d{4})/i);
        return m ? `${m[3]}-${m[2]}-${m[1]}` : null;
    }

    async function listerEnTraitement() {
        // "processing" renvoie aussi "reprocessing" (Traitement 2)
        const r = await fetch('/fr/admin/ecommerce/orders', { method: 'POST', credentials: 'same-origin', headers: { 'X-Requested-With': 'XMLHttpRequest' },
            body: new URLSearchParams({ _dt: 'OrderDatatable', draw: 1, start: 0, length: 5000, 'columns[7][search][value]': 'processing' }) });
        let j;
        try { j = await r.json(); } catch { throw new Error('liste des commandes illisible (session expirée ?)'); }
        if (!Array.isArray(j.data)) throw new Error('liste des commandes illisible');
        const lire = h => { const e = new DOMParser().parseFromString(h || '', 'text/html').body; return { texte: texteDe(e), classe: e.querySelector('span')?.className || '' }; };
        return j.data.map(d => ({ numero: lire(String(d.number)).texte, client: lire(`${d.firstName || ''} ${d.lastName || ''}`).texte, mode: lire(d.processingType), statut: lire(d.state), livraison: lire(d.shippingMethod), commentaire: lire(d.commentCcc).texte }))
            .filter(c => /label-(re)?processing(?![\w-])/.test(c.statut.classe));
    }

    async function verifierRetards(force) {
        const enregistre = GM_getValue('retards', null);
        // Une seule vérification automatique par jour, à la première ouverture de la liste. Ensuite : bouton "Actualiser"
        if (retards.enCours || (!force && enregistre?.jour === jourLocal(new Date()) && enregistre.regle === REGLE_RETARDS)) return;
        // Un seul onglet travaille à la fois
        if (Date.now() - GM_getValue('retardsVerrou', 0) < 20000) {
            retards.message = 'Vérification en cours dans un autre onglet...';
            rendreRetards();
            // Repris ici si l'autre onglet se ferme sans finir
            clearTimeout(retards.reprise);
            retards.reprise = setTimeout(() => { if (retards) { retards.message = ''; rendreRetards(); verifierRetards(force && GM_getValue('retards', null)?.le === enregistre?.le); } }, 3000);
            return;
        }
        const verrouiller = () => { if (Date.now() - retards.verrou > 5000) GM_setValue('retardsVerrou', retards.verrou = Date.now()); };
        Object.assign(retards, { enCours: true, verrou: 0, erreur: '', message: 'Vérification...' });
        verrouiller();
        const battement = setInterval(verrouiller, 5000), liberer = () => GM_setValue('retardsVerrou', 0);
        addEventListener('pagehide', liberer);
        rendreRetards();
        try {
            const commandes = await listerEnTraitement(), aujourdhui = jourLocal(new Date());
            const connues = GM_getValue('finsTraitement', {}), fins = {}, lues = {};
            const enTraitement2 = c => /reprocessing/.test(c.statut.classe);
            // Ultra-Express à expédier : part le lendemain de sa date de fin, donc en retard à partir de 2 jours. En main propre : dès 1 jour
            const expedieeLendemain = c => /ultra-express/i.test(`${c.mode.classe} ${c.mode.texte}`) && !!c.livraison.texte && !/main[\s-]propre/i.test(`${c.livraison.classe} ${c.livraison.texte}`);
            const depassee = c => !!fins[c.numero] && joursEntre(fins[c.numero].fin, aujourdhui) > (expedieeLendemain(c) ? 1 : 0);
            for (const c of commandes) {
                const k = connues[c.numero];
                // Date de Traitement 2 jamais réutilisée : elle ne vaut plus si la commande repasse en Traitement
                if (k && !k.t2 && !enTraitement2(c) && k.mode === c.mode.texte) fins[c.numero] = k;
            }
            let illisibles = 0;
            const lireToutes = async (file, annoncer) => {
                const total = file.length;
                let faites = 0;
                file = [...file];
                await Promise.all(Array.from({ length: LECTURES_PARALLELES }, async () => {
                    while (file.length) {
                        const c = file.shift();
                        try {
                            const page = await lirePage(`/admin/ecommerce/orders/${c.numero}/show`, '/fr'), fin = lireFin(page);
                            lues[c.numero] = { ...compterCartes(page), fin };
                            if (fin) fins[c.numero] = { fin, mode: c.mode.texte, t2: enTraitement2(c) }; else delete fins[c.numero];
                        } catch { illisibles++; }
                        faites++;
                        if (annoncer && total > 40 && faites % 5 === 0) { retards.message = `Première lecture : ${faites} / ${total} commandes`; rendreRetards(); }
                        // Page quittée en cours de route : le travail déjà fait est gardé
                        if (faites % 40 === 0) GM_setValue('finsTraitement', { ...connues, ...fins });
                    }
                }));
            };
            await lireToutes(commandes.filter(c => !fins[c.numero]), true);
            // Date et avancement confirmés pour celles qui seront affichées
            await lireToutes(commandes.filter(c => depassee(c) && !lues[c.numero]), false);
            GM_setValue('finsTraitement', fins);
            const lignes = commandes.filter(c => depassee(c) || (lues[c.numero] && !lues[c.numero].fin))
                .map(c => ({ ...c, fin: fins[c.numero]?.fin || '', total: lues[c.numero]?.total, traitees: lues[c.numero]?.traitees }))
                .sort((a, b) => (a.fin || '9').localeCompare(b.fin || '9') || a.numero.localeCompare(b.numero));
            GM_setValue('retards', { le: Date.now(), jour: aujourdhui, regle: REGLE_RETARDS, lignes, illisibles });
        } catch (e) {
            console.warn('[CCC personnalisation]', e);
            retards.erreur = `Vérification impossible : ${e.message}`;
        }
        clearInterval(battement);
        removeEventListener('pagehide', liberer);
        liberer();
        Object.assign(retards, { enCours: false, message: '' });
        rendreRetards();
    }

    // Réservé aux comptes autorisés pour les commentaires d'extensions
    function majRetards(avant) {
        const autorise = !PREPROD && peutEcrire('series');
        if (autorise && !retards) poserRetards(avant);
        if (!autorise && retards) { retards.bloc.remove(); retards = null; }
    }

    function poserRetards(avant) {
        const titre = creer('b'), etatTexte = creer('span', { className: 'ccc-cms-info etat' }), cadre = creer('div', { className: 'cadre' });
        const relire = creer('button', { type: 'button', className: 'btn btn-default', textContent: 'Actualiser', onclick: () => verifierRetards(true) });
        const lien = action => creer('button', { type: 'button', className: 'ccc-cms-lien', onclick: action });
        const plier = lien(() => { GM_setValue('retardsPlie', !GM_getValue('retardsPlie', false)); rendreRetards(); });
        const voir = lien(() => { retards.voirMasquees = !retards.voirMasquees; if (retards.voirMasquees) GM_setValue('retardsPlie', false); rendreRetards(); });
        const bloc = creer('div', { className: 'ccc-cms-retards' }, creer('div', {}, titre, voir, etatTexte, relire, plier), cadre);
        retards = { bloc, titre, etatTexte, cadre, relire, plier, voir, voirMasquees: false, enCours: false, verrou: 0, message: '', erreur: '' };
        rendreRetards();
        avant.before(bloc);
        GM_addValueChangeListener('retards', (_, __, ___, ailleurs) => { if (ailleurs && retards) { retards.message = ''; rendreRetards(); } });
        GM_addValueChangeListener('retardsMasquees', (_, __, ___, ailleurs) => { if (ailleurs && retards) rendreRetards(); });
    }

    // Commandes masquées sur ce Mac : numéro -> date du masquage
    const lireMasquees = () => Object.fromEntries(Object.entries(GM_getValue('retardsMasquees', {})).filter(([, le]) => Date.now() - le < JOURS_MASQUEE * 864e5));

    function masquerRetard(numero, masquer) {
        const m = lireMasquees();
        if (masquer) m[numero] = Date.now(); else delete m[numero];
        GM_setValue('retardsMasquees', m);
        rendreRetards();
    }

    function rendreRetards() {
        const d = GM_getValue('retards', null), plie = GM_getValue('retardsPlie', false), aujourdhui = jourLocal(new Date());
        const masquees = lireMasquees(), visibles = d?.lignes.filter(l => !masquees[l.numero]) || [], cachees = d?.lignes.filter(l => masquees[l.numero]) || [];
        const enRetard = visibles.filter(l => l.fin), sansDate = visibles.filter(l => !l.fin);
        if (!cachees.length) retards.voirMasquees = false;
        const lignes = [...enRetard, ...sansDate, ...retards.voirMasquees ? cachees : []];
        const pl = (n, un, plusieurs) => `${n} ${n > 1 ? plusieurs : un}`;
        retards.titre.textContent = !d ? 'Commandes en retard'
            : `${enRetard.length ? `${pl(enRetard.length, 'commande en retard', 'commandes en retard')}` : 'Aucune commande en retard'}${sansDate.length ? ` - ${sansDate.length} sans date de fin` : ''}`;
        retards.etatTexte.textContent = retards.message || retards.erreur
            || (d ? `Vérifié ${dateCourte(new Date(d.le), new Date()).replace(/^[AH]/, x => x.toLowerCase())}${d.illisibles ? ` - ${pl(d.illisibles, 'commande illisible', 'commandes illisibles')}` : ''}` : '');
        retards.etatTexte.classList.toggle('erreur', !retards.message && !!(retards.erreur || d?.illisibles));
        retards.relire.disabled = retards.enCours;
        retards.plier.innerHTML = `<svg viewBox="0 0 10 10" width="10" height="10" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${plie ? 'M2 3.5 5 6.5 8 3.5' : 'M2 6.5 5 3.5 8 6.5'}"/></svg> ${plie ? 'Déplier' : 'Replier'}`;
        retards.plier.style.display = lignes.length ? '' : 'none';
        retards.cadre.style.display = lignes.length && !plie ? '' : 'none';
        retards.voir.textContent = retards.voirMasquees ? 'Cacher les masquées' : `Voir ${pl(cachees.length, 'masquée', 'masquées')}`;
        retards.voir.style.display = cachees.length ? '' : 'none';
        const etiquette = JSON.stringify([d?.le, aujourdhui, lignes.map(l => l.numero), Object.keys(masquees)]);
        if (retards.cadre.dataset.etat === etiquette) return;
        retards.cadre.dataset.etat = etiquette;
        const badge = x => creer('span', { className: x.classe, textContent: x.texte });
        retards.cadre.replaceChildren(creer('table', {},
            creer('thead', {}, creer('tr', {}, ...['Commande', 'Client', 'Traitement', 'Statut', 'Fin de traitement', 'Retard', 'Cartes traitées', 'Commentaire CCC', ''].map(t => creer('th', { textContent: t })))),
            creer('tbody', {}, ...lignes.map(l => {
                const com = creer('td', { className: 'com', textContent: l.commentaire }), masquee = !!masquees[l.numero];
                const bouton = creer('button', { type: 'button', className: 'ccc-cms-lien', textContent: masquee ? 'Réafficher' : 'Masquer', onclick: () => masquerRetard(l.numero, !masquee) });
                bouton.dataset.cccCmsBulle = masquee ? `Masquée jusqu'au ${new Date(masquees[l.numero] + JOURS_MASQUEE * 864e5).toLocaleDateString('fr-FR')}` : `Masquer pendant ${JOURS_MASQUEE} jours sur ce Mac`;
                if (l.commentaire) com.dataset.cccCmsBulle = l.commentaire;
                return creer('tr', { className: masquee ? 'masquee' : '' }, creer('td', {}, creer('a', { href: `${RACINE}/admin/ecommerce/orders/${l.numero}/show`, target: '_blank', rel: 'noopener', textContent: l.numero })),
                    creer('td', { textContent: l.client }), creer('td', {}, badge(l.mode)), creer('td', {}, badge(l.statut)),
                    creer('td', {}, l.fin ? creer('span', { className: 'fin', textContent: l.fin.split('-').reverse().join('/') }) : creer('span', { className: 'vide', textContent: 'Non renseignée' })),
                    creer('td', { textContent: l.fin ? pl(joursEntre(l.fin, aujourdhui), 'jour', 'jours') : '' }),
                    creer('td', { textContent: l.total === undefined ? '' : `${l.traitees} / ${l.total}` }), com, creer('td', {}, bouton));
            }))));
    }

    function attendre(chercher) {
        return new Promise(ok => {
            const debut = Date.now();
            (function voir() {
                const e = chercher();
                if (e || Date.now() - debut > ATTENTE_MAX_MS) return ok(e || null);
                setTimeout(voir, 30);
            })();
        });
    }

    // Vue d'attente : mêmes colonnes, largeurs et hauteurs que le dernier affichage sur ce Mac
    function construireSquelette() {
        const g = GM_getValue(liste.memoire, null) || liste;
        const total = g.largeurs.reduce((a, b) => a + b, 0), iCom = g.titres.findIndex(t => /comment/i.test(t));
        const barre = largeur => { const b = creer('span', { className: 'ccc-cms-onde' }); b.style.width = `${largeur}%`; return b; };
        const t = creer('table', { className: 'table table-striped table-bordered data-table no-footer dataTable' },
            creer('colgroup', {}, ...g.largeurs.map(l => { const c = creer('col'); c.style.width = `${100 * l / total}%`; return c; })),
            creer('thead', {}, creer('tr', {}, ...g.titres.map(x => creer('th', { textContent: x }))),
                creer('tr', {}, ...g.titres.map((_, i) => creer('td', {}, ...(g.filtres.includes(i) ? [barre(90)] : []))))),
            creer('tbody', {}, ...Array.from({ length: g.nombre }, (_, k) => {
                const tr = creer('tr', { className: k % 2 ? 'even' : 'odd' }, ...g.titres.map((_, i) => creer('td', {}, barre(i === iCom ? 0 : 55 + (k * 7 + i * 13) % 35))));
                tr.style.height = `${g.ligne}px`;
                return tr;
            })));
        t.tHead.rows[0].style.height = `${g.entete}px`;
        t.tHead.rows[1].style.height = `${g.filtre}px`;
        const d = creer('div', { className: 'ccc-cms-squelette' }, t);
        d.style.paddingTop = `${g.haut}px`;
        d.setAttribute('aria-busy', 'true');
        return d;
    }

    function memoriser(zone, table) {
        const [e, f] = table.tHead.rows, lignes = [...table.tBodies[0].rows].filter(tr => tr.id);
        if (!e?.offsetWidth || !f || lignes.length < 10) return;
        const hauteurs = lignes.map(tr => tr.offsetHeight).sort((a, b) => a - b);
        GM_setValue(liste.memoire, {
            titres: [...e.cells].map(texteDe), largeurs: [...e.cells].map(c => c.offsetWidth),
            filtres: [...f.cells].flatMap((c, i) => c.querySelector('input, select') ? [i] : []),
            haut: Math.round(table.getBoundingClientRect().top - zone.getBoundingClientRect().top),
            entete: e.offsetHeight, filtre: f.offsetHeight, ligne: hauteurs[hauteurs.length >> 1], nombre: Math.min(lignes.length, 50),
        });
    }

    // Menus déroulants : le coin du haut s'arrondit du côté où le menu dépasse de son bouton
    function arrondirMenu(e) {
        const menu = e.target.closest?.('.dropdown, li, .btn-group')?.querySelector(':scope > .dropdown-menu'), ouvreur = menu?.parentElement.querySelector(':scope > .dropdown-toggle, :scope > a, :scope > button');
        if (!ouvreur) return;
        const mesurer = () => {
            const m = menu.getBoundingClientRect(), o = ouvreur.getBoundingClientRect(), marge = 3;
            if (!m.width) return;
            menu.classList.toggle('ccc-cms-depasse-droite', m.right > o.right + marge);
            menu.classList.toggle('ccc-cms-depasse-gauche', m.left < o.left - marge);
        };
        mesurer();
        // Menu pas encore ouvert au moment du clic ou du survol
        requestAnimationFrame(mesurer);
        setTimeout(mesurer, 60);
    }
    for (const t of ['mouseover', 'click', 'focusin']) document.addEventListener(t, arrondirMenu);

    // ============ ONGLETS : ICÔNES ET TITRE DES COMMANDES ============
    // Couleur de l'icône selon le mode (fin de la classe "label-processing-..._mode")
    const COULEURS_MODE = {
        'economic': 'rgb(68, 218, 255)',       // Économique
        'express': 'rgb(255, 130, 231)',       // Express
        'super-express': 'rgb(215, 35, 255)',  // Super-Express
        'ultra-express': '#eaff00',            // Ultra-Express : jaune fluo
    };

    // Logo CCC (tracé SVG officiel, zone de 243.07 x 255.32)
    // Hauteur du logo dans le rond de 64 px
    const HAUTEUR_LOGO = 40;
    // Épaisseur de la ligne de statut, en px sur 64
    const HAUTEUR_LIGNE = 9;

    // Couleur du statut, lue sur son badge dans la page.
    // Une livraison "Expédiée" est prioritaire sur le statut de la commande.
    function couleurStatut() {
        const badge = document.querySelector('fieldset span.label-shipped')
            || document.querySelector('fieldset > h4 > span.label-color:not([class*="label-processing-"])');
        const couleur = badge && getComputedStyle(badge).backgroundColor;
        // Pas de badge ou badge sans fond : pas de ligne
        return couleur && couleur !== 'rgba(0, 0, 0, 0)' ? couleur : null;
    }

    // Avancement des cartes : 'tout' (toutes traitées), 'partiel', ou null (aucune traitée / pas de carte).
    // Une carte est traitée si elle a un numéro de certification ou si elle est en refus (ligne rouge).
    function avancementCartes() {
        const { total, traitees } = compterCartes(document);
        return !total || !traitees ? null : traitees === total ? 'tout' : 'partiel';
    }

    function compterCartes(page) {
        const lignes = [...page.querySelectorAll('tr')].filter(tr => tr.querySelector('.card-number'));
        const iCertif = Math.max(1, [...page.querySelectorAll('table thead th')].findIndex(th => /certif/i.test(th.textContent)));
        return { total: lignes.length, traitees: lignes.filter(tr => tr.classList.contains('card-rejected') || texteDe(tr.children[iCertif])).length };
    }

    // Petite pastille en haut à droite de l'icône (rayon 9 sur 64)
    function dessinerPastille(ctx, avancement) {
        const r = 9, cx = 64 - r, cy = r, k = r / 15;
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        if (avancement === 'tout') {
            // Pastille verte + V blanc
            ctx.beginPath();
            ctx.arc(cx, cy, r, 0, 2 * Math.PI);
            ctx.fillStyle = '#1fa83a';
            ctx.fill();
            ctx.strokeStyle = '#fff';
            ctx.lineWidth = 4.5 * k;
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            ctx.beginPath();
            ctx.moveTo(cx - 6.5 * k, cy + 0.5 * k);
            ctx.lineTo(cx - 2 * k, cy + 5 * k);
            ctx.lineTo(cx + 7 * k, cy - 5 * k);
            ctx.stroke();
        } else {
            // Cercle à moitié rempli (en cours)
            ctx.beginPath();
            ctx.arc(cx, cy, r, 0, 2 * Math.PI);
            ctx.fillStyle = '#fff';
            ctx.fill();
            ctx.beginPath();
            ctx.moveTo(cx, cy);
            ctx.arc(cx, cy, r - 3 * k, -Math.PI / 2, Math.PI / 2);
            ctx.closePath();
            ctx.fillStyle = '#f08a00';
            ctx.fill();
            ctx.lineWidth = 2 * k;
            ctx.strokeStyle = '#f08a00';
            ctx.beginPath();
            ctx.arc(cx, cy, r - k, 0, 2 * Math.PI);
            ctx.stroke();
        }
    }

    // Icône d'onglet : rond plein de la couleur du mode (indépendant du titre)
    function colorerOnglet() {
        const badge = document.querySelector('fieldset > h4 > span[class*="label-processing-"]');
        const mode = badge?.className.match(/label-processing-[^\s_]+_([\w-]+)/)?.[1];
        const couleur = COULEURS_MODE[mode];
        // Mode inconnu : icône classique
        if (!couleur) { poserIconeOnglet(iconePage()); return; }

        const canvas = creer('canvas', { width: 64, height: 64 }), ctx = canvas.getContext('2d');
        // Avec une ligne de statut, le rond est réduit pour lui laisser la place
        const ligne = couleurStatut();
        const rayon = ligne ? 26 : 32;

        ctx.fillStyle = couleur;
        ctx.beginPath();
        ctx.arc(32, rayon, rayon, 0, 2 * Math.PI);
        ctx.fill();

        if (ligne) {
            ctx.fillStyle = ligne;
            ctx.fillRect(0, 64 - HAUTEUR_LIGNE, 64, HAUTEUR_LIGNE);
        }

        // Logo blanc en Super-Express, noir sinon
        dessinerLogo(ctx, 32, rayon, HAUTEUR_LOGO * rayon / 32, mode === 'super-express' ? '#fff' : '#000');

        const avancement = avancementCartes();
        if (avancement) dessinerPastille(ctx, avancement);

        poserIconeOnglet(canvas.toDataURL('image/png'));
    }

    function dessinerLogo(ctx, cx, cy, hauteur, couleur) {
        const echelle = hauteur / 255.32;
        ctx.save();
        ctx.translate(cx - (243.07 * echelle) / 2, cy - hauteur / 2);
        ctx.scale(echelle, echelle);
        ctx.fillStyle = couleur;
        ctx.fill(new Path2D(LOGO_CCC));
        ctx.restore();
    }

    function poserIconeOnglet(adresse) {
        document.querySelectorAll('link[rel~="icon"]').forEach(l => l.remove());
        document.head.append(creer('link', { rel: 'icon', href: PREPROD ? iconePreprod(adresse) : adresse }));
    }

    // Icônes des autres pages : dessins de CCC (SVG), centrés dans un carré. Le noir passe en blanc si le Mac est en mode sombre.
    const ICONES_PAGES = {
        '/admin/card-order-items/scans': '<svg xmlns="http://www.w3.org/2000/svg" viewBox="-3.05 0 224 224"><defs><style>.st0{stroke-linecap:round;stroke-linejoin:round;stroke-width:10px;}.st0,.st1,.st2{fill:none;}.st0,.st2{stroke:#c46fbc;}.st1{stroke:#000;stroke-width:12.5px;}.st1,.st2{stroke-miterlimit:10;}.st2{stroke-width:9.9px;}@media(prefers-color-scheme:dark){.st1{stroke:#fff}path{fill:#fff}}</style></defs><g><circle class="st2" cx="181.8" cy="36.1" r="30.1"/><path class="st0" d="M169.2,39.3l7.8,7.8,17.4-17.4"/></g><path class="st1" d="M176.1,93.6h-29.1v-6c0-11.9-9.6-21.5-21.5-21.5h-54.2c-11.9,0-21.5,9.6-21.5,21.5v6h-29.1c-8,0-14.5,6.5-14.5,14.5v95.1c0,8,6.5,14.5,14.5,14.5h155.3c8,0,14.5-6.5,14.5-14.5v-95.2c0-8-6.5-14.5-14.5-14.5Z"/><path d="M138.8,123.1c.6.2,1.1.8,1.1,1.5v14.4c0,.8,0,.8-.8.8h-10.3c-.7,0-.8,0-.8-.8,0-2.3,0-4.6,0-7s0-.4-.5-.6c0,0-6.6-2.2-6.6-2.2-.7-.3-1-.3-1.3.2l-15.4,21.2c-.9,1.2-.9,1.2,0,2.4l15.5,21.3c.2.3.6.4.9.3,2.2-.7,4.4-1.4,6.6-2.1.6-.2.9-.7,1-1.3,0-2.1,0-4.3,0-6.4,0-.7,0-.8.8-.8h10.3c.7,0,.8,0,.8.8v14.7c0,.6-.4,1-.9,1.2l-52.6,17.1c-.7.2-.8.2-1.2-.4l-32.3-44.4c-.8-1.1-.8-1.1,0-2.3,0,0,31.9-43.8,32.3-44.4s.5-.6,1.1-.4l52.5,17h0ZM89.3,184.3c.2.3.5.2.7.2,1.2-.3,2.4-.7,3.6-1.1-.2-.2-.3-.4-.4-.5-7.3-10-14.6-20-21.8-30-.6-.9-.6-1,0-1.9l22.2-30.6c-1.1-.3-2.1-.7-3.1-1-.9-.3-1.1-.2-1.6.5l-22.7,31.1c-.5.7-.5,1,0,1.7l23.1,31.6h0ZM90.3,152.9c-.7-.9-.7-1,0-1.9l18.6-25.6-4-1.3c0,0-.2,0-.2,0l-19.6,26.9c-.5.7-.5,1,0,1.7l19.4,26.7c.2.3.4.3.7.2.4-.1.7-.3,1.1-.4.9-.3,1.7-.6,2.6-.9l-18.6-25.5h0Z"/></svg>',
        '/admin/card-scan-imports': '<svg xmlns="http://www.w3.org/2000/svg" viewBox="-5 0 245.03 245.03"><defs><style>.cls-1{stroke:#fff;stroke-width:.05px;}.cls-1,.cls-2,.cls-3{fill:none;stroke-miterlimit:10;}.cls-2{stroke:#1d1d1b;stroke-linecap:round;stroke-width:14.17px;}.cls-3{stroke:#000;stroke-width:12.5px;}@media(prefers-color-scheme:dark){.cls-2,.cls-3{stroke:#fff}path{fill:#fff}}</style></defs><path class="cls-3" d="M140.89,113.43h-23.05v-4.77c0-9.4-7.62-17.02-17.02-17.02h-42.98c-9.4,0-17.02,7.62-17.02,17.02v4.77h-23.05c-6.36,0-11.51,5.15-11.51,11.51v75.43c0,6.36,5.15,11.51,11.51,11.51h123.14c6.36,0,11.51-5.15,11.51-11.51v-75.43c0-6.36-5.15-11.51-11.51-11.51Z"/><path d="M113.19,136.79c.52.17.87.65.87,1.2,0,3.79,0,7.58,0,11.38,0,.61-.03.64-.63.64-2.72,0-5.44,0-8.16,0-.56,0-.61-.04-.61-.6,0-1.84-.01-3.68-.01-5.52,0-.25-.06-.33-.42-.45-.04-.01-5.22-1.72-5.23-1.73-.56-.24-.77-.23-1.05.15l-12.24,16.83c-.69.96-.7.95,0,1.91l12.28,16.86c.16.22.45.31.71.22,1.74-.57,3.47-1.13,5.19-1.69.45-.15.76-.57.76-1.04.01-1.69,0-3.38,0-5.07,0-.55.05-.6.6-.6,2.73,0,5.46,0,8.19,0,.56,0,.6.04.6.6,0,3.89,0,7.78,0,11.67,0,.44-.28.82-.7.96l-41.73,13.55c-.54.18-.62.16-.97-.33l-25.58-35.17c-.66-.9-.65-.9.02-1.83,0,0,25.3-34.75,25.6-35.17s.43-.44.89-.29l41.6,13.51ZM74,185.36c.18.24.4.18.57.14.95-.26,1.88-.57,2.86-.87-.12-.17-.22-.3-.31-.43-5.77-7.93-11.54-15.86-17.3-23.79-.5-.69-.5-.79,0-1.47l17.64-24.25c-.85-.27-1.67-.54-2.49-.79-.72-.22-.87-.17-1.29.42l-17.95,24.66c-.4.55-.41.78,0,1.34l18.29,25.05ZM74.76,160.44c-.54-.74-.53-.81-.01-1.53l14.74-20.29-3.2-1.04c-.07-.02-.15,0-.2.07l-15.52,21.32c-.4.55-.41.81,0,1.37l15.41,21.15c.16.22.28.25.52.17.29-.1.58-.21.88-.3.75-.23,1.36-.44,2.09-.68l-14.71-20.24Z"/><line class="cls-2" x1="141.37" y1="7.09" x2="227.93" y2="7.09"/><line class="cls-2" x1="141.37" y1="39.27" x2="227.93" y2="39.27"/><line class="cls-2" x1="141.37" y1="72.86" x2="187.97" y2="72.86"/></svg>',
        '/admin/card-order-items': '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 -44.01 239.43 239.43"><defs><style>.cls-1{fill:none;stroke:#1d1d1b;stroke-linecap:round;stroke-miterlimit:10;stroke-width:19.84px;}@media(prefers-color-scheme:dark){.cls-1{stroke:#fff}path{fill:#fff}}</style></defs><path d="M67.05,74.02c.36.12.61.45.61.83,0,2.62,0,5.25,0,7.87,0,.42-.02.45-.44.45-1.9,0-3.8,0-5.69,0-.39,0-.42-.03-.43-.41,0-1.27-.01-2.55-.01-3.82,0-.17-.04-.23-.29-.31-.03,0-3.64-1.19-3.65-1.19-.39-.17-.54-.16-.73.11l-8.54,11.65c-.48.66-.49.66,0,1.32l8.57,11.67c.11.15.31.21.49.15,1.21-.39,2.42-.78,3.62-1.17.31-.1.53-.39.53-.72,0-1.17,0-2.34,0-3.51,0-.38.03-.42.42-.42,1.91,0,3.81,0,5.72,0,.39,0,.42.03.42.42,0,2.69,0,5.38,0,8.07,0,.3-.2.57-.49.66l-29.13,9.38c-.38.12-.43.11-.68-.23l-17.86-24.34c-.46-.62-.45-.63.01-1.26,0,0,17.66-24.04,17.87-24.33s.3-.3.62-.2l29.03,9.35ZM39.69,107.63c.12.17.28.13.4.1.66-.18,1.31-.39,1.99-.6-.09-.12-.15-.21-.21-.3-4.03-5.49-8.05-10.98-12.08-16.46-.35-.48-.35-.55,0-1.02l12.31-16.78c-.59-.19-1.16-.38-1.73-.55-.5-.15-.6-.12-.9.29l-12.53,17.06c-.28.38-.28.54,0,.93l12.76,17.33ZM40.22,90.38c-.37-.51-.37-.56,0-1.06l10.29-14.04-2.23-.72c-.05-.02-.11,0-.14.05l-10.83,14.75c-.28.38-.28.56,0,.95l10.76,14.63c.11.15.2.17.36.12.2-.07.41-.15.61-.21.52-.16.95-.3,1.46-.47l-10.27-14Z"/><line class="cls-1" x1="155.42" y1="31.89" x2="229.51" y2="31.89"/><line class="cls-1" x1="155.42" y1="75.71" x2="229.51" y2="75.71"/><line class="cls-1" x1="155.42" y1="121.44" x2="229.51" y2="121.44"/><line class="cls-1" x1="119.44" y1="31.89" x2="119.44" y2="31.89"/><line class="cls-1" x1="119.44" y1="75.71" x2="119.44" y2="75.71"/><line class="cls-1" x1="119.44" y1="121.44" x2="119.44" y2="121.44"/><path d="M87.54,5.27c0-2.91-2.36-5.27-5.27-5.27H5.27C2.36,0,0,2.36,0,5.27v140.89c0,2.91,2.36,5.27,5.27,5.27h77.01c2.91,0,5.27-2.36,5.27-5.27V5.27ZM76.3,138.41H11.83V44.36h64.47v94.05ZM76.3,30.17H11.83V12.42h64.47v17.74Z"/></svg>',
        '/admin/ecommerce/orders': '<svg xmlns="http://www.w3.org/2000/svg" viewBox="-50.43 0 258.42 258.42"><defs><style>.cls-1{stroke:#fff;stroke-width:.05px;}.cls-1,.cls-2{fill:none;stroke-miterlimit:10;}.cls-2{stroke:#1d1d1b;stroke-linecap:round;stroke-width:19.84px;}@media(prefers-color-scheme:dark){.cls-2{stroke:#fff}path{fill:#fff}}</style></defs><path d="M123.05,18.71c.71.23,1.2.9,1.2,1.65,0,5.22,0,10.44,0,15.66,0,.84-.04.89-.87.89-3.74,0-7.48,0-11.23,0-.77,0-.84-.06-.84-.82,0-2.53-.02-5.07-.02-7.6,0-.35-.08-.46-.57-.62-.06-.02-7.19-2.37-7.2-2.38-.77-.33-1.07-.31-1.44.21l-16.85,23.17c-.96,1.31-.96,1.3,0,2.63l16.9,23.21c.23.3.62.42.98.31,2.39-.78,4.77-1.55,7.14-2.33.62-.2,1.04-.78,1.04-1.43.01-2.33,0-4.65.01-6.98,0-.76.06-.83.83-.83,3.76,0,7.52,0,11.28,0,.77,0,.82.06.82.83,0,5.35,0,10.71,0,16.06,0,.6-.39,1.13-.96,1.32l-57.44,18.65c-.75.24-.86.21-1.34-.45L29.3,51.44c-.9-1.24-.9-1.25.03-2.52,0,0,34.83-47.83,35.24-48.41s.59-.61,1.23-.4l57.25,18.59ZM69.11,85.56c.24.33.56.25.79.19,1.3-.36,2.59-.78,3.93-1.2-.17-.24-.3-.42-.42-.59-7.94-10.92-15.88-21.83-23.82-32.75-.69-.95-.69-1.09-.01-2.03l24.28-33.38c-1.17-.37-2.29-.75-3.42-1.09-.99-.3-1.19-.23-1.78.58l-24.71,33.94c-.55.76-.56,1.08,0,1.84l25.17,34.47ZM70.16,51.26c-.74-1.01-.74-1.12-.02-2.11l20.28-27.92-4.4-1.43c-.1-.03-.21,0-.28.09l-21.36,29.34c-.55.76-.56,1.11,0,1.88l21.21,29.11c.22.3.39.35.72.23.4-.14.8-.29,1.21-.42,1.03-.32,1.87-.6,2.88-.93l-20.25-27.86Z"/><line class="cls-2" x1="45.9" y1="130.79" x2="147.65" y2="130.79"/><line class="cls-2" x1="45.9" y1="174.61" x2="147.65" y2="174.61"/><line class="cls-2" x1="45.9" y1="220.34" x2="147.65" y2="220.34"/><line class="cls-2" x1="9.92" y1="130.79" x2="9.92" y2="130.79"/><line class="cls-2" x1="9.92" y1="174.61" x2="9.92" y2="174.61"/><line class="cls-2" x1="9.92" y1="220.34" x2="9.92" y2="220.34"/></svg>',
    };
    // Icônes construites dans le même style : un objet avec le logo CCC, plus un petit signe violet selon la page
    // (crayon = modifier, plus = ajouter, flèche = importer). L'objet est découpé autour du signe.
    const trait = (d, epaisseur) => `<path class="a" d="${d}"${epaisseur ? ` style="stroke-width:${epaisseur}px"` : ''}/>`;
    const rond = (x, y, r) => `<circle class="a" cx="${x}" cy="${y}" r="${r}"/>`;
    const logoIcone = (x, y, hauteur) => {
        const echelle = hauteur / 255.32;
        return `<path class="l" transform="translate(${(x - 243.07 * echelle / 2).toFixed(2)} ${(y - hauteur / 2).toFixed(2)}) scale(${echelle.toFixed(4)})" d="${LOGO_CCC}"/>`;
    };
    // "signe" est vrai quand un signe violet est ajouté : le logo se décale pour lui laisser la place
    const OBJETS = {
        promotion: signe => trait('M118 10H212a18 18 0 0 1 18 18v94a20 20 0 0 1-6 14L136 224a20 20 0 0 1-28 0L16 132a20 20 0 0 1 0-28L104 16a20 20 0 0 1 14-6Z') + trait('M185 55h.01', 28) + (signe ? logoIcone(96, 112, 100) : logoIcone(113, 127, 108)),
        clients: () => `<g style="--e:13px">${rond(54, 76, 27)}${trait('M8 182V168a44 44 0 0 1 44-44h4a44 44 0 0 1 44 44v14a9 9 0 0 1-9 9H17a9 9 0 0 1-9-9Z')}</g>${logoIcone(53, 161, 44)}${[76, 120, 164].map(y => trait(`M133 ${y}h.01M168 ${y}h62`, 19)).join('')}`,
        client: signe => rond(120, 54, 43) + trait('M26 218V196a70 70 0 0 1 70-70h48a70 70 0 0 1 70 70v22a13 13 0 0 1-13 13H39a13 13 0 0 1-13-13Z') + (signe ? logoIcone(86, 181, 66) : logoIcone(120, 180, 70)),
        groupe: signe => rond(92, 62, 38) + trait('M10 214V194a62 62 0 0 1 62-62h40a62 62 0 0 1 62 62v20a12 12 0 0 1-12 12H22a12 12 0 0 1-12-12Z') + logoIcone(signe ? 74 : 91, 182, 62) + trait('M157 26a38 38 0 0 1 0 72M194 137a62 62 0 0 1 36 57v20a12 12 0 0 1-12 12h-12'),
        jeu: signe => trait('M46 10H194a18 18 0 0 1 18 18V212a18 18 0 0 1-18 18H46a18 18 0 0 1-18-18V28a18 18 0 0 1 18-18Z') + trait('M52 38H84M68 38V78M136 46a19 20 0 1 0 0 25M186 46a19 20 0 1 0 1 24V60H174', 12) + (signe ? logoIcone(90, 150, 88) : logoIcone(118, 158, 106)),
        bloc: signe => trait('M20 22H220a10 10 0 0 1 10 10V68a10 10 0 0 1-10 10H20a10 10 0 0 1-10-10V32a10 10 0 0 1 10-10ZM24 78V206a14 14 0 0 0 14 14H202a14 14 0 0 0 14-14V78') + (signe ? logoIcone(86, 144, 84) : logoIcone(119, 149, 96)),
        extension: signe => trait('M48 14L66 26L84 14L102 26L120 14L138 26L156 14L174 26L192 14V226L174 214L156 226L138 214L120 226L102 214L84 226L66 214L48 226ZM48 54H192') + (signe ? logoIcone(102, 118, 84) : logoIcone(119, 132, 104)),
        code: signe => trait('M28 10H212a18 18 0 0 1 18 18V96a18 18 0 0 1-18 18H28a18 18 0 0 1-18-18V28a18 18 0 0 1 18-18Z') + trait('M38 88L58 38L78 88M45 73H71M104 38V88H123a14 14 0 0 0 0-27H104H120a11.5 11.5 0 0 0 0-23ZM203 47a23 25 0 1 0 0 32', 13) + (signe ? logoIcone(78, 184, 100) : logoIcone(118, 184, 100)),
        langue: () => trait('M34 12V230M34 24H212a10 10 0 0 1 8 16L192 88L220 138a10 10 0 0 1-8 16H34') + logoIcone(106, 89, 86),
        specificite: signe => trait(`M120 24H42a16 16 0 0 0-16 16V214a16 16 0 0 0 16 16H${signe ? 130 : '158a16 16 0 0 0 16-16V124'}`) + (signe ? logoIcone(86, 138, 84) : logoIcone(98, 146, 100)) + '<path class="f" d="M184 8C188 42 196 50 230 56C196 62 188 70 184 104C180 70 172 62 138 56C172 50 180 42 184 8Z"/>',
        traitement: signe => rond(120, 138, 92) + trait('M92 11H148M120 11V44M196 48L210 62') + (signe ? logoIcone(100, 130, 86) : logoIcone(116, 138, 100)),
        aide: signe => trait('M122 46H30a18 18 0 0 0-18 18V170a18 18 0 0 0 18 18H46V228L92 188H178a18 18 0 0 0 18-18V132') + (signe ? logoIcone(80, 118, 82) : logoIcone(94, 117, 88)) + trait('M160 40a30 30 0 1 1 42 28c-9 5-12 9-12 20M190 112h.01', 18),
        produit: signe => trait('M34 72H206a10 10 0 0 1 10 9L228 214a15 15 0 0 1-15 16H27a15 15 0 0 1-15-16L24 81a10 10 0 0 1 10-9ZM78 104V52a42 42 0 0 1 84 0V104') + (signe ? logoIcone(88, 156, 78) : logoIcone(118, 162, 88)),
        categorie: signe => trait('M28 30H88a14 14 0 0 1 11 5L117 58H212a18 18 0 0 1 18 18V192a18 18 0 0 1-18 18H28a18 18 0 0 1-18-18V48a18 18 0 0 1 18-18Z') + (signe ? logoIcone(84, 133, 92) : logoIcone(118, 134, 104)),
        livraison: signe => trait('M34 186H24a14 14 0 0 1-14-14V50a14 14 0 0 1 14-14H140a14 14 0 0 1 14 14V186H90M154 82H190a14 14 0 0 1 12 7L228 130a14 14 0 0 1 2 8V172a14 14 0 0 1-14 14H212') + rond(62, 190, 24) + rond(184, 190, 24) + logoIcone(80, 102, 84),
        paiement: signe => trait('M28 36H212a18 18 0 0 1 18 18V186a18 18 0 0 1-18 18H28a18 18 0 0 1-18-18V54a18 18 0 0 1 18-18Z') + trait('M22 80H218', 24) + (signe ? logoIcone(74, 146, 76) : logoIcone(74, 146, 76) + trait('M148 162H190')),
        taxe: signe => trait('M34 28a18 18 0 0 1 18-18H188a18 18 0 0 1 18 18V228L177 210L149 228L120 210L91 228L63 210L34 228Z') + trait('M55 38H85M70 38V78M99 38L115 78L131 38M145 78L162 38L179 78M151 66H173', 12) + (signe ? logoIcone(92, 144, 84) : logoIcone(118, 146, 92)),
        zone: signe => trait('M120 230C76 184 34 148 34 96a86 86 0 0 1 172 0C206 148 164 184 120 230Z') + (signe ? logoIcone(112, 94, 92) : logoIcone(116, 98, 104)),
        devise: signe => rond(88, 152, 78) + trait('M226 32a36 37 0 1 0 0 56M150 51H206M150 70H200', 14) + (signe ? logoIcone(76, 148, 80) : logoIcone(85, 152, 92)),
        inventaire: signe => trait('M84 32H48a18 18 0 0 0-18 18V212a18 18 0 0 0 18 18H192a18 18 0 0 0 18-18V50a18 18 0 0 0-18-18H156M94 10H146a10 10 0 0 1 10 10V44a10 10 0 0 1-10 10H94a10 10 0 0 1-10-10V20a10 10 0 0 1 10-10Z') + (signe ? logoIcone(90, 136, 90) : logoIcone(117, 142, 106)),
        message: signe => trait('M60 74L172 14a9 9 0 0 1 14 8V178a9 9 0 0 1-14 8L60 138H28a18 18 0 0 1-18-18V92a18 18 0 0 1 18-18ZM52 138L66 212a14 14 0 0 0 14 12H88a12 12 0 0 0 12-14L90 151M212 76a34 34 0 0 1 0 48') + logoIcone(126, 102, 78),
    };
    const SIGNES = {
        modifier: { dessin: 'M-17-47h34v14h-34ZM-17-18h34v50L0 58L-17 32Z', contour: 'M-17-47h34v79L0 58L-17 32Z', place: 'translate(183 183) rotate(45)' },
        ajouter: { dessin: 'M176 132h16v36h36v16h-36v36h-16v-36h-36v-16h36Z' },
        importer: { dessin: 'M176 128h16v48h26L184 224L150 176h26Z' },
        configurer: { dessin: 'M217.0 175.8L231.4 176.5L231.4 191.5L217.0 192.2L213.1 201.5L222.8 212.2L212.2 222.8L201.5 213.1L192.2 217.0L191.5 231.4L176.5 231.4L175.8 217.0L166.5 213.1L155.8 222.8L145.2 212.2L154.9 201.5L151.0 192.2L136.6 191.5L136.6 176.5L151.0 175.8L154.9 166.5L145.2 155.8L155.8 145.2L166.5 154.9L175.8 151.0L176.5 136.6L191.5 136.6L192.2 151.0L201.5 154.9L212.2 145.2L222.8 155.8L213.1 166.5ZM202 184a18 18 0 1 0-36 0a18 18 0 1 0 36 0Z', contour: 'M217.0 175.8L231.4 176.5L231.4 191.5L217.0 192.2L213.1 201.5L222.8 212.2L212.2 222.8L201.5 213.1L192.2 217.0L191.5 231.4L176.5 231.4L175.8 217.0L166.5 213.1L155.8 222.8L145.2 212.2L154.9 201.5L151.0 192.2L136.6 191.5L136.6 176.5L151.0 175.8L154.9 166.5L145.2 155.8L155.8 145.2L166.5 154.9L175.8 151.0L176.5 136.6L191.5 136.6L192.2 151.0L201.5 154.9L212.2 145.2L222.8 155.8L213.1 166.5Z' },
    };

    function dessinerIcone(objet, signe) {
        const style = '<style>.a,.f{stroke:#1d1d1b;stroke-width:var(--e,15px);stroke-linecap:round;stroke-linejoin:round}.a{fill:none}.f{fill:#1d1d1b;stroke-width:6px}.v{fill:#c46fbc;stroke:#c46fbc;stroke-width:8px;stroke-linejoin:round}@media(prefers-color-scheme:dark){.a,.f{stroke:#fff}.f,.l{fill:#fff}}</style>';
        let dessin = OBJETS[objet](!!signe);
        if (signe) {
            const { dessin: d, contour = d, place = '' } = SIGNES[signe];
            dessin = `<mask id="m" maskUnits="userSpaceOnUse" x="0" y="0" width="240" height="240"><path fill="#fff" d="M0 0h240v240H0z"/><path d="M160 240L240 160V240Z"/><path transform="${place}" stroke="#000" stroke-width="38" stroke-linejoin="round" d="${contour}"/></mask><g mask="url(#m)">${dessin}</g><path class="v" transform="${place}" d="${d}"/>`;
        }
        return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240">${style}${dessin}</svg>`;
    }

    // Page => objet. La première ligne qui convient l'emporte
    const PAGES_OBJETS = [
        [/^\/admin\/ecommerce\/promotions(\/|$)/, 'promotion'],
        [/^\/admin\/ecommerce\/customers\/groups(\/|$)/, 'groupe'],
        [/^\/admin\/ecommerce\/customers$/, 'clients'],
        [/^\/admin\/ecommerce\/customers\//, 'client'],
        [/^\/admin\/ecommerce\/products\/categories(\/|$)/, 'categorie'],
        [/^\/admin\/ecommerce\/products(\/|$)/, 'produit'],
        [/^\/admin\/ecommerce\/shipping-methods(\/|$)/, 'livraison'],
        [/^\/admin\/ecommerce\/payments(\/|$)/, 'paiement'],
        [/^\/admin\/ecommerce\/taxes(\/|$)/, 'taxe'],
        [/^\/admin\/ecommerce\/zones(\/|$)/, 'zone'],
        [/^\/admin\/ecommerce\/(?:currencies|exchange-rates)(\/|$)/, 'devise'],
        [/^\/admin\/ecommerce\/stocks(\/|$)/, 'inventaire'],
        [/^\/admin\/flashinfo(\/|$)/, 'message'],
        [/^\/admin\/games\/languages(\/|$)/, 'langue'],
        [/^\/admin\/games\/specificities\//, 'specificite'],
        [/^\/admin\/games\/processings\//, 'traitement'],
        [/^\/admin\/games\/help_texts\//, 'aide'],
        [/^\/admin\/games\/\d+\/blocks\//, 'bloc'],
        [/^\/admin\/games\/\d+\/extensions\/codes\//, 'code'],
        [/^\/admin\/games\/\d+\/extensions\//, 'extension'],
        [/^\/admin\/games\//, 'jeu'],
    ];

    function iconeObjet() {
        const objet = PAGES_OBJETS.find(([page]) => page.test(chemin))?.[1];
        const signe = /\/edit(\/|$)/.test(chemin) ? 'modifier' : /\/(create|add)(\/|$)/.test(chemin) ? 'ajouter' : /\/import$/.test(chemin) ? 'importer' : /\/configuration$/.test(chemin) ? 'configurer' : '';
        return objet && dessinerIcone(objet, signe);
    }

    const ICONE_CLASSIQUE = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-6.12 0 255.32 255.32"><style>@media(prefers-color-scheme:dark){path{fill:#fff}}</style><path d="${LOGO_CCC}"/></svg>`;
    // Du plus précis au plus général : la page des scans est rangée sous celle des cartes.
    // Liste des commandes : la page elle-même seulement, pas celles rangées dessous
    const iconePage = () => `data:image/svg+xml,${encodeURIComponent(ICONES_PAGES[Object.keys(ICONES_PAGES).find(p => chemin === p || (p !== '/admin/ecommerce/orders' && chemin.startsWith(`${p}/`)))] || iconeObjet() || ICONE_CLASSIQUE)}`;

    // Titre : numéro seul, ou numéro + nom + prénom pour les comptes cochés dans l'onglet "Autorisations" du Sheets
    function titrerOnglet() {
        const numero = chemin.match(/\/orders\/(\d+)/)[1];
        const [prenom, ...nom] = peutEcrire('nomClient') ? texteDe(blocClient()?.querySelector('p')).split(' ') : [];
        const titre = [numero, ...nom, prenom].filter(Boolean).join(' ');
        if (document.title !== titre) document.title = titre;
    }

    // ========= GRADEREPORT : DOUBLE CLIC = DERNIER LABEL =========
    // Un double clic sur une zone vide du schéma repose le dernier label placé ou sélectionné, avec la même rotation
    function activerDoubleClic() {
        const PROPRES_AU_CMS = ['name', 'data', 'lockRotation', 'centeredRotation', '__skipDimension', 'selectable', 'hasControls', 'hoverCursor', 'padding'];
        const CADRES = ['backgroundFrame', 'pathFrame'];
        const suivis = new WeakSet(), estLabel = o => ['text', 'i-text', 'textbox'].includes(o?.type);
        let dernier = null;

        function suivre(schema) {
            // Uniquement les schémas du GradeReport, pas les autres dessins de la page
            if (suivis.has(schema) || !schema.lowerCanvasEl?.closest('.report-form-grade')) return;
            suivis.add(schema);
            const retenir = o => { if (estLabel(o)) dernier = o; };
            schema.on('object:added', e => retenir(e.target));
            schema.on('selection:created', e => retenir(e.selected?.[0]));
            schema.on('selection:updated', e => retenir(e.selected?.[0]));
            schema.on('mouse:dblclick', e => {
                // Sur un vrai objet, rien ne change ; les cadres de la carte comptent comme du vide
                if (!dernier || schema.isDrawingMode || (e.target && !CADRES.includes(e.target.name))) return;
                const zone = schema.lowerCanvasEl.closest('.report-canvas');
                if (zone && !zone.classList.contains('is-active')) return;
                const p = schema.getPointer(e.e);
                dernier.clone(copie => {
                    copie.set({ left: p.x, top: p.y });
                    schema.add(copie);
                    schema.setActiveObject(copie);
                    schema.requestRenderAll();
                }, PROPRES_AU_CMS);
            });
        }

        // Le CMS n'expose pas ses schémas : ils sont repérés à leur premier affichage.
        // "__cccPatched" est partagé avec l'ancien script séparé : un seul des deux agit, jamais de label en double.
        const debut = Date.now(), attente = setInterval(() => {
            const modele = unsafeWindow.fabric?.Canvas?.prototype;
            if (!modele && Date.now() - debut < 60000) return;
            clearInterval(attente);
            if (!modele || modele.__cccPatched) return;
            for (const f of ['requestRenderAll', 'renderAll']) {
                const origine = modele[f];
                modele[f] = function () {
                    try { suivre(this); } catch (e) { console.error('[CCC personnalisation]', e); }
                    return origine.apply(this, arguments);
                };
            }
            modele.__cccPatched = true;
        }, 200);
    }

    // ========= GRADEREPORT : LABEL CHOISI = OUTIL DÉPLACEMENT =========
    // Avec un outil de dessin ou de bordure actif, cliquer un label le pose sans pouvoir le bouger.
    // On repasse d'abord sur l'outil déplacement : le CMS sélectionne alors le label posé, prêt à être placé
    function activerLabelDeplacement() {
        document.addEventListener('click', e => {
            const label = e.target.closest?.('[data-report-label], [data-report-text]');
            const deplacer = label?.closest('.report')?.querySelector('[data-tool-move]');
            if (deplacer && !deplacer.disabled && !deplacer.classList.contains('is-active')) deplacer.click();
        }, true);
    }

    // ======================= DÉMARRAGE =======================
    // Une fonction en panne ne doit pas bloquer les autres
    const isoler = f => { try { f(); } catch (e) { console.error('[CCC personnalisation]', e); } };

    function rendre() {
        // Préprod : apparence seulement, aucune vérification ni lecture du Sheets
        if (PREPROD) {
            if (estCommande) { document.documentElement.classList.add('ccc-cms-super-admin'); isoler(rendreScans); isoler(ajusterTableau); isoler(ajusterBoutons); }
            return;
        }
        if (estCommande) { document.documentElement.classList.toggle('ccc-cms-super-admin', peutEcrire('superAdmin')); isoler(titrerOnglet); isoler(rendreCommande); isoler(ajusterTableau); isoler(ajusterBoutons); }
        else if (extId || blocId) isoler(rendreFiche);
        else if (jeuId) isoler(rendreListeExtensions);
    }

    GM_registerMenuCommand("Commentaires CMS : configurer l'accès", configurer);
    if (liste) pageListe().catch(e => console.error('[CCC personnalisation]', e));

    const pret = () => {
        isoler(() => estCommande ? colorerOnglet() : poserIconeOnglet(iconePage()));
        if (estCommande || /^\/admin\/cards\/\d+\/edit_grade_report/.test(chemin)) { isoler(activerDoubleClic); isoler(activerLabelDeplacement); }
        if (liste) activerBulles();
        if (estCommande) {
            if (!PREPROD) document.addEventListener('submit', e => isoler(() => rappelerIndicateur(e)));
            // Fenêtre redimensionnée, zoom de Chrome changé, polices arrivées
            addEventListener('resize', () => { isoler(ajusterTableau); isoler(ajusterBoutons); });
            document.fonts.ready.then(() => isoler(ajusterTableau));
        }
        if (!estCommande && !jeuId) return;
        activerBulles();
        rendre();
        if (PREPROD) {
            let prevuPreprod = false;
            new MutationObserver(() => { if (!prevuPreprod) { prevuPreprod = true; setTimeout(() => { prevuPreprod = false; rendre(); }, 16); } }).observe(document.body, { childList: true, subtree: true });
            return;
        }
        actualiser();
        if (jeuId) trouverJeu().then(rendre).catch(e => console.error('[CCC personnalisation]', e));
        // Fenêtre de notation, lignes de cartes ou d'extensions redessinées par le CMS
        let prevu = false;
        new MutationObserver(() => {
            if (prevu) return;
            prevu = true;
            setTimeout(() => { prevu = false; rendre(); }, 16);
        }).observe(document.body, { childList: true, subtree: true });
        // Commentaire modifié dans un autre onglet de ce Mac
        for (const k of ['series', 'clients', 'droits', 'acces']) GM_addValueChangeListener(k, (_, __, ___, ailleurs) => { if (ailleurs) rendre(); });
        document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - etat.lu > RELECTURE_MS) actualiser(); });
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', pret, { once: true });
    else pret();
})();
