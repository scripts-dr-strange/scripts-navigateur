// ==UserScript==
// @name         CCC - Scans oubliés
// @namespace    https://www.cccgrading.com/
// @version      1.4.0
// @description  Scans en attente : couleurs (oublié, urgent, déjà expédié, pas soudé), date de fin et mode de traitement, bouton d'analyse qui écrit "Scan oublié" dans le commentaire CCC. Historique des imports : anomalies affichées sur la ligne et surlignées dans les logs.
// @match        https://www.cccgrading.com/*/admin/card-order-items/scans*
// @match        https://www.cccgrading.com/*/admin/card-scan-imports*
// @run-at       document-start
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_setClipboard
// @grant        GM_xmlhttpRequest
// @grant        GM_registerMenuCommand
// @grant        unsafeWindow
// @connect      script.google.com
// @connect      script.googleusercontent.com
// @updateURL    https://raw.githubusercontent.com/scripts-dr-strange/scripts-navigateur/main/ccc-scans-oublies.user.js
// @downloadURL  https://raw.githubusercontent.com/scripts-dr-strange/scripts-navigateur/main/ccc-scans-oublies.user.js
// ==/UserScript==

(function () {
    'use strict';

    // ======================= RÉGLAGES =======================
    const MARGE_IMPORT_MIN = 5;         // une soudure faite moins de X min avant un import n'est pas considérée comme couverte
    const IMPORT_BLOQUE_MIN = 30;       // un import non terminé après X min est signalé
    const NB_IMPORTS_LUS = 20;          // imports lus pour savoir quels jours sont couverts
    const NB_IMPORTS_RESUME = 5;        // imports dont les anomalies sont reprises dans la pop-up
    const CACHE_COMMANDE_MIN = 10;      // durée de validité des infos de commande (affichage seulement)
    const REQUETES_PARALLELES = 8;
    const DELAI_MAX_MS = 45000;
    const ATTENTE_MAX_MS = 20000;       // au-delà, la liste s'affiche même si tout n'est pas chargé
    const APPEL_ANTICIPE_JOURS = 10;    // au-delà, la feuille Soudure est relue en entier
    const CARTES_VISIBLES = 3;          // cartes en erreur affichées avant "+ X autres"
    const JOURS_SUIVI = 45;             // durée de suivi d'un oubli pour passer son commentaire en "OK"

    // =================== LOGIQUE (testée) ===================
    const deux = n => String(n).padStart(2, '0');
    const heureLocale = d => `${jourDe(d)}T${deux(d.getHours())}:${deux(d.getMinutes())}:${deux(d.getSeconds())}`;
    const jourDe = d => `${d.getFullYear()}-${deux(d.getMonth() + 1)}-${deux(d.getDate())}`;

    // "15/12/2026 10:56:25" ou "15/12/2026"
    function lireDateFr(texte) {
        const m = String(texte || '').match(/(\d{2})\/(\d{2})\/(\d{4})(?:\s+(\d{2}):(\d{2})(?::(\d{2}))?)?/);
        return m ? new Date(+m[3], m[2] - 1, +m[1], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0)) : null;
    }

    function paques(a) {
        const c = Math.floor(a / 100), n = a % 19, k = Math.floor((c - 17) / 25);
        let i = (c - Math.floor(c / 4) - Math.floor((c - k) / 3) + 19 * n + 15) % 30;
        i -= Math.floor(i / 28) * (1 - Math.floor(i / 28) * Math.floor(29 / (i + 1)) * Math.floor((21 - n) / 11));
        const j = (a + Math.floor(a / 4) + i + 2 - c + Math.floor(c / 4)) % 7;
        const l = i - j, mois = 3 + Math.floor((l + 40) / 44);
        return new Date(a, mois - 1, l + 28 - 31 * Math.floor(mois / 4));
    }

    function estOuvre(d) {
        if (d.getDay() === 0 || d.getDay() === 6) return false;
        const a = d.getFullYear(), p = paques(a);
        const feries = [[1, 1], [5, 1], [5, 8], [7, 14], [8, 15], [11, 1], [11, 11], [12, 25]]
            .map(([m, j]) => jourDe(new Date(a, m - 1, j)));
        for (const n of [1, 39, 50]) feries.push(jourDe(new Date(a, p.getMonth(), p.getDate() + n)));
        return !feries.includes(jourDe(d));
    }

    // Nombre de jours ouvrés complets strictement entre deux dates
    function joursOuvresComplets(debut, fin) {
        let n = 0;
        const d = new Date(debut.getFullYear(), debut.getMonth(), debut.getDate() + 1);
        while (jourDe(d) < jourDe(fin)) {
            if (estOuvre(d)) n++;
            d.setDate(d.getDate() + 1);
        }
        return n;
    }

    // [1] -> "1" ; [1,3] -> "1 & 3" ; [3,4,5] -> "3 à 5" ; [1,3,4,5,8] -> "1, 3 à 5 & 8"
    function formaterPositions(positions) {
        const p = [...new Set(positions)].sort((a, b) => a - b), morceaux = [];
        for (let i = 0; i < p.length;) {
            let j = i;
            while (p[j + 1] === p[j] + 1) j++;
            if (j - i >= 2) morceaux.push(`${p[i]} à ${p[j]}`);
            else for (let k = i; k <= j; k++) morceaux.push(String(p[k]));
            i = j + 1;
        }
        return morceaux.length < 2 ? morceaux.join('') : `${morceaux.slice(0, -1).join(', ')} & ${morceaux.at(-1)}`;
    }

    function formaterNoms(noms) {
        const n = new Map();
        for (const nom of noms) {
            const propre = nom.replace(/\|/g, '/').replace(/\s+/g, ' ').trim();
            n.set(propre, (n.get(propre) || 0) + 1);
        }
        return [...n].map(([nom, k]) => k > 1 ? `${nom} (x${k})` : nom).join(', ');
    }

    const MOIS = ['Janv.', 'Févr.', 'Mars', 'Avr.', 'Mai', 'Juin', 'Juil.', 'Août', 'Sept.', 'Oct.', 'Nov.', 'Déc.'];

    // "Aujourd'hui à 16h12", "Hier à 12h10", "12 Déc. à 15h10" ; sans l'heure si avecHeure est faux
    function dateCourte(d, maintenant, avecHeure) {
        const minuit = x => Date.UTC(x.getFullYear(), x.getMonth(), x.getDate());
        const ecart = (minuit(d) - minuit(maintenant)) / 864e5;
        const jour = { '-2': 'Avant-hier', '-1': 'Hier', 0: "Aujourd'hui", 1: 'Demain', 2: 'Après-demain' }[ecart]
            || `${d.getDate()} ${MOIS[d.getMonth()]}${d.getFullYear() === maintenant.getFullYear() ? '' : ` ${d.getFullYear()}`}`;
        return avecHeure ? `${jour} à ${deux(d.getHours())}h${deux(d.getMinutes())}` : jour;
    }

    // Mention ajoutée au commentaire quand la commande est déjà avancée
    function mentionCommande(c) {
        if (c.expediee || c.terminee) return 'DÉJÀ EXPÉDIÉ';
        if (c.suivi) return "ÉTIQUETTE D'ENVOI DÉJÀ FAITE";
        if (c.contacte) return 'CLIENT DÉJÀ CONTACTÉ';
        return '';
    }

    // doute : carte jamais vue à la soudure, le scan est peut-être oublié
    function construireBloc(cartes, mention, doute) {
        const c = [...cartes].sort((a, b) => a.position - b.position), s = c.length > 1 ? 's' : '';
        return `| Scan${s} oublié${s} n°${formaterPositions(c.map(x => x.position))} - ${formaterNoms(c.map(x => x.nom))}`
            + `${mention ? ` - ${mention}` : ''} ${doute ? '??? Vérifier' : '!!!'} |`;
    }

    const BLOC = /\|\s*Scans? oubliés? [^|]*\|/gi;
    const normaliser = t => String(t || '').replace(/\r\n?/g, '\n').trim();

    // Les blocs écrits avant l'ajout de "n°" sont considérés comme à jour
    const memeCommentaire = (a, b) => normaliser(a).replace(/n°/g, '') === normaliser(b).replace(/n°/g, '');

    // Remplace l'ancien bloc du script et les lignes "Scan oublié..." écrites à la main ; garde tout le reste
    function fusionnerCommentaire(existant, bloc) {
        const remplace = [], garde = [];
        for (const ligne of normaliser(existant).replace(BLOC, '\u0000').split('\n')) {
            if (/^\s*scans?\s+oubli/i.test(ligne)) remplace.push(ligne.replace(/\u0000/g, '').trim());
            else if (ligne.replace(/\u0000/g, '').trim() || !ligne.includes('\u0000')) garde.push(ligne.replace(/\s*\u0000\s*/g, ' ').trimEnd());
        }
        return { texte: normaliser([...garde, bloc].join('\n')), remplace };
    }

    // "| Scan oublié 1 - Mew ex !!! |" -> "| Scan oublié 1 - Mew ex - OK |". null si rien à passer en OK.
    function passerEnOk(existant) {
        const avant = normaliser(existant);
        const apres = avant.replace(BLOC, b => b.replace(
            /(?: - (?:DÉJÀ EXPÉDIÉ|ÉTIQUETTE D'ENVOI DÉJÀ FAITE|CLIENT DÉJÀ CONTACTÉ))?\s*(?:!!!|\?\?\? Vérifier)\s*\|$/, ' - OK |'));
        return apres === avant ? null : apres;
    }

    // ---- Logs d'import ----
    function analyserLogs(texte) {
        const fichiers = new Map(), faces = {}, deja = new Set(), illisibles = [], autres = [], jours = new Set();
        for (const ligne of texte.split('\n')) {
            const m = ligne.match(/^\[(\w+)\] \S+ \S+ - (?:\[file:([^\]]+)\] )?(.*?)(?: \[memory[^\]]*\])?\s*$/);
            if (!m) continue;
            const [, niveau, fichier, message] = m, cert = message.match(/'(\d{9})'/)?.[1];
            if (fichier) {
                const j = fichier.match(/CCC-(\d{2})(\d{2})(\d{2})\d/);
                if (j) jours.add(`20${j[3]}-${j[2]}-${j[1]}`);
                if (!fichiers.has(fichier)) fichiers.set(fichier, { cert: null, issue: false });
            }
            const f = fichiers.get(fichier);
            if (f && cert) f.cert = cert;
            if (/added to card/.test(message) && cert) { faces[cert] = (faces[cert] || 0) + 1; f.issue = true; }
            else if (/already has a (front|back) scan/.test(message) && cert) { deja.add(cert); f.issue = true; }
            else if (/could not find certification code/.test(message)) { illisibles.push(fichier); f.issue = true; }
            else if (/^Skipped/.test(message)) { if (f) f.issue = true; }
            else if (niveau !== 'info') { autres.push(message); if (f) f.issue = true; }
        }
        const perdus = [...fichiers].filter(([, f]) => !f.issue).map(([nom, f]) => ({ fichier: nom, cert: f.cert }));
        const uneFace = Object.keys(faces).filter(c => faces[c] === 1 && !deja.has(c));
        return { jours: [...jours].sort(), ajoutees: Object.keys(faces), completes: Object.keys(faces).filter(c => faces[c] > 1 || deja.has(c)), deja: [...deja], illisibles, perdus, uneFace, autres };
    }

    // { texte, certs, corrigee } ; corrigees = cartes complétées par un import plus récent
    function decrireAnomalies(a, corrigees) {
        const t = [], pl = (n, un, des) => `${n} ${n > 1 ? des : un}`;
        const ajouter = (texte, certs = [], corrigee = false) => t.push({ texte, certs, corrigee });
        if (a.illisibles.length) {
            const f = a.illisibles.map(x => x.replace(/\.\w+$/, ''));
            ajouter(`${pl(f.length, 'carte non reconnue', 'cartes non reconnues')} (n° illisible) : ${f.length > 1 ? `${f[0]} à ${f.at(-1)}` : f[0]}`);
        }
        const manque = [...new Set([...a.uneFace, ...a.perdus.map(p => p.cert).filter(Boolean)])];
        const ouvertes = manque.filter(c => !corrigees.has(c)), reglees = manque.filter(c => corrigees.has(c));
        if (ouvertes.length) ajouter(pl(ouvertes.length, 'carte avec une face manquante', 'cartes avec une face manquante'), ouvertes);
        if (reglees.length) ajouter(`${pl(reglees.length, 'face manquante, corrigée', 'faces manquantes, corrigées')} par un import suivant`, reglees, true);
        const sansCert = a.perdus.filter(p => !p.cert).length;
        if (sansCert) ajouter(`${pl(sansCert, 'photo ignorée', 'photos ignorées')} sans explication`);
        if (a.deja.length) ajouter(a.ajoutees.length
            ? pl(a.deja.length, 'carte avait déjà ses scans', 'cartes avaient déjà leurs scans')
            : `Import en double (${pl(a.deja.length, 'carte', 'cartes')} déjà scannée${a.deja.length > 1 ? 's' : ''})`, a.deja);
        if (a.autres.length) ajouter(`${pl(a.autres.length, 'autre erreur', 'autres erreurs')} : ${a.autres[0].slice(0, 90)}`,
            [...new Set(a.autres.flatMap(x => x.match(/\b\d{9}\b/g) || []))]);
        return t;
    }

    const anomalieEnTexte = a => a.texte + (a.certs.length ? ` : ${a.certs.slice(0, 5).join(', ')}${a.certs.length > 5 ? '...' : ''}` : '');

    function jourOuvrePrecedent(jour) {
        const d = new Date(`${jour}T12:00:00`);
        do d.setDate(d.getDate() - 1); while (!estOuvre(d));
        return jourDe(d);
    }

    function ligneEnAnomalie(ligne, a) {
        if (/^\[(?!info\])\w+\]/.test(ligne) || /\] Skipped/.test(ligne)) return true;
        const f = ligne.match(/\[file:([^\]]+)\]/)?.[1];
        return !!f && a.perdus.some(p => p.fichier === f);
    }

    // Le scan d'une carte passée au stand à l'instant t devrait-il déjà être importé ?
    function estCouvert(t, imports) {
        return imports.some(i => i.termine && i.cree - t >= MARGE_IMPORT_MIN * 60000 && i.jours.length && i.jours.at(-1) >= jourDe(t));
    }

    // etat : 'noir' | 'rouge' | 'rose' | 'bleu' | 'jour' (gradée aujourd'hui, pas soudée) | 'attente' (soudée, import pas encore fait) | 'inconnu'
    // doute : pas dans la feuille Soudure depuis trop longtemps, oubli probable à vérifier
    function classer(carte, commande, soudures, imports, maintenant) {
        const alertes = [];
        if (!commande) return { etat: 'inconnu', alertes: ['Page de la commande illisible'] };
        if (commande.annulee) return { etat: 'inconnu', alertes: ['Commande annulée'] };
        if (!carte.certifiee) return { etat: 'inconnu', alertes: ['Date de certification illisible'] };
        // Une soudure antérieure à la certification concerne un autre passage : elle ne compte pas
        const soudee = (soudures || []).map(s => new Date(s)).filter(s => s >= carte.certifiee).sort((a, b) => a - b)[0];
        const urgent = commande.fin && jourDe(commande.fin) <= jourDe(maintenant);
        const finie = commande.expediee || commande.terminee;
        const passage = soudee || (finie ? carte.certifiee : null);
        if (passage) {
            if (!estCouvert(passage, imports)) return { etat: 'attente', alertes, soudee };
            if (!soudee) alertes.push('Absente de la feuille Soudure');
            if (finie) { alertes.unshift(commande.expediee ? 'Commande déjà expédiée' : 'Commande déjà terminée'); return { etat: 'noir', alertes, soudee }; }
            if (commande.suivi) alertes.push("Étiquette d'envoi déjà faite : récupérer la commande avant son départ");
            if (commande.contacte) alertes.push('Client déjà contacté');
            return { etat: urgent ? 'rouge' : 'rose', alertes, soudee };
        }
        if (joursOuvresComplets(carte.certifiee, maintenant) >= 1) {
            alertes.push(`Gradée le ${carte.certifiee.toLocaleDateString('fr-FR')} et toujours pas dans la feuille Soudure : vérifier si le scan a été oublié`);
            if (commande.suivi) alertes.push("Étiquette d'envoi déjà faite : récupérer la commande avant son départ");
            if (commande.contacte) alertes.push('Client déjà contacté');
            return { etat: urgent ? 'rouge' : 'rose', alertes, doute: true };
        }
        if (commande.fin && jourDe(commande.fin) < jourDe(maintenant)) alertes.push('Date de fin de traitement dépassée');
        return { etat: jourDe(carte.certifiee) < jourDe(maintenant) ? 'bleu' : 'jour', alertes };
    }
    // ================= FIN LOGIQUE (testée) =================

    const RACINE = location.pathname.match(/^\/[a-z]{2}(?=\/admin)/)?.[0] || '/fr';
    const urlCommande = n => `${RACINE}/admin/ecommerce/orders/${n}/show`;
    const texteDe = e => (e?.textContent || '').replace(/\s+/g, ' ').trim();

    const creer = (balise, props = {}, ...enfants) => {
        const e = Object.assign(document.createElement(balise), props);
        e.append(...enfants);
        return e;
    };

    async function lirePage(url, options) {
        const r = await fetch(url, { credentials: 'same-origin', signal: AbortSignal.timeout(DELAI_MAX_MS), ...options });
        if (/\/login/.test(r.url)) throw new Error('Session du CMS expirée : se reconnecter puis recharger la page.');
        if (!r.ok) throw new Error(`Le CMS a répondu une erreur ${r.status}.`);
        return new DOMParser().parseFromString(await r.text(), 'text/html');
    }

    // Le CMS construit ou pagine ses tableaux après le chargement de la page : on attend qu'ils soient prêts
    async function attendreTableau() {
        for (const debut = Date.now(); Date.now() - debut < DELAI_MAX_MS;) {
            const table = document.querySelector('.dataTables_wrapper table');
            if (table?.tHead?.rows.length && table.tBodies.length) {
                const dt = unsafeWindow.jQuery?.fn?.dataTable;
                if (!dt || dt.isDataTable(table)) return table;
            }
            await new Promise(r => setTimeout(r, 40));
        }
        console.warn('[CCC scans oubliés] tableau introuvable sur cette page');
        return null;
    }

    // Dès que l'élément existe dans la page, avant même la fin du chargement
    function attendreElement(selecteur) {
        return new Promise(ok => {
            const voir = () => { const e = document.querySelector(selecteur); if (e) { obs.disconnect(); ok(e); } };
            const obs = new MutationObserver(voir);
            obs.observe(document, { childList: true, subtree: true });
            document.addEventListener('DOMContentLoaded', () => { voir(); obs.disconnect(); ok(null); }, { once: true });
            voir();
        });
    }

    async function enParallele(liste, action) {
        const file = [...liste];
        await Promise.all(Array.from({ length: REQUETES_PARALLELES }, async () => {
            while (file.length) await action(file.shift());
        }));
    }

    ajouterStyle(`
        .ccc-so-rose > td { background: #ffc9e3 !important; color: #222 !important; }
        .ccc-so-rouge > td { background: #ff5a5a !important; color: #fff !important; }
        .ccc-so-bleu > td { background: #cfe6ff !important; color: #222 !important; }
        .ccc-so-noir > td { background: #1c1c1c !important; color: #fff !important; }
        .ccc-so-rouge > td:not(:last-child) > a, .ccc-so-noir > td:not(:last-child) > a { color: #fff !important; }
        .ccc-so-col [class*="_ultra-express"] { background: #eaff00 !important; color: #222 !important; }
        .ccc-so-alerte { cursor: help; margin-right: 5px; font-size: 15px; }
        .ccc-so-table > thead { position: sticky; top: 0; z-index: 20; }
        .ccc-so-table > thead th { background: #ededed !important; }
        .ccc-so-table > thead > tr:first-child > th { box-shadow: 0 2px 3px #0003; }
        .ccc-so-table > tbody td.ccc-so-court { white-space: nowrap; }
        [data-ccc-bulle] { cursor: help; }
        .ccc-so-op { display: inline-block; padding: 2px 10px; border-radius: 10px; white-space: nowrap; }
        .ccc-so-com { margin-left: 8px; font-size: 17px; vertical-align: middle; top: 0 !important; color: #111; }
        /* Même icône et même contour : seul le remplissage change */
        .ccc-so-com { -webkit-text-stroke: 1.3px #111; }
        .ccc-so-com.autre { color: transparent; }
        .ccc-so-rouge .ccc-so-com, .ccc-so-noir .ccc-so-com { -webkit-text-stroke-color: #fff; }
        .ccc-so-rouge .ccc-so-com:not(.autre), .ccc-so-noir .ccc-so-com:not(.autre) { color: #fff; }
        .ccc-so-echue { background: #ff5a5a !important; color: #fff !important; }
        .ccc-so-rouge .ccc-so-echue { background: #fff !important; color: #d00000 !important; }
        .ccc-so-vide { font-style: italic; opacity: .6; }
        .ccc-so-bulle { position: fixed; z-index: 99998; max-width: 420px; padding: 8px 11px; border-radius: 5px; background: #222; color: #fff; font-size: 13px; line-height: 1.45; white-space: pre-wrap; overflow-wrap: anywhere; pointer-events: none; box-shadow: 0 3px 12px #0005; }
        .ccc-so-barre { display: flex; flex-wrap: wrap; gap: 8px 14px; align-items: center; margin: 0 0 12px; }
        .ccc-so-legende { display: inline-flex; align-items: center; gap: 5px; font-size: 13px; }
        .ccc-so-legende i { width: 14px; height: 14px; border-radius: 3px; border: 1px solid #0002; }
        .ccc-so-barre [hidden] { display: none !important; }
        .ccc-so-info { font-size: 13px; }
        .ccc-so-barre > .ccc-so-info { flex: 0 0 100%; min-height: 20px; }
        html.ccc-so-charge #datatable { display: none; }
        #datatable > .dataTables_wrapper { padding-top: 10px !important; }
        .ccc-so-haut { display: flex; align-items: flex-end; gap: 32px; margin: 4px 0 16px; }
        .ccc-so-haut > .dataTables_filter { flex: 0 0 auto; margin: 0 !important; }
        .ccc-so-panneau { flex: 1 1 auto; min-width: 0; display: flex; align-items: flex-start; gap: 32px; }
        .ccc-so-panneau > div:first-child { flex: 0 1 300px; min-width: 200px; }
        .ccc-so-panneau > div:last-child { flex: 1 1 auto; min-width: 0; }
        .ccc-so-panneau h5 { margin: 0 0 7px; font-size: 14px; font-weight: 600; }
        .ccc-so-panneau p { margin: 0 0 3px; font-size: 13px; line-height: 1.4; }
        .ccc-so-panneau .ok { color: #1d7a33; }
        .ccc-so-panneau .erreur { color: #d00000; font-weight: 600; }
        .ccc-so-ultra { max-height: 250px; overflow: auto; }
        .ccc-so-ultra table { width: auto; font-size: 13px; border-collapse: collapse; }
        .ccc-so-ultra th { padding: 2px 11px; font-size: 12px; font-weight: 400; opacity: .7; white-space: nowrap; }
        .ccc-so-ultra td { padding: 5px 11px; background: #fff; border-bottom: 3px solid #ededed; white-space: nowrap; }
        .ccc-so-squelette table { table-layout: fixed; }
        .ccc-so-squelette td { vertical-align: middle !important; }
        .ccc-so-squelette i { display: block; height: 11px; border-radius: 6px; background: linear-gradient(90deg, #dfe3e8 25%, #f1f3f6 50%, #dfe3e8 75%) 0 0 / 300% 100%; animation: ccc-so-onde 1.4s linear infinite; }
        @keyframes ccc-so-onde { from { background-position: 150% 0; } to { background-position: -150% 0; } }
        @media (prefers-reduced-motion: reduce) { .ccc-so-squelette i { animation: none; } }
        .ccc-so-info.erreur { color: #c00; font-weight: 600; }
        .ccc-so-anomalies { float: right; width: 310px; max-width: 50%; text-align: left; color: #d00000; font-weight: 600; }
        .ccc-so-anomalie.reglee { color: #8a6d00; font-weight: 400; }
        .ccc-so-anomalie a { color: inherit; text-decoration: underline; text-underline-offset: 2px; }
        .ccc-so-anomalie a:hover { color: #2b3c55; }
        .ccc-so-carte { display: inline-block; margin-right: 10px; white-space: nowrap; font-weight: 400; }
        .ccc-so-cde > i { display: inline-block; width: 122px; height: 10px; border-radius: 5px; vertical-align: middle; background: linear-gradient(90deg, #dfe3e8 25%, #f1f3f6 50%, #dfe3e8 75%) 0 0 / 300% 100%; animation: ccc-so-onde 1.4s linear infinite; }
        .ccc-so-plus { border: 0; padding: 0; background: none; color: inherit; font-weight: 400; text-decoration: underline; white-space: nowrap; }
        .ccc-so-panneau .ccc-so-anomalie { margin: 0 0 3px; font-size: 13px; line-height: 1.5; }
        .ccc-so-logs { max-height: 420px; overflow: auto; margin: 0; padding: 8px; background: #fff; border: 1px solid #999; font: 12px/1.5 Menlo, monospace; white-space: pre-wrap; }
        .ccc-so-logs mark { display: block; background: #ffb3b3; color: #900; font-weight: 600; }
        .ccc-so-voile { position: fixed; inset: 0; background: #0007; z-index: 99999; display: flex; align-items: center; justify-content: center; }
        .ccc-so-pop { background: #fff; color: #222; width: min(760px, 92vw); max-height: 86vh; display: flex; flex-direction: column; border-radius: 6px; padding: 22px 26px; box-shadow: 0 10px 40px #0006; }
        .ccc-so-pop h3 { margin: 0 0 12px; }
        .ccc-so-pop .corps { overflow: auto; white-space: pre-wrap; font-size: 14px; line-height: 1.55; }
        .ccc-so-pop .pied { display: flex; justify-content: space-between; align-items: center; gap: 12px; margin-top: 16px; }
        .ccc-so-pop input { width: 100%; margin: 4px 0 12px; padding: 7px; border: 1px solid #999; }
    `);
    function ajouterStyle(css) { (document.head || document.documentElement).append(creer('style', { textContent: css })); }

    // Infobulle immédiate (celle du navigateur met une seconde à apparaître)
    function activerBulles() {
        let bulle;
        const fermer = () => { bulle?.remove(); bulle = null; };
        document.addEventListener('mouseover', e => {
            fermer();
            const cible = e.target.closest?.('[data-ccc-bulle]');
            if (!cible) return;
            bulle = creer('div', { className: 'ccc-so-bulle', textContent: cible.dataset.cccBulle });
            document.body.append(bulle);
            const c = cible.getBoundingClientRect(), b = bulle.getBoundingClientRect();
            bulle.style.left = `${Math.max(6, Math.min(c.left, innerWidth - b.width - 6))}px`;
            bulle.style.top = `${c.bottom + b.height + 8 < innerHeight ? c.bottom + 6 : Math.max(6, c.top - b.height - 6)}px`;
        });
        document.addEventListener('scroll', fermer, { capture: true, passive: true });
    }
    const avecBulle = (e, texte) => { e.dataset.cccBulle = texte; return e; };

    // ---- Imports ----
    // Les logs d'un import terminé ne changent plus : ils ne sont lus qu'une fois par Mac
    async function lireImports(lignes) {
        const cache = GM_getValue('imports', {}), neuf = {};
        const imports = lignes;
        await enParallele(imports, async i => {
            let a = i.termine && cache[i.id];
            if (!a) {
                const d = await lirePage(`${RACINE}/admin/card-scan-imports/${i.id}/logs`);
                const zone = d.querySelector('textarea');
                if (!zone) throw new Error(`Logs de l'import ${i.id} illisibles.`);
                a = analyserLogs(zone.textContent);
            }
            if (i.termine) neuf[i.id] = a;
            Object.assign(i, { jours: a.jours, analyse: a });
        });
        const connus = Object.entries({ ...cache, ...neuf }).sort((x, y) => y[0] - x[0]).slice(0, 100);
        GM_setValue('imports', Object.fromEntries(connus));
        for (const i of imports) {
            // Cartes complétées par un import plus récent
            const corrigees = new Set(connus.filter(([id]) => +id > i.id).flatMap(([, a]) => a.completes));
            i.anomalies = decrireAnomalies(i.analyse, corrigees);
            i.ouvert = i.anomalies.some(x => !x.corrigee);
            if (!i.termine && Date.now() - i.cree > IMPORT_BLOQUE_MIN * 60000) { i.anomalies.unshift({ texte: 'Import jamais terminé', certs: [] }); i.ouvert = true; }
        }
        return imports;
    }

    // ---- Commande d'une carte en erreur, d'après son n° de certification ----
    // Chaque recherche dans "Liste des cartes" prend environ 5 s au CMS : une seule à la fois, par journée entière
    // dès 3 cartes, et le résultat est gardé (une carte ne change pas de commande)
    async function chercherCartes(colonne, valeur, nombre) {
        const r = await fetch(`${RACINE}/admin/card-order-items`, {
            method: 'POST', credentials: 'same-origin', signal: AbortSignal.timeout(DELAI_MAX_MS), headers: { 'X-Requested-With': 'XMLHttpRequest' },
            body: new URLSearchParams({ _dt: 'CardOrderItemListDatatable', draw: 1, start: 0, length: nombre, [`columns[${colonne}][search][value]`]: valeur }),
        });
        const res = {};
        for (const c of (await r.json()).data || []) {
            const cert = String(c.certificationCode).replace(/<[^>]*>/g, '').replace(/\D/g, ''), n = String(c.orderNumber).match(/orders\/(\d+)/)?.[1];
            if (cert && n) res[cert] = n;
        }
        return res;
    }
    const COLONNE_CERT = 3, COLONNE_CERTIFIEE_LE = 5;

    const casesCommande = new Map(); // certification -> emplacements à compléter
    function remplirCommandes(certs, trouvees, definitif) {
        for (const c of certs) for (const e of casesCommande.get(c) || []) {
            if (trouvees[c]) e.replaceChildren('commande ', lienExterne(urlCommande(trouvees[c]), trouvees[c]));
            else if (definitif) e.replaceChildren('commande introuvable');
        }
    }

    let fileCommandes = Promise.resolve();
    function trouverCommandes(imports) {
        const tache = async () => {
            for (const i of imports) {
                const certs = [...new Set(i.anomalies.flatMap(a => a.certs))], connues = GM_getValue('cartes', {});
                let reste = certs.filter(c => !connues[c]);
                const retenir = lot => {
                    const utiles = Object.fromEntries(reste.filter(c => lot[c]).map(c => [c, lot[c]]));
                    Object.assign(connues, utiles);
                    GM_setValue('cartes', Object.fromEntries(Object.entries({ ...GM_getValue('cartes', {}), ...utiles }).slice(-3000)));
                    reste = reste.filter(c => !connues[c]);
                    remplirCommandes(certs, connues);
                };
                remplirCommandes(certs, connues);
                try {
                    let jour = i.jours.at(-1);
                    for (let k = 0; k < 2 && jour && reste.length >= 3; k++, jour = jourOuvrePrecedent(jour)) retenir(await chercherCartes(COLONNE_CERTIFIEE_LE, jour, 3000));
                    for (const c of reste.slice(0, 10)) retenir(await chercherCartes(COLONNE_CERT, c, 1));
                } catch (e) { console.warn('[CCC scans oubliés] commandes des cartes en erreur', e); }
                remplirCommandes(certs, connues, true);
            }
        };
        fileCommandes = fileCommandes.then(tache, tache);
    }

    const lienExterne = (href, texte) => creer('a', { href, target: '_blank', rel: 'noopener', textContent: texte });

    // Texte de l'anomalie, puis chaque carte : certification et commande cliquables
    function afficherAnomalie(a, classe) {
        const bloc = creer('div', { className: `ccc-so-anomalie ${classe}` }, `⚠️ ${a.texte}${a.certs.length ? ' : ' : ''}`);
        const cartes = a.certs.map(c => {
            const cde = creer('span', { className: 'ccc-so-cde' }, creer('i'));
            if (!casesCommande.has(c)) casesCommande.set(c, new Set());
            casesCommande.get(c).add(cde);
            return creer('span', { className: 'ccc-so-carte' }, lienExterne(`https://cccgrading.com/c/${c}`, c), ' (', cde, ')');
        });
        bloc.append(...cartes.slice(0, CARTES_VISIBLES));
        const autres = cartes.slice(CARTES_VISIBLES);
        if (autres.length) bloc.append(creer('button', { type: 'button', className: 'ccc-so-plus', textContent: `+ ${autres.length} autre${autres.length > 1 ? 's' : ''}`, onclick: e => e.currentTarget.replaceWith(...autres) }));
        return bloc;
    }

    function extraireLignesImports(racine) {
        return [...racine.querySelectorAll('tr')].map(tr => {
            const id = tr.querySelector('a[href*="/card-scan-imports/"][href$="/logs"]')?.getAttribute('href').match(/(\d+)\/logs$/)?.[1];
            return id && { id: +id, tr, cree: lireDateFr(texteDe(tr.cells[0])), termine: !!lireDateFr(texteDe(tr.cells[2])) };
        }).filter(i => i && i.cree);
    }

    // ---- Infos d'une commande ----
    function extraireCommande(d) {
        const badges = [...d.querySelectorAll('fieldset span.label-color')];
        const mode = badges.find(b => /label-processing-/.test(b.className));
        const statut = texteDe(d.querySelector('fieldset > h4 > span.label-color:not([class*="label-processing-"])')).toLowerCase();
        const champ = d.querySelector('[name="order[commentCCC]"]');
        if (!statut || !champ) throw new Error('page de commande inattendue');
        const entetes = [...d.querySelectorAll('table thead th')].map(texteDe);
        const iCert = Math.max(1, entetes.findIndex(t => /certif/i.test(t)));
        const positions = {};
        for (const tr of d.querySelectorAll('tr')) {
            const n = tr.querySelector('.card-number'), cert = texteDe(tr.cells[iCert]).replace(/\D/g, '');
            if (n && cert) positions[cert] = parseInt(texteDe(n), 10);
        }
        const fin = [...d.querySelectorAll('h5')].map(texteDe).find(t => /fin de traitement|end of processing/i.test(t));
        return {
            statut, positions,
            expediee: badges.some(b => b.classList.contains('label-shipped')),
            terminee: /termin|fulfilled|completed/.test(statut),
            contacte: /contact/.test(statut),
            annulee: /annul|cancel/.test(statut),
            suivi: /(?:num[ée]ro de suivi|tracking number)\s*:\s*[A-Z0-9]{6,}/i.test(texteDe(d.body)),
            fin: lireDateFr(fin)?.getTime() || null,
            mode: mode && { nom: texteDe(mode), classe: mode.className },
            commentaire: normaliser(champ.textContent),
            lu: Date.now(),
        };
    }

    const avecDate = c => c && { ...c, fin: c.fin ? new Date(c.fin) : null };

    const lecturesEnCours = new Map();
    async function lireCommandes(numeros, frais) {
        const cache = GM_getValue('commandes', {}), res = {};
        await enParallele(numeros, async n => {
            const c = cache[n];
            // Une date de fin qui n'est pas un nombre vient d'une version antérieure : on relit la commande
            if (!frais && c && (c.fin === null || typeof c.fin === 'number') && Date.now() - c.lu < CACHE_COMMANDE_MIN * 60000) { res[n] = avecDate(c); return; }
            if (frais || !lecturesEnCours.has(n)) lecturesEnCours.set(n, lirePage(urlCommande(n)).then(extraireCommande));
            const lecture = lecturesEnCours.get(n);
            try { res[n] = avecDate(await lecture); } catch (e) {
                if (/Session/.test(e.message)) throw e;
                console.warn('[CCC scans oubliés]', n, e);
            } finally { if (lecturesEnCours.get(n) === lecture) lecturesEnCours.delete(n); }
        });
        garderCommandes(res);
        return res;
    }

    function garderCommandes(commandes) {
        // Tampermonkey ne sait pas enregistrer une Date : on garde un nombre
        const aGarder = Object.fromEntries(Object.entries(commandes).map(([n, c]) => [n, { ...c, fin: c.fin ? +c.fin : null }]));
        const tout = { ...GM_getValue('commandes', {}), ...aGarder };
        GM_setValue('commandes', Object.fromEntries(Object.entries(tout).filter(([, c]) => Date.now() - c.lu < CACHE_COMMANDE_MIN * 60000)));
    }

    // Le même formulaire que le bouton "Valider", relu juste avant pour ne rien écraser, puis vérifié
    async function ecrireCommentaire(numero, transformer) {
        const d = await lirePage(urlCommande(numero));
        const commande = avecDate(extraireCommande(d)), avant = commande.commentaire;
        const apres = transformer(avant, commande);
        if (apres === null || normaliser(apres) === avant) return { ecrit: false, commentaire: avant };
        const form = d.querySelector('[name="order[commentCCC]"]').form;
        const corps = new URLSearchParams();
        for (const e of form.elements) if (e.name) corps.set(e.name, e.name === 'order[commentCCC]' ? apres : e.value);
        await lirePage(form.getAttribute('action') || urlCommande(numero), { method: 'POST', body: corps });
        const verif = extraireCommande(await lirePage(urlCommande(numero)));
        if (verif.commentaire !== normaliser(apres)) throw new Error('commentaire non enregistré par le CMS');
        return { ecrit: true, commentaire: verif.commentaire };
    }

    // ---- Horaires de soudure (Apps Script) ----
    // ancienne : date de certification la plus ancienne (limite la lecture de la feuille)
    // depuis : renvoie aussi toutes les commandes soudées depuis cet instant, même non demandées
    function lireSoudures(commandes, ancienne, depuis) {
        const { url, cle } = GM_getValue('acces', {});
        if (!url || !cle) return Promise.reject(new Error('Accès à la feuille Soudure non configuré sur ce Mac.'));
        return new Promise((ok, ko) => GM_xmlhttpRequest({
            method: 'POST', url, data: JSON.stringify({ cle, commandes, ancienne: ancienne && heureLocale(ancienne), depuis: depuis && heureLocale(depuis) }),
            headers: { 'Content-Type': 'text/plain;charset=utf-8' }, anonymous: true, timeout: DELAI_MAX_MS,
            onload: r => {
                let j;
                try { j = JSON.parse(r.responseText); } catch { return ko(new Error("La feuille Soudure ne répond pas correctement (vérifier l'adresse et le déploiement).")); }
                if (j.erreur === 'cle') return ko(new Error('Clé de la feuille Soudure refusée : la ressaisir.'));
                if (j.erreur || !j.soudures) return ko(new Error(`Feuille Soudure : ${j.erreur || 'réponse vide'}`));
                ok(j);
            },
            onerror: () => ko(new Error('Feuille Soudure injoignable.')),
            ontimeout: () => ko(new Error('Feuille Soudure : délai dépassé.')),
        }));
    }

    // ---- Pop-up ----
    function ouvrirPop(titre, corps, pied) {
        document.querySelector('.ccc-so-voile')?.remove();
        const voile = creer('div', { className: 'ccc-so-voile' });
        const fermer = () => { voile.remove(); document.removeEventListener('keydown', echap); };
        const echap = e => { if (e.key === 'Escape') fermer(); };
        document.addEventListener('keydown', echap);
        voile.addEventListener('click', e => { if (e.target === voile) fermer(); });
        voile.append(creer('div', { className: 'ccc-so-pop' }, creer('h3', { textContent: titre }),
            creer('div', { className: 'corps' }, ...corps), creer('div', { className: 'pied' }, ...pied(fermer))));
        document.body.append(voile);
    }

    function configurer(apres) {
        const a = GM_getValue('acces', {});
        const url = creer('input', { value: a.url || '', placeholder: 'https://script.google.com/macros/s/.../exec' });
        const cle = creer('input', { value: a.cle || '', type: 'password' });
        const msg = creer('span', { className: 'ccc-so-info erreur' });
        ouvrirPop('Accès à la feuille Soudure', [creer('label', { textContent: "Adresse de l'application Web" }), url, creer('label', { textContent: 'Clé' }), cle],
            fermer => [msg, creer('button', {
                className: 'btn btn-primary', type: 'button', textContent: 'Enregistrer', onclick: () => {
                    // Forme "/a/macros/domaine/" réservée aux comptes du domaine : on la ramène à la forme publique
                    const u = url.value.trim().replace(/\/a\/macros\/[^/]+\/s\//, '/macros/s/');
                    if (!/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(u)) { msg.textContent = "L'adresse doit se terminer par /exec."; return; }
                    if (!cle.value.trim()) { msg.textContent = 'La clé est vide.'; return; }
                    GM_setValue('acces', { url: u, cle: cle.value.trim() });
                    fermer();
                    apres?.();
                },
            })]);
    }

    // ================= PAGE "HISTORIQUE DES IMPORTS" =================
    function pageImports(table) {
        async function annoter() {
            const lignes = extraireLignesImports(document).filter(i => !i.tr.dataset.cccSo);
            if (!lignes.length) return;
            lignes.forEach(i => { i.tr.dataset.cccSo = '1'; });
            try {
                const enErreur = (await lireImports(lignes)).filter(i => i.anomalies.length);
                for (const i of enErreur) i.tr.cells[2].prepend(creer('div', { className: 'ccc-so-anomalies' }, ...i.anomalies.map(a => afficherAnomalie(a, a.corrigee ? 'reglee' : ''))));
                surlignerLogs();
                trouverCommandes(enErreur.filter(i => i.anomalies.some(a => a.certs.length)));
            } catch (e) { console.warn('[CCC scans oubliés]', e); }
        }
        // Un textarea ne peut pas être surligné : il est remplacé par un bloc de même contenu
        function surlignerLogs() {
            for (const zone of document.querySelectorAll('tr.form-row textarea')) {
                const texte = zone.value || zone.textContent, a = analyserLogs(texte);
                const bloc = creer('div', { className: 'ccc-so-logs' });
                for (const l of texte.split('\n')) bloc.append(ligneEnAnomalie(l, a) ? creer('mark', { textContent: l }) : `${l}\n`);
                zone.replaceWith(bloc);
                const premier = bloc.querySelector('mark');
                if (premier) bloc.scrollTop = premier.offsetTop - bloc.offsetTop - 40;
            }
        }
        const corps = table.tBodies[0];
        new MutationObserver(() => { surlignerLogs(); annoter(); }).observe(corps, { childList: true });
        annoter();
    }

    // ================= PAGE "SCANS EN ATTENTE" =================
    async function pageScans() {
        const LEGENDE = {
            // Les lignes sans état alternent blanc et gris clair
            blanc: ['linear-gradient(135deg, #fff 50%, #d9d9d9 50%)', "Soudée aujourd'hui. Import pas encore effectué (ou gradée aujourd'hui)"],
            bleu: ['#cfe6ff', 'Gradée la veille ou +. Pas encore soudée.'],
            rose: ['#ffc9e3', 'Scan oublié'],
            rouge: ['#ff5a5a', 'Oublié, fin de traitement atteinte'],
            noir: ['#1c1c1c', 'Oublié et déjà expédiée'],
        };
        // La liste du CMS reste cachée derrière une vue d'attente de même forme jusqu'à ce que tout soit prêt
        const racine = document.documentElement;
        let squelette, table, enAnalyse = false;
        racine.classList.add('ccc-so-charge');
        const devoiler = () => { racine.classList.remove('ccc-so-charge'); squelette?.remove(); squelette = null; };
        setTimeout(devoiler, ATTENTE_MAX_MS);
        let avance = anticiper();

        const info = creer('span', { className: 'ccc-so-info', textContent: 'Chargement...' });
        const bouton = creer('button', { type: 'button', className: 'btn btn-primary', textContent: 'Analyser les scans oubliés', disabled: true, onclick: analyser });
        const rappel = creer('button', { type: 'button', className: 'btn btn-default', textContent: 'Réafficher le dernier message', hidden: !GM_getValue('dernier', null), onclick: () => afficherResume(GM_getValue('dernier', null)) });
        const reglage = creer('button', { type: 'button', className: 'btn btn-default', textContent: 'Configurer', hidden: true, onclick: () => configurer(actualiser) });
        const zone = await attendreElement('#datatable');
        if (zone) {
            squelette = construireSquelette();
            zone.before(creer('div', { className: 'ccc-so-barre' }, bouton, rappel, reglage,
                ...Object.values(LEGENDE).map(([c, t]) => { const i = creer('i'); i.style.background = c; return creer('span', { className: 'ccc-so-legende' }, i, t); }),
                creer('span', { className: 'ccc-so-legende', textContent: '⚠️ À vérifier (survoler)' }),
                creer('span', { className: 'ccc-so-legende', textContent: "Date en rouge : fin de traitement aujourd'hui ou dépassée" }), info), squelette);
        }
        table = await attendreTableau();
        if (!table || !zone) { devoiler(); return; }
        table.classList.add('ccc-so-table');
        activerBulles();
        // Ligne de filtres vide du CMS : inutile dans un en-tête fixe
        for (const tr of [...table.tHead.rows].slice(1)) if (!tr.querySelector('input, select') && !texteDe(tr)) tr.style.display = 'none';
        // Au défilement, le menu du site se fixe en haut : l'en-tête du tableau se cale dessous
        const menu = document.querySelector('.new-navbar');
        const caler = () => { table.tHead.style.top = `${menu && getComputedStyle(menu).position === 'fixed' ? Math.max(0, Math.round(menu.getBoundingClientRect().bottom)) : 0}px`; };
        addEventListener('scroll', caler, { passive: true });
        // Le menu change de hauteur avec une animation
        if (menu) { new ResizeObserver(caler).observe(menu); menu.addEventListener('transitionend', caler); }
        caler();
        GM_registerMenuCommand('Configurer la feuille Soudure', () => configurer(actualiser));

        // ---- Vue d'attente : mêmes colonnes, largeurs et hauteurs que le dernier affichage sur ce Mac ----
        function construireSquelette() {
            const g = GM_getValue('gabarit', null) || {
                titres: ['Commande n°', 'Fin trait.', 'Traitement', 'Nº certif.', 'Certifié le', 'Certifié par', 'Soudée le', 'Soudée par', 'Jeu', 'Langue', 'Nom', 'Ext.', 'Code', 'Nº ext.', 'S.1', 'S.2', 'Note finale', 'VD', 'Actions'],
                largeurs: [], haut: 110, entete: 60, ligne: 52, nombre: 20,
            };
            const total = g.largeurs.reduce((a, b) => a + b, 0), vide = [14, 15];
            const t = creer('table', { className: 'table table-striped table-bordered data-table no-footer dataTable' },
                creer('colgroup', {}, ...g.titres.map((_, i) => { const c = creer('col'); if (total) c.style.width = `${100 * g.largeurs[i] / total}%`; return c; })),
                creer('thead', {}, creer('tr', {}, ...g.titres.map(x => creer('th', { textContent: x })))),
                creer('tbody', {}, ...Array.from({ length: Math.min(g.nombre, 40) }, (_, k) => {
                    const tr = creer('tr', {}, ...g.titres.map((_, i) => {
                        const barre = creer('i');
                        barre.style.width = vide.includes(i) ? '0' : `${55 + (k * 7 + i * 13) % 35}%`;
                        return creer('td', {}, barre);
                    }));
                    tr.style.height = `${g.ligne}px`;
                    return tr;
                })));
            t.tHead.rows[0].style.height = `${g.entete}px`;
            const d = creer('div', { className: 'ccc-so-squelette' }, t);
            d.style.cssText = `position: relative; padding-top: ${g.haut}px`;
            const attente = (titre, n) => creer('div', {}, creer('h5', { textContent: titre }), ...Array.from({ length: n }, (_, k) => {
                const b = creer('i');
                b.style.cssText = `width: ${n > 1 ? 90 - k % 3 * 6 : 60}%; margin: 9px 0 ${n > 1 ? 18 : 9}px`;
                return b;
            }));
            const p = creer('div', { className: 'ccc-so-panneau' }, attente('Erreurs du dernier import :', 1), attente('Ultra-Express à vérifier avant leur départ :', Math.min((g.ultra || 0) + 1, 7)));
            p.style.cssText = `position: absolute; top: 14px; left: 0; right: 260px; max-height: ${g.haut - 18}px; overflow: hidden`;
            d.prepend(p);
            d.setAttribute('aria-busy', 'true');
            return d;
        }

        function memoriserGabarit(nombre) {
            const e = table.tHead.rows[0], lignes = [...table.tBodies[0].rows].filter(tr => tr.id);
            if (!lignes.length || !e.offsetWidth || !e.querySelector('.ccc-so-col')) return;
            const hauteurs = lignes.map(tr => tr.offsetHeight).sort((a, b) => a - b);
            GM_setValue('gabarit', {
                ultra: +panneau.dataset.ultra || 0,
                titres: [...e.cells].map(texteDe), largeurs: [...e.cells].map(c => c.offsetWidth), nombre,
                haut: Math.round(table.getBoundingClientRect().top - zone.getBoundingClientRect().top), entete: e.offsetHeight, ligne: hauteurs[hauteurs.length >> 1],
            });
        }

        // ---- Lectures lancées dès l'ouverture, sans attendre la liste, d'après les commandes de la dernière visite ----
        function anticiper() {
            const a = GM_getValue('appel', null), le = Date.now();
            const valide = a && le - a.le < APPEL_ANTICIPE_JOURS * 864e5;
            const depuis = valide ? new Date(a.le - 36e5) : null;
            const r = {
                le, depuis, numeros: new Set(valide ? a.numeros : []),
                soudures: valide ? lireSoudures(a.numeros, a.ancienne && new Date(a.ancienne), depuis) : null,
                commandes: valide ? lireCommandes(a.numeros, false) : null,
                imports: listerImports().then(lireImports),
            };
            // Les erreurs sont traitées au moment où le résultat est utilisé
            for (const x of [r.soudures, r.commandes, r.imports]) x?.catch(() => {});
            return r;
        }

        // ---- À gauche de la recherche : dernier import et Ultra-Express sans scan ----
        const TITRES_PANNEAU = ['Erreurs du dernier import :', 'Ultra-Express à vérifier avant leur départ :'];
        const panneau = creer('div', { className: 'ccc-so-panneau' });

        function afficherPanneau(lignes, commandes, imports) {
            const ligne = (texte, classe = '') => creer('p', { className: classe, textContent: texte });
            const i = imports[0], quand = dateCourte(i.cree, new Date(), true);
            const erreurs = i.anomalies.length ? i.anomalies.map(a => afficherAnomalie(a, a.corrigee ? 'reglee' : 'erreur'))
                : [ligne(i.termine ? 'Aucune erreur' : 'Import en cours...', i.termine ? 'ok' : '')];
            const gauche = creer('div', {}, creer('h5', { textContent: TITRES_PANNEAU[0] }), ...erreurs,
                creer('p', {}, creer('a', { href: `${RACINE}/admin/card-scan-imports`, textContent: `Import : ${quand}` })));

            // "Expédiée" dans le CMS ne veut pas dire partie : le colis attend la collecte du jour.
            // En noir (import passé sans le scan), il est trop tard : la carte reste seulement dans la liste.
            const ultra = lignes.filter(l => /_ultra-express/.test(commandes[l.commande]?.mode?.classe || '') && !['noir', 'inconnu'].includes(l.etat));
            const droite = creer('div', {}, creer('h5', { textContent: TITRES_PANNEAU[1] }));
            if (ultra.length) {
                const entetes = [...table.tHead.rows[0].cells];
                // Colonnes secondaires et poubelle laissées de côté pour tenir à côté de la recherche
                const garder = entetes.map((e, k) => /^(jeu|game|langue|language|s\.\d|actions?)$/i.test(texteDe(e)) ? -1 : k).filter(k => k >= 0);
                droite.append(creer('div', { className: 'ccc-so-ultra' }, creer('table', {},
                    creer('thead', {}, creer('tr', {}, ...garder.map(k => creer('th', { textContent: texteDe(entetes[k]) })))),
                    creer('tbody', {}, ...ultra.map(l => creer('tr', { className: l.tr.className.match(/ccc-so-\w+/)?.[0] || '' },
                        ...garder.map(k => l.tr.cells[k].cloneNode(true))))))));
            } else droite.append(ligne('Aucune', 'ok'));
            panneau.replaceChildren(gauche, droite);
            if (i.anomalies.some(a => a.certs.length)) trouverCommandes([i]);
            panneau.dataset.ultra = ultra.length;

            const recherche = table.closest('.dataTables_wrapper').querySelector('.dataTables_filter');
            if (!panneau.isConnected) {
                const haut = creer('div', { className: 'ccc-so-haut' });
                (recherche || table).before(haut);
                haut.append(panneau, ...(recherche ? [recherche] : []));
            }
        }

        function dire(t, erreur) { info.textContent = t; info.classList.toggle('erreur', !!erreur); }
        const tableau = () => unsafeWindow.jQuery(table).DataTable();

        function lireLignes() {
            const titres = [...table.tHead.rows[0].cells].filter(c => !c.classList.contains('ccc-so-col')).map(texteDe);
            const col = r => titres.findIndex(t => r.test(t));
            const c = { commande: col(/^(commande|order)/i), cert: col(/certif\.|^cert/i), le: col(/certifi. le|certified at|certified on/i), nom: col(/^(nom|name)$/i) };
            if (Object.values(c).some(i => i < 0)) throw new Error('Colonnes de la page non reconnues.');
            return [...table.tBodies[0].rows].filter(tr => tr.id).map(tr => {
                const x = [...tr.cells].filter(td => !td.classList.contains('ccc-so-col')).map(td => td.dataset.cccBrut ?? texteDe(td));
                return { tr, commande: x[c.commande].replace(/\D/g, ''), cert: x[c.cert].replace(/\D/g, ''), certifiee: lireDateFr(x[c.le]), nom: x[c.nom] };
            });
        }

        // La page n'affiche que 50 lignes par défaut : on affiche tout, sinon des cartes passent inaperçues
        async function toutAfficher(viderRecherche) {
            const dt = tableau(), debut = Date.now();
            const affichees = () => [...table.tBodies[0].rows].filter(tr => tr.id).length;
            const complet = () => affichees() >= dt.page.info().recordsDisplay;
            const filtre = () => !!dt.search() || dt.columns().search().toArray().some(Boolean);
            while (!table.tBodies[0].rows.length) {
                if (Date.now() - debut > DELAI_MAX_MS) throw new Error("La liste des scans ne s'est pas chargée.");
                await new Promise(r => setTimeout(r, 40));
            }
            lireCommandes([...new Set(lireLignes().map(l => l.commande))], false).catch(() => {});
            const vider = viderRecherche && filtre();
            if (complet() && !vider) return;
            await new Promise((ok, ko) => {
                const limite = setTimeout(() => ko(new Error("La liste complète ne s'est pas chargée.")), DELAI_MAX_MS);
                dt.one('draw', () => { clearTimeout(limite); ok(); });
                if (vider) { dt.search(''); dt.columns().search(''); table.tHead.querySelectorAll('input, select').forEach(e => { e.value = ''; }); }
                // Longueur déjà demandée (adresse en #length=2500) : le CMS recharge de lui-même
                if (vider || dt.page.info().length < 2500) dt.page.len(2500).draw();
            });
        }

        const celluleDate = (d, heure) => creer('td', { className: 'ccc-so-col ccc-so-court' }, d ? spanDate(d, heure) : '');
        const spanDate = (d, heure) => avecBulle(creer('span', { textContent: dateCourte(d, new Date(), heure) }),
            d.toLocaleString('fr-FR', { dateStyle: 'full', ...(heure && { timeStyle: 'medium' }) }));

        // Noms et couleurs viennent de la feuille (rien dans ce fichier public) ; inconnu : on affiche l'identifiant
        function pastille(operateur, operateurs) {
            const o = operateurs?.[operateur.toLowerCase()], e = creer('span', { className: 'ccc-so-op', textContent: o?.nom || operateur });
            if (o?.fond) Object.assign(e.style, { background: o.fond, color: o.texte });
            return avecBulle(e, operateur);
        }

        // Remplace l'affichage d'une cellule du CMS en gardant sa valeur d'origine pour les relectures
        function habiller(td, contenu) {
            td.dataset.cccBrut ??= texteDe(td);
            td.classList.add('ccc-so-court');
            td.replaceChildren(contenu);
        }

        function ajouterColonnes(lignes, commandes, operateurs) {
            const titres = [...table.tHead.rows[0].cells].filter(c => !c.classList.contains('ccc-so-col')).map(texteDe);
            const iLe = titres.findIndex(t => /certifi. le|certified at|certified on/i.test(t));
            const iPar = titres.findIndex(t => /certifi. par|certified by/i.test(t));
            if (iPar < 0) throw new Error('Colonnes de la page non reconnues.');
            for (const [k, tr] of [...table.tHead.rows].entries()) {
                if (tr.querySelector('.ccc-so-col')) continue;
                const titre = t => creer('th', { className: 'ccc-so-col', textContent: k ? '' : t }), x = [...tr.cells];
                x[0].after(titre('Fin trait.'), titre('Traitement'));
                x[iPar].after(titre('Soudée le'), titre('Soudée par'));
            }
            for (const l of lignes) {
                l.tr.querySelectorAll('.ccc-so-col').forEach(e => e.remove());
                const c = commandes[l.commande], x = [...l.tr.cells];
                const mode = creer('td', { className: 'ccc-so-col ccc-so-court' }, c?.mode ? creer('span', { className: c.mode.classe, textContent: c.mode.nom }) : '');
                // Bulle pleine : le commentaire parle d'un scan oublié ; contour vide : autre commentaire
                if (c?.commentaire) mode.append(avecBulle(creer('span', { className: `ccc-so-com glyphicon glyphicon-comment${/scans?\s+oubli/i.test(c.commentaire) ? '' : ' autre'}` }), c.commentaire));
                const fin = celluleDate(c?.fin, false), soudeeLe = celluleDate(l.soudee, true);
                x[0].after(fin, mode);
                // Fin de traitement aujourd'hui ou dépassée : date entourée comme les modes de traitement
                if (c?.fin && jourDe(c.fin) <= jourDe(new Date())) fin.firstChild.classList.add('label-color', 'ccc-so-echue');
                if (l.etat && !l.soudee) soudeeLe.append(creer('span', { className: 'ccc-so-vide', textContent: c?.expediee || c?.terminee ? 'Non enregistrée' : 'Pas encore' }));
                x[iPar].after(soudeeLe, creer('td', { className: 'ccc-so-col ccc-so-court' }, l.soudeePar ? pastille(l.soudeePar, operateurs) : ''));
                if (l.certifiee) habiller(x[iLe], spanDate(l.certifiee, true));
                const compte = (x[iPar].dataset.cccBrut ?? texteDe(x[iPar])).split('@');
                if (compte[0]) {
                    const p = pastille(compte[0], operateurs);
                    habiller(x[iPar], avecBulle(p, compte.join('@')));
                }
            }
        }

        function colorer(lignes) {
            for (const l of lignes) {
                l.tr.classList.remove(...Object.keys(LEGENDE).map(e => `ccc-so-${e}`));
                l.tr.querySelector('.ccc-so-alerte')?.remove();
                if (LEGENDE[l.etat]) l.tr.classList.add(`ccc-so-${l.etat}`);
                if (l.alertes.length) l.tr.cells[0].prepend(avecBulle(creer('span', { className: 'ccc-so-alerte', textContent: '⚠️' }), l.alertes.join('\n')));
            }
        }

        // Dernières données connues : tri et recherche se recolorent aussitôt, sans nouvel appel
        const memoire = { pret: false, commandes: {}, imports: [], verifiees: new Set(), s: { soudures: {}, par: {}, operateurs: {}, derniere: '' } };

        async function chargerSoudures(lignes, numeros, a) {
            const le = a?.le || Date.now(), dates = lignes.map(l => l.certifiee).filter(Boolean);
            const ancienne = dates.length ? new Date(Math.min(...dates)) : null;
            let v;
            if (a?.soudures) {
                v = await a.soudures;
                // Commandes apparues depuis la dernière visite : déjà couvertes par "depuis", sauf si elles ont été gradées avant
                const trous = numeros.filter(n => !a.numeros.has(n) && (!v.depuis || lignes.some(l => l.commande === n && !(l.certifiee >= a.depuis))));
                if (trous.length) {
                    const w = await lireSoudures(trous, ancienne);
                    v = { ...w, soudures: { ...v.soudures, ...w.soudures }, par: { ...v.par, ...w.par } };
                }
            } else v = await lireSoudures(numeros, ancienne);
            GM_setValue('appel', { numeros, le, ancienne: ancienne && +ancienne });
            return v;
        }

        async function charger(frais) {
            const lignes = lireLignes(), numeros = [...new Set(lignes.map(l => l.commande))];
            const a = frais ? null : avance;
            avance = null;
            const lireTout = async () => {
                const deja = (await a?.commandes) || {};
                return { ...deja, ...await lireCommandes(numeros.filter(n => !deja[n]), frais) };
            };
            const [commandes, imports, s] = await Promise.all([
                lireTout(), a ? a.imports : listerImports().then(lireImports),
                chargerSoudures(lignes, numeros, a).then(v => ({ v }), e => ({ e })),
            ]);
            if (!imports.length) throw new Error("Historique des imports vide ou illisible.");
            Object.assign(memoire, { commandes: { ...memoire.commandes, ...commandes }, imports });
            if (s.e) { ajouterColonnes(lignes, commandes); throw s.e; }
            Object.assign(memoire, { s: s.v, verifiees: new Set(numeros), pret: true });
            appliquer(lignes);
            afficherPanneau(lignes, memoire.commandes, imports);
            return { lignes, commandes: memoire.commandes, imports, operateurs: s.v.operateurs, derniere: s.v.derniere ? new Date(s.v.derniere) : null };
        }

        // Classe, colore et complète les lignes avec les données en mémoire, d'un seul coup
        function appliquer(lignes) {
            const { commandes, imports, s } = memoire, maintenant = new Date();
            for (const l of lignes) {
                const passages = s.soudures[l.commande] || [];
                Object.assign(l, classer(l, commandes[l.commande], passages, imports, maintenant));
                if (l.soudee) l.soudeePar = s.par?.[l.commande]?.[passages.findIndex(x => +new Date(x) === +l.soudee)];
            }
            ajouterColonnes(lignes, commandes, s.operateurs);
            colorer(lignes);
            suivre(lignes, commandes);
            const n = e => lignes.filter(l => e.includes(l.etat)).length;
            dire(`${lignes.length} cartes : ${n(['rose', 'rouge', 'noir'])} oubliées, ${n(['bleu', 'jour'])} pas soudées, ${n(['attente'])} en attente d'import`);
        }

        async function listerImports() {
            return extraireLignesImports(await lirePage(`${RACINE}/admin/card-scan-imports`)).sort((x, y) => y.id - x.id).slice(0, NB_IMPORTS_LUS);
        }

        const estOubli = l => ['rose', 'rouge', 'noir'].includes(l.etat);

        // Mémorise les cartes signalées, pour passer leur commentaire en OK une fois le scan importé
        function suivre(lignes, commandes) {
            const suivi = GM_getValue('suivi', {});
            for (const l of lignes) {
                if (!estOubli(l) || !/\|\s*Scans? oubliés? [^|]*(?:!!!|\?\?\? Vérifier)\s*\|/i.test(commandes[l.commande]?.commentaire || '')) continue;
                const s = suivi[l.commande] ||= { certs: [], le: Date.now() };
                if (!s.certs.includes(l.cert)) s.certs.push(l.cert);
            }
            for (const [n, s] of Object.entries(suivi)) if (Date.now() - s.le > JOURS_SUIVI * 864e5) delete suivi[n];
            GM_setValue('suivi', suivi);
        }

        async function cloturer(lignes, imports, echecs) {
            const suivi = GM_getValue('suivi', {}), presentes = new Set(lignes.map(l => l.cert)), faits = [];
            const scannees = new Set(imports.flatMap(i => i.analyse.ajoutees));
            for (const [n, s] of Object.entries(suivi)) {
                if (s.certs.some(c => presentes.has(c))) continue;
                try {
                    // Retirée à la poubelle sans scan importé : le commentaire reste tel quel
                    if (s.certs.every(c => scannees.has(c)) && (await ecrireCommentaire(n, passerEnOk)).ecrit) faits.push(n);
                    delete suivi[n];
                } catch (e) { echecs.push(`${n} : ${e.message}`); }
            }
            GM_setValue('suivi', suivi);
            return faits;
        }

        const aColorer = () => [...table.tBodies[0].rows].some(tr => tr.id && !tr.querySelector('.ccc-so-col'));
        let enCours = false, encore = false;
        async function actualiser() {
            if (enCours) { encore = true; return; }
            enCours = true;
            try {
                if (!memoire.pret) dire('Chargement...');
                await toutAfficher(false);
                const { lignes } = await charger(false);
                reglage.hidden = true;
                devoiler();
                memoriserGabarit(lignes.length);
            } catch (e) {
                dire(e.message, true);
                reglage.hidden = !/Soudure/.test(e.message);
            } finally {
                devoiler();
                enCours = false;
                bouton.disabled = false;
                if (encore) { encore = false; if (aColorer()) actualiser(); }
            }
        }

        async function analyser() {
            if (enCours) { dire('Chargement en cours, réessayer dans quelques secondes.'); return; }
            enCours = true;
            enAnalyse = bouton.disabled = true;
            try {
                dire('Analyse en cours...');
                await toutAfficher(true);
                const r = await charger(true), echecs = [], nouveaux = new Set(), remplaces = [];
                const parCommande = new Map();
                for (const l of r.lignes.filter(estOubli)) parCommande.set(l.commande, [...(parCommande.get(l.commande) || []), l]);
                let k = 0;
                for (const [n, cartes] of parCommande) {
                    dire(`Commentaires : ${++k} / ${parCommande.size}`);
                    let ancien = [];
                    try {
                        const { ecrit, commentaire } = await ecrireCommentaire(n, (avant, commande) => {
                            const c = cartes.map(l => ({ nom: l.nom, position: commande.positions[l.cert], doute: !!l.doute }));
                            if (c.some(x => !x.position)) throw new Error('carte introuvable dans la commande');
                            // Oublis certains et oublis à vérifier sur deux blocs séparés
                            const blocs = [false, true].map(d => c.filter(x => x.doute === d)).filter(g => g.length)
                                .map(g => construireBloc(g, mentionCommande(commande), g[0].doute));
                            const f = fusionnerCommentaire(avant, blocs.join('\n'));
                            if (memeCommentaire(avant, f.texte)) return null;
                            ancien = f.remplace;
                            return f.texte;
                        });
                        r.commandes[n].commentaire = commentaire;
                        if (ecrit) nouveaux.add(n);
                        if (ecrit && ancien.length) remplaces.push(`${n} : ${ancien.join(' / ')}`);
                    } catch (e) { echecs.push(`${n} : ${e.message}`); }
                }
                suivre(r.lignes, r.commandes);
                const clos = await cloturer(r.lignes, r.imports, echecs);
                garderCommandes(r.commandes);
                ajouterColonnes(r.lignes, r.commandes, r.operateurs);
                colorer(r.lignes);
                afficherPanneau(r.lignes, r.commandes, r.imports);
                resumer(r, parCommande, { nouveaux, remplaces, echecs, clos });
                dire(`Analyse terminée à ${new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`);
            } catch (e) {
                dire(e.message, true);
                reglage.hidden = !/Soudure/.test(e.message);
                ouvrirPop("L'analyse s'est arrêtée", [e.message], fermer => [creer('span'), creer('button', { type: 'button', className: 'btn btn-primary', textContent: 'Fermer', onclick: fermer })]);
            } finally {
                enCours = false;
                encore = false;
                enAnalyse = bouton.disabled = false;
            }
        }

        function resumer(r, parCommande, { nouveaux, remplaces, echecs, clos }) {
            const sections = [], ajouter = (titre, l) => { if (l.length) sections.push(`${titre}\n${l.map(x => `  • ${x}`).join('\n')}`); };
            const decrire = filtre => [...parCommande].map(([n, c]) => [n, c.filter(l => filtre(l, r.commandes[n]))]).filter(([, c]) => c.length).map(([n, c]) => {
                const rang = l => r.commandes[n].positions[l.cert];
                c.sort((x, y) => rang(x) - rang(y));
                const pos = c.map(rang).filter(Boolean);
                return `${n} : ${pos.length ? `n°${formaterPositions(pos)} - ` : ''}${formaterNoms(c.map(l => l.nom))}${nouveaux.has(n) ? ' (commentaire ajouté)' : ''}`;
            });
            const avancee = c => c.suivi || c.contacte;
            ajouter('⚫ DÉJÀ EXPÉDIÉES OU TERMINÉES', decrire(l => l.etat === 'noir'));
            ajouter('⚠️ À RÉCUPÉRER VITE (étiquette faite ou client contacté)', decrire((l, c) => l.etat !== 'noir' && avancee(c)));
            ajouter("🔴 À FAIRE AUJOURD'HUI (fin de traitement atteinte)", decrire((l, c) => l.etat === 'rouge' && !avancee(c) && !l.doute));
            ajouter('📝 SCANS OUBLIÉS', decrire((l, c) => l.etat === 'rose' && !avancee(c) && !l.doute));
            ajouter('⚠️ À VÉRIFIER (gradées depuis plus d\'un jour ouvré, jamais vues à la soudure)', decrire((l, c) => l.doute && !avancee(c)));
            const verif = new Map();
            for (const l of r.lignes) if (!estOubli(l) && l.alertes.length) verif.set(l.commande, `${l.commande} : ${l.alertes.join(' / ')}`);
            ajouter('⚠️ AUTRES POINTS À VÉRIFIER', [...verif.values()]);
            ajouter('📥 ANOMALIES DES DERNIERS IMPORTS', r.imports.slice(0, NB_IMPORTS_RESUME).filter(i => i.ouvert)
                .map(i => `${i.cree.toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })} : ${i.anomalies.map(anomalieEnTexte).join(' / ')}`));
            const dernierImport = r.imports.find(i => i.termine);
            if (dernierImport && (!r.derniere || jourDe(r.derniere) < jourDe(dernierImport.cree))) ajouter('⚠️ FEUILLE SOUDURE', ["Pas de soudure enregistrée le jour du dernier import : la feuille n'est peut-être pas à jour"]);
            ajouter('✅ SCANS RETROUVÉS (commentaire passé en OK)', clos);
            ajouter('✏️ ANCIENS COMMENTAIRES REMPLACÉS', remplaces);
            ajouter('❌ COMMENTAIRES NON ÉCRITS (à faire à la main)', echecs);
            const dernier = { texte: sections.join('\n\n') || 'Aucun scan oublié, aucune anomalie.', le: Date.now() };
            GM_setValue('dernier', dernier);
            rappel.hidden = false;
            afficherResume(dernier);
        }

        function afficherResume(message) {
            if (!message) return;
            GM_setClipboard(message.texte, 'text');
            // Numéros de commande et de certification cliquables
            const corps = message.texte.split(/(\b\d{6}\b(?= :)|\b\d{9}\b)/).map(m => /^\d{6}$/.test(m) ? lienExterne(urlCommande(m), m) : /^\d{9}$/.test(m) ? lienExterne(`https://cccgrading.com/c/${m}`, m) : m);
            ouvrirPop(`Scans oubliés - analyse : ${dateCourte(new Date(message.le), new Date(), true)}`, corps, fermer => [creer('span', { className: 'ccc-so-info', textContent: 'Copié dans le presse-papiers.' }),
                creer('button', { type: 'button', className: 'btn btn-primary', textContent: 'Fermer', onclick: fermer })]);
        }

        // Recherche, tri ou changement de page : la liste est redessinée, on recolore avant même l'affichage
        new MutationObserver(() => {
            if (!aColorer()) return;
            if (memoire.pret) {
                const lignes = lireLignes();
                if (lignes.every(l => memoire.verifiees.has(l.commande) && memoire.commandes[l.commande])) { appliquer(lignes); return; }
            }
            if (!enAnalyse) actualiser();
        }).observe(table.tBodies[0], { childList: true });
        actualiser();
    }

    if (/card-scan-imports/.test(location.pathname)) attendreTableau().then(t => t && pageImports(t));
    else pageScans().catch(e => {
        // Quoi qu'il arrive, la liste du CMS reste utilisable
        document.documentElement.classList.remove('ccc-so-charge');
        document.querySelector('.ccc-so-squelette')?.remove();
        console.error('[CCC scans oubliés]', e);
    });
})();
