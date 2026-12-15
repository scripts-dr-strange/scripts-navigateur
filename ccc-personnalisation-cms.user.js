// ==UserScript==
// @name         CCC - Personnalisation du CMS
// @namespace    https://www.cccgrading.com/
// @version      1.0.0
// @description  Commentaire CMS sur les clients et les extensions (partagé entre tous les Macs), vue d'attente de la liste des commandes, Ultra-Express en jaune fluo, boutons arrondis
// @match        https://www.cccgrading.com/*/admin*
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

(function () {
    'use strict';

    // ======================= RÉGLAGES =======================
    const ARRONDI = '5px';              // coins des boutons
    const MODELE_EXTENSION = "Défaut(s) d'usine connus:\n• ";   // proposé quand une extension n'a pas encore de commentaire
    const ATTENTE_MAX_MS = 20000;       // au-delà, la liste du CMS s'affiche quoi qu'il arrive
    const DELAI_MAX_MS = 30000;         // réponse maximum du Google Sheets
    const RELECTURE_MS = 2 * 60000;     // page restée ouverte : commentaires relus au-delà de ce délai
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
        .btn, .report-tools-button, button[type="submit"], input[type="submit"], .dataTables_paginate .paginate_button { border-radius: ${ARRONDI} !important; }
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
        .ccc-cms-icone.plein { color: #f08a00; }
        .ccc-cms-icone:hover, .ccc-cms-icone:focus-visible { color: #c96a00; }
        .ccc-cms-icone.lecture { cursor: help; }
        .ccc-cms-hote { position: relative; }
        .ccc-cms-hote > .ccc-cms-icone { position: absolute; top: 5px; right: 4px; }
        td.ccc-cms-hote { padding-right: 25px !important; }
        fieldset.ccc-cms-hote > .ccc-cms-icone { top: 16px; right: 18px; width: 24px; height: 24px; }
        .report-subtitle.ccc-cms-hote > .ccc-cms-icone { top: -2px; right: 0; width: 21px; height: 21px; }

        .ccc-cms-zone { display: flow-root; padding-right: 20px; }
        .ccc-cms-zone > strong { display: block; margin: 0 0 4px; }
        .ccc-cms-zone .vide { font-style: italic; opacity: .6; }
        .ccc-cms-zone .ccc-cms-onde { width: 45%; margin: 6px 0; }
        .ccc-cms-texte { position: relative; padding: 11px 44px 11px 15px; border-radius: ${ARRONDI}; background: #ff9d2e; color: #222; font-size: 15px; font-weight: 600; line-height: 1.45; text-align: left; overflow-wrap: anywhere; }
        .ccc-cms-texte > .ccc-cms-icone { position: absolute; top: 10px; right: 12px; width: 20px; height: 20px; color: #222; }
        .ccc-cms-texte p { margin: 0; min-height: 1.45em; font: inherit; color: inherit; }
        .ccc-cms-texte p.puce { padding-left: 1.1em; text-indent: -1.1em; }
        .ccc-cms-texte p.puce::before { content: '•'; display: inline-block; width: 1.1em; text-indent: 0; }
        .ccc-cms-texte.serie { margin: 0 0 18px; background: #ffe6c7; border-left: 5px solid #ff9d2e; font-size: 14px; font-weight: 400; }
        .ccc-cms-texte.serie > b { display: block; margin-bottom: 4px; }

        .ccc-cms-fiche { margin-top: 24px; }
        .ccc-cms-fiche textarea, .ccc-cms-pop textarea { display: block; box-sizing: border-box; width: 100%; min-height: 170px; padding: 10px 12px; border: 1px solid #999; border-radius: ${ARRONDI}; background: #fff; color: #222; font-family: inherit; font-size: 15px; line-height: 1.5; resize: vertical; }
        .ccc-cms-pied { display: flex; justify-content: space-between; align-items: center; gap: 12px; margin-top: 12px; }
        .ccc-cms-info { font-size: 13px; }
        .ccc-cms-info.erreur { color: #d00000; font-weight: 600; }
        .ccc-cms-info.ok { color: #1d7a33; }
        .ccc-cms-aide { margin: 0 0 8px; font-size: 13px; opacity: .75; }

        .ccc-cms-voile { position: fixed; inset: 0; background: #0007; z-index: 99990; display: flex; align-items: center; justify-content: center; }
        .ccc-cms-pop { box-sizing: border-box; background: #fff; color: #222; width: min(640px, 92vw); max-height: 90vh; overflow: auto; border-radius: 6px; padding: 22px 26px; box-shadow: 0 10px 40px #0006; }
        .ccc-cms-pop h3 { margin: 0 0 4px; }
        .ccc-cms-pop input { box-sizing: border-box; width: 100%; padding: 8px; border: 1px solid #999; border-radius: ${ARRONDI}; }
        .ccc-cms-bulle { position: fixed; z-index: 99998; max-width: 420px; padding: 8px 11px; border-radius: 5px; background: #222; color: #fff; font-size: 13px; line-height: 1.45; white-space: pre-wrap; overflow-wrap: anywhere; pointer-events: none; box-shadow: 0 3px 12px #0005; }
    ` }));

    // =================== LOGIQUE (testée) ===================
    const normaliser = t => String(t || '').replace(/\r\n?/g, '\n').replace(/[ \t]+$/gm, '').trim();
    const cleTexte = t => String(t || '').normalize('NFC').replace(/\s+/g, ' ').trim().toLowerCase();
    // Une extension = jeu + nom, toutes langues et tous codes confondus (une extension peut avoir plusieurs codes)
    const cleSerie = (jeu, nom) => jeu && nom ? `${cleTexte(jeu)} | ${cleTexte(nom)}` : null;
    const PUCE = /^\s*[-*•](?:\s+|$)/;

    // Texte réellement à enregistrer : sans puces vides à la fin, et rien si le modèle n'a pas été complété
    function contenuUtile(type, texte) {
        const t = normaliser(normaliser(texte).replace(/(?:(?:^|\n)\s*[-*•]?)+$/, ''));
        return type === 'series' && t === normaliser(MODELE_EXTENSION.split('\n')[0]) ? '' : t;
    }

    // Touche Entrée dans une liste : la puce suit ; sur une puce vide, la liste s'arrête
    function suiteDePuce(valeur, position) {
        const debut = valeur.lastIndexOf('\n', position - 1) + 1, ligne = valeur.slice(debut, position);
        const puce = ligne.match(PUCE)?.[0];
        if (!puce) return null;
        if (ligne === puce) return { valeur: valeur.slice(0, debut) + valeur.slice(position), position: debut };
        return { valeur: `${valeur.slice(0, position)}\n${puce}${valeur.slice(position)}`, position: position + 1 + puce.length };
    }

    // Met ou retire une puce sur les lignes sélectionnées
    function basculerPuces(valeur, debut, fin) {
        const a = debut ? valeur.lastIndexOf('\n', debut - 1) + 1 : 0;
        let b = valeur.indexOf('\n', fin);
        if (b < 0) b = valeur.length;
        const lignes = valeur.slice(a, b).split('\n'), pleines = lignes.filter(l => l.trim());
        const retirer = pleines.length > 0 && pleines.every(l => PUCE.test(l));
        const bloc = lignes.map(l => retirer ? l.replace(PUCE, '') : PUCE.test(l) || (!l.trim() && lignes.length > 1) ? l : `• ${l}`).join('\n');
        return { valeur: valeur.slice(0, a) + bloc + valeur.slice(b), position: a + bloc.length };
    }

    const MOIS = ['Janv.', 'Févr.', 'Mars', 'Avr.', 'Mai', 'Juin', 'Juil.', 'Août', 'Sept.', 'Oct.', 'Nov.', 'Déc.'];
    function dateCourte(d, maintenant) {
        const heure = `${d.getHours()}h${String(d.getMinutes()).padStart(2, '0')}`;
        const jours = Math.round((new Date(maintenant).setHours(0, 0, 0, 0) - new Date(d).setHours(0, 0, 0, 0)) / 864e5);
        if (jours === 0) return `Aujourd'hui à ${heure}`;
        if (jours === 1) return `Hier à ${heure}`;
        return `${d.getDate()} ${MOIS[d.getMonth()]}${d.getFullYear() === maintenant.getFullYear() ? '' : ` ${d.getFullYear()}`} à ${heure}`;
    }
    // ================= FIN LOGIQUE (testée) =================

    const signature = c => [c?.auteur, c?.le && dateCourte(new Date(c.le), new Date())].filter(Boolean).join(' - ');

    // =================== DONNÉES PARTAGÉES ===================
    // Le Google Sheets fait foi. Une copie par Mac permet un affichage immédiat, puis est rafraîchie.
    const utilisateur = () => texteDe(document.querySelector('.new-navbar .navbar-text.pull-right')).replace(/^(bonjour|hello)\s+/i, '');
    const acces = () => GM_getValue('acces', null);
    // Droits lus dans l'onglet "Autorisations" du Sheets, par type de commentaire
    const peutEcrire = type => !!acces() && GM_getValue('droits', {})[cleTexte(utilisateur())]?.[type] === true;
    const etat = { erreur: '', lu: 0, enCours: null };

    const lireCache = (type, id) => GM_getValue(type, {})[id];
    const connu = (type, id) => type === 'series' ? GM_getValue('seriesLues', false) : !!lireCache(type, id);

    function garderCache(type, id, c) {
        const tout = GM_getValue(type, {});
        if (type === 'series' && !c) delete tout[id];
        else tout[id] = type === 'clients' ? { ...(c || { texte: '' }), garde: Date.now() } : c;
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
                if (j.erreur === 'conflit') return ko(Object.assign(new Error("Ce commentaire vient d'être modifié par quelqu'un d'autre."), { actuel: j.actuel }));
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
                const r = await appeler({ action: 'lire', clients: client ? [client] : [] });
                GM_setValue('droits', { ...GM_getValue('droits', {}), [cleTexte(utilisateur())]: r.droits });
                GM_setValue('series', r.series);
                GM_setValue('seriesLues', true);
                if (client) garderCache('clients', client, r.clients[client]);
                etat.erreur = '';
            } catch (e) {
                etat.erreur = e.message;
                console.warn('[CCC personnalisation]', e);
            } finally { etat.enCours = null; etat.lu = Date.now(); }
            rendre();
        })();
    }

    async function enregistrer(type, id, texte, vu) {
        // Une relecture partie avant l'enregistrement ne doit pas réafficher l'ancien texte
        await etat.enCours;
        const r = await appeler({ action: 'ecrire', type, id, texte: contenuUtile(type, texte), vu: vu || 0 });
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

    function poserIcone(hote, type, id, titre) {
        const c = lireCache(type, id), editeur = peutEcrire(type), visible = !!c?.texte || editeur;
        hote.classList.toggle('ccc-cms-hote', visible);
        poser(hote, ':scope > .ccc-cms-icone', JSON.stringify([id, c?.texte, c?.le, editeur]),
            () => visible && bouton(bulleSvg(!!c?.texte), `${c?.texte ? 'plein' : ''} ${editeur ? '' : 'lecture'}`,
                c?.texte ? [c.texte, signature(c)].filter(Boolean).join('\n\n') : 'Ajouter un commentaire CMS', editeur ? () => ouvrirEditeur(type, id, titre) : null),
            e => hote.append(e));
    }

    function bloc(c, classe, titre, modifier) {
        const d = creer('div', { className: `ccc-cms-texte ${classe}` });
        if (titre) d.append(creer('b', { textContent: titre }));
        for (const l of c.texte.split('\n')) d.append(creer('p', { className: PUCE.test(l) ? 'puce' : '', textContent: l.replace(PUCE, '') }));
        if (signature(c)) d.dataset.cccCmsBulle = signature(c);
        if (modifier) d.append(bouton(CRAYON, '', 'Modifier le commentaire CMS', modifier));
        return d;
    }

    const texteDepart = (type, c) => c?.texte || (type === 'series' ? MODELE_EXTENSION : '');

    function zoneSaisie(texte) {
        const t = creer('textarea', { value: texte });
        const mettre = r => { t.value = r.valeur; t.setSelectionRange(r.position, r.position); t.focus(); t.dispatchEvent(new Event('input')); };
        t.addEventListener('keydown', e => {
            if (e.key !== 'Enter' || e.metaKey || e.ctrlKey || e.shiftKey || e.isComposing || t.selectionStart !== t.selectionEnd) return;
            const r = suiteDePuce(t.value, t.selectionStart);
            if (r) { e.preventDefault(); mettre(r); }
        });
        const puces = creer('button', { type: 'button', className: 'btn btn-default', textContent: '• Puces', onclick: () => mettre(basculerPuces(t.value, t.selectionStart, t.selectionEnd)) });
        return { t, puces };
    }

    const messageConflit = e => `${e.message} Version actuelle : "${e.actuel?.texte || 'supprimé'}". Enregistrer à nouveau pour la remplacer.`;

    // ======================== POP-UPS ========================
    function ouvrirPop(titre, contenu, peutFermer = () => true) {
        document.querySelector('.ccc-cms-voile')?.remove();
        const voile = creer('div', { className: 'ccc-cms-voile' }, creer('div', { className: 'ccc-cms-pop' }, creer('h3', { textContent: titre }), ...contenu));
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

    function ouvrirEditeur(type, id, titre) {
        let c = lireCache(type, id), abandon = false;
        const { t, puces } = zoneSaisie(texteDepart(type, c));
        const info = creer('span', { className: 'ccc-cms-info' });
        const dire = (m, erreur) => { info.textContent = m; info.classList.toggle('erreur', !!erreur); };
        const valider = creer('button', { type: 'button', className: 'btn btn-primary', textContent: 'Enregistrer', onclick: async () => {
            if (valider.disabled) return;
            if (contenuUtile(type, t.value) === contenuUtile(type, c?.texte)) { fermer(); return; }
            valider.disabled = true;
            dire('Enregistrement...');
            try { await enregistrer(type, id, t.value, c?.le); fermer(); } catch (e) {
                if ('actuel' in e) {
                    c = e.actuel;
                    garderCache(type, id, c);
                    rendre();
                }
                dire('actuel' in e ? messageConflit(e) : e.message, true);
            }
            valider.disabled = false;
        } });
        const fermer = ouvrirPop(type === 'clients' ? 'Commentaire CMS - client' : 'Commentaire CMS - extension', [
            creer('p', { className: 'ccc-cms-aide', textContent: titre }), t,
            creer('div', { className: 'ccc-cms-pied' }, puces, info, valider),
            creer('p', { className: 'ccc-cms-aide', style: 'margin: 12px 0 0', textContent: `${c?.texte ? 'Vider le texte puis enregistrer pour supprimer. ' : ''}Cmd + Entrée pour enregistrer.` }),
        ], () => {
            if (abandon || contenuUtile(type, t.value) === contenuUtile(type, c?.texte)) return true;
            abandon = true;
            dire('Texte non enregistré : recommencer pour fermer sans enregistrer.', true);
            return false;
        });
        t.addEventListener('input', () => { abandon = false; });
        t.addEventListener('keydown', e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); valider.click(); } });
        t.focus();
        t.setSelectionRange(t.value.length, t.value.length);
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

    function rendreCommande() {
        const client = blocClient(), email = emailClient();
        const titre = `${texteDe(client?.querySelector('p'))} - ${email}`;
        if (email) poserIcone(client, 'clients', email, titre);

        const form = document.querySelector('[name="order[commentCCC]"]')?.form;
        if (form && email) {
            const c = lireCache('clients', email), editeur = peutEcrire('clients'), lu = connu('clients', email), configure = !!acces();
            const contenu = () => {
                if (c?.texte) return bloc(c, 'client', '', editeur ? () => ouvrirEditeur('clients', email, titre) : null);
                if (!configure) return lienConfigurer();
                if (lu) return creer('span', { className: 'vide', textContent: 'Aucun' });
                return etat.erreur ? creer('span', { className: 'ccc-cms-info erreur', textContent: etat.erreur }) : creer('span', { className: 'ccc-cms-onde' });
            };
            poser(form, ':scope > .ccc-cms-zone', JSON.stringify([c?.texte, c?.le, editeur, configure, lu || etat.erreur]),
                () => creer('div', { className: 'ccc-cms-zone' }, creer('strong', { textContent: 'Commentaire CMS' }), contenu()), e => form.append(e));
        }

        for (const n of document.querySelectorAll('table tr .card-number')) {
            const s = serieDeLigne(n.closest('tr'));
            if (s) poserIcone(s.cellule, 'series', s.id, s.titre);
        }
        rendreNotation();
    }

    function serieDeLigne(tr) {
        const entetes = [...(tr.closest('table')?.tHead?.rows[0]?.cells || [])].map(texteDe);
        const [jeu, nom] = [/^(jeu|game)$/i, /^ext\.?$/i].map(r => tr.cells[entetes.findIndex(t => r.test(t))]);
        const id = cleSerie(texteDe(jeu), texteDe(nom));
        return id && { id, cellule: nom, titre: `${texteDe(jeu)} - ${texteDe(nom)}` };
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
        poser(zone, ':scope > .ccc-cms-texte', JSON.stringify([s.id, c?.texte, c?.le, editeur]),
            () => c?.texte && bloc(c, 'serie', s.titre, editeur ? () => ouvrirEditeur('series', s.id, s.titre) : null), e => (mot || notation).before(e));
        if (!mot) return;
        // Commentaire affiché : son crayon suffit, la bulle "+" disparaît
        if (c?.texte) { mot.querySelector(':scope > .ccc-cms-icone')?.remove(); mot.classList.remove('ccc-cms-hote'); } else poserIcone(mot, 'series', s.id, s.titre);
    }

    // ================== PAGES DES EXTENSIONS ==================
    const [, jeuId, extId] = chemin.match(/^\/admin\/games\/(\d+)\/extensions\/(?:(\d+)\/edit|list)$/) || [];
    let jeu = null;

    // Les cartes affichent l'abréviation du jeu (POK), les pages d'extensions son numéro
    async function trouverJeu() {
        jeu = GM_getValue('jeux', {})[jeuId];
        if (jeu) return;
        const r = await fetch(`${RACINE}/admin/games/list`, { credentials: 'same-origin' });
        const d = new DOMParser().parseFromString(await r.text(), 'text/html'), jeux = {};
        for (const tr of d.querySelectorAll('table tbody tr')) {
            const n = tr.querySelector('a[href*="/extensions/list"]')?.getAttribute('href').match(/games\/(\d+)\//)?.[1];
            if (n) jeux[n] = texteDe(tr.cells[1]);
        }
        GM_setValue('jeux', jeux);
        jeu = jeux[jeuId];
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
            if (id) poserIcone(tr.cells[iNom], 'series', id, `${jeu} - ${nom}`);
        }
    }

    let fiche = null;
    function rendreFiche() {
        const champNom = document.querySelector('[name="card_extension[name]"]'), form = champNom?.form;
        if (!jeu || !form) return;
        fiche ||= construireFiche(form, champNom.defaultValue);
        const c = lireCache('series', fiche.id), editeur = peutEcrire('series');
        fiche.t.style.display = fiche.pied.style.display = editeur ? '' : 'none';
        // Un texte en cours de saisie n'est jamais écrasé par une relecture
        if (editeur && contenuUtile('series', fiche.t.value) === fiche.initial) {
            const u = contenuUtile('series', c?.texte);
            if (fiche.initial !== u || !fiche.t.value) fiche.t.value = texteDepart('series', c);
            Object.assign(fiche, { initial: u, vu: c?.le || 0 });
        }
        const etiquette = JSON.stringify([editeur, c?.texte, c?.le, !!acces(), connu('series'), etat.erreur]);
        if (fiche.lecture.dataset.etat === etiquette) return;
        fiche.lecture.dataset.etat = etiquette;
        fiche.lecture.replaceChildren(...editeur ? [] : [c?.texte ? bloc(c, 'serie', '') : !acces() ? lienConfigurer()
            : etat.erreur ? creer('span', { className: 'ccc-cms-info erreur', textContent: etat.erreur })
                : creer('span', { className: 'ccc-cms-info', textContent: connu('series') ? 'Aucun' : 'Chargement...' })]);
    }

    function construireFiche(form, nom) {
        const { t, puces } = zoneSaisie(''), info = creer('span', { className: 'ccc-cms-info' }), lecture = creer('div');
        const valider = creer('button', { type: 'button', className: 'btn btn-primary', textContent: 'Enregistrer le commentaire' });
        const pied = creer('div', { className: 'ccc-cms-pied' }, puces, info, valider);
        const f = { id: cleSerie(jeu, nom), t, lecture, pied, initial: '', vu: 0 };
        const dire = (m, classe = '') => { info.textContent = m; info.className = `ccc-cms-info ${classe}`; };
        t.addEventListener('input', () => dire(''));
        valider.onclick = async () => {
            if (contenuUtile('series', t.value) === f.initial) { dire('Aucun changement à enregistrer'); return; }
            valider.disabled = true;
            dire('Enregistrement...');
            const envoye = contenuUtile('series', t.value);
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
        form.append(creer('div', { className: 'ccc-cms-fiche' }, creer('label', { className: 'control-label', textContent: 'Commentaire CMS' }),
            creer('p', { className: 'ccc-cms-aide', textContent: 'Affiché au-dessus de "Notation" pour toutes les cartes de cette extension. S\'enregistre à part du bouton "Valider" ci-dessus.' }), lecture, t, pied));
        return f;
    }

    // ================= LISTE DES COMMANDES =================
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
        } finally { devoiler(); }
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
        const g = GM_getValue('gabarit', null) || {
            titres: ['Numéro de commande', 'Date', 'Prénom', 'Nom', 'Total', 'Item', 'Traitement', 'Status', 'Status Livraison', 'Livraison', 'Commentaire CCC', 'Actions'],
            largeurs: [103, 58, 99, 102, 53, 25, 77, 55, 72, 128, 112, 41], filtres: [0, 2, 3, 6, 7, 8, 9, 10], haut: 90, entete: 62, filtre: 58, ligne: 57, nombre: 50,
        };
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
        GM_setValue('gabarit', {
            titres: [...e.cells].map(texteDe), largeurs: [...e.cells].map(c => c.offsetWidth),
            filtres: [...f.cells].flatMap((c, i) => c.querySelector('input, select') ? [i] : []),
            haut: Math.round(table.getBoundingClientRect().top - zone.getBoundingClientRect().top),
            entete: e.offsetHeight, filtre: f.offsetHeight, ligne: hauteurs[hauteurs.length >> 1], nombre: Math.min(lignes.length, 50),
        });
    }

    // ======================= DÉMARRAGE =======================
    function rendre() {
        try {
            if (estCommande) rendreCommande();
            else if (extId) rendreFiche();
            else if (jeuId) rendreListeExtensions();
        } catch (e) { console.error('[CCC personnalisation]', e); }
    }

    GM_registerMenuCommand("Commentaires CMS : configurer l'accès", configurer);
    if (chemin === '/admin/ecommerce/orders') pageListe().catch(e => console.error('[CCC personnalisation]', e));

    const pret = () => {
        if (!estCommande && !jeuId) return;
        activerBulles();
        rendre();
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
