(function () {
  "use strict";
  var CONFIG = window.CONFIG || {};
  var PROD = location.origin === CONFIG.ORIGINE_PROD;
  var MODE_TEST = CONFIG.MODE_TEST === true || (!PROD && /[?&]test=1(&|$)/.test(location.search));
  var LS_CLE = "onh-cle", LS_CACHE = MODE_TEST ? "onh-cache-test" : "onh-cache-v3", LS_UI = "onh-ui", LS_API = "onh-api-test", LS_PRENOM = "onh-prenom";
  var LS_VUES = MODE_TEST ? "onh-vues-test" : "onh-vues";
  var DELAI_MAX = 25000, DELAI_RELECTURE = 30000, JOUR = 864e5;
  var NOTAIRE = 0.075, MAX_COMPARER = 3;
  /* Budget, tolérance, plafonds indicatifs par Prio, noms des Prio et critères : servis par l'API avec la clé
     (onglet Réglages), jamais dans le dépôt. Les prénoms viennent des en-têtes « Favori <Prénom> » du tableau. */
  var PRIOS = {}, BUDGET = null, TOLERANCE = null, CRITERES = [], PERSONNES = [];
  /* Prio 5 = « Autres » : vos ajouts hors de nos secteurs, sans plafond propre. */
  var AUTRES = 5, NUMS_PRIO = [1, 2, 3, 4, 5];
  var MAX_NOTE = 2000, MAX_RAISON = 500, JOURNAL_VISIBLE = 5;
  var RAISONS_RAPIDES = ["Trop cher", "Trop de travaux", "Pas de jardin", "Mauvais quartier", "Déjà vendue", "Lien mort"];
  /* Retrait automatique : Corbeille à Oui et « Raison corbeille » qui commence par « Veille : » (posé par la veille seule). */
  var PREFIXE_VEILLE = /^Veille[ \u00a0]:[ \u00a0]/;
  var MOTIFS_VEILLE = {"annonce plus en ligne":"Plus en ligne", "vendue":"Vendue", "sous compromis":"Sous compromis", "sous offre":"Sous offre"};
  /* Lien mort signalé par nous (bouton des cartes ou raison de la corbeille) : raison « Lien mort », suivie de ce que l'annonce a perdu, comme un retrait de la veille. */
  var LIEN_MORT = "Lien mort", RE_LIEN_MORT = /^lien mort(?=\s*(\(|$))/i;
  var LIEN_A_REVERIFIER = 21, DELAI_ANNULER = 8000;
  var TRIS = [
    {id:"pertinence", nom:"Pertinence", court:"Pertinence", sous:"Adéquation IA"},
    {id:"prixAsc", nom:"Prix croissant", court:"Prix ↑"},
    {id:"prixDesc", nom:"Prix décroissant", court:"Prix ↓"},
    {id:"recent", nom:"Plus récentes", court:"Récentes"}
  ];
  var CHAMPS_STATUT = ["aimeePar", "enContact", "enContactDepuis", "corbeille", "corbeilleLe", "statutLe", "raisonCorbeille"];
  /* Champs gardés en local pendant une écriture en cours (mise à jour optimiste). */
  /* Infos corrigeables à la main depuis la fiche (action « corriger », mêmes bornes que CORRIGEABLES dans Code.gs). */
  var ETATS_BIEN = ["Habitable en l'état", "À rafraîchir", "À rénover"];
  var CORRIGEABLES = [
    {k:"prix", lib:"Prix", unite:"€", min:1000, max:20000000},
    {k:"surface", lib:"Surface", unite:"m²", min:1, max:5000},
    {k:"terrain", lib:"Terrain", unite:"m²", min:0, max:1000000},
    {k:"pieces", lib:"Pièces", unite:"", min:1, max:50},
    {k:"chambres", lib:"Chambres", unite:"", min:0, max:30},
    {k:"commune", lib:"Commune", texte:true},
    {k:"quartier", lib:"Quartier", texte:true},
    {k:"dpe", lib:"DPE"},
    {k:"garage", lib:"Garage"},
    {k:"etat", lib:"État général"},
    {k:"energieMin", lib:"Énergie, au moins", unite:"€/an", min:1, max:99999, charge:true},
    {k:"energieMax", lib:"Énergie, au plus", unite:"€/an", min:1, max:99999, charge:true},
    {k:"taxeFonciere", lib:"Taxe foncière", unite:"€/an", min:1, max:99999, charge:true}
  ];
  /* Colonnes recalculées par l'API après une correction : relues dans sa réponse, jamais calculées ici. */
  var CHAMPS_RECALCULES = ["score", "atouts", "vigilance", "vigilanceCriteres", "resume", "titre", "pepite"];
  var CHAMPS_CORRIGES = CORRIGEABLES.map(function(c){ return c.k; });
  var CHAMPS_LOCAUX = CHAMPS_STATUT.concat(["notes"], CHAMPS_CORRIGES);
  var API_TEST = /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/;

  /* ---------- Outils ---------- */
  function el(tag, attrs, enfants){
    var n = document.createElement(tag);
    if (attrs) for (var k in attrs){
      var v = attrs[k];
      if (v === null || v === undefined || v === false) continue;
      if (k === "texte") n.textContent = v;
      else if (k === "classe") n.className = v;
      else if (k.slice(0,2) === "on") n.addEventListener(k.slice(2), v);
      else n.setAttribute(k, v === true ? "" : v);
    }
    (enfants || []).forEach(function(c){ if (c !== null && c !== undefined && c !== false) n.appendChild(typeof c === "string" ? document.createTextNode(c) : c); });
    return n;
  }
  /* Icônes Lucide (trait de 2 px), en SVG inline. Chaînes constantes : aucune donnée du tableau. */
  var ICONES = {
    heart:'<path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/>',
    trash:'<path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/><line x1="10" x2="10" y1="11" y2="17"/><line x1="14" x2="14" y1="11" y2="17"/>',
    externe:'<path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>',
    colonnes:'<rect width="18" height="18" x="3" y="3"/><path d="M12 3v18"/>',
    lignes:'<rect width="18" height="18" x="3" y="3"/><path d="M3 12h18"/>',
    menu:'<line x1="4" x2="20" y1="12" y2="12"/><line x1="4" x2="20" y1="6" y2="6"/><line x1="4" x2="20" y1="18" y2="18"/>',
    x:'<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
    maison:'<path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"/><path d="M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
    check:'<path d="M20 6 9 17l-5-5"/>',
    /* Nouveautés : étincelles (Lucide sparkles). */
    nouveau:'<path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z"/><path d="M20 3v4"/><path d="M22 5h-4"/><path d="M4 17v2"/><path d="M5 18H3"/>',
    /* Suivre : œil fermé ; suivi : œil ouvert (le filtre « masquer les suivis » est l'œil barré). */
    masquer:'<path d="M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.747 10.747 0 0 1-1.444 2.49"/><path d="M14.084 14.158a3 3 0 0 1-4.242-4.242"/><path d="M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143"/><path d="m2 2 20 20"/>',
    suivre:'<path d="m15 18-.722-3.25"/><path d="M2 8a10.645 10.645 0 0 0 20 0"/><path d="m20 15-1.726-2.05"/><path d="m4 15 1.726-2.05"/><path d="m9 18 .722-3.25"/>',
    suivie:'<path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0"/><circle cx="12" cy="12" r="3"/>',
    lienMort:'<path d="m18.84 12.25 1.72-1.71a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="m5.17 11.75-1.71 1.71a5 5 0 0 0 7.07 7.07l1.71-1.71"/><path d="M8 2v3"/><path d="M2 8h3"/><path d="M16 19v3"/><path d="M19 16h3"/>',
    alerte:'<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
    cible:'<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/>',
    tri:'<path d="m21 16-4 4-4-4"/><path d="M17 20V4"/><path d="m3 8 4-4 4 4"/><path d="M7 4v16"/>',
    plus:'<path d="M5 12h14"/><path d="M12 5v14"/>',
    retour:'<path d="m15 18-6-6 6-6"/>',
    fleche:'<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>',
    gauche:'<path d="M19 12H5"/><path d="m12 19-7-7 7-7"/>',
    chevron:'<path d="m6 9 6 6 6-6"/>',
    message:'<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
    historique:'<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l4 2"/>',
    crayon:'<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
    envoyer:'<path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/>',
    partager:'<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" x2="15.42" y1="13.51" y2="17.49"/><line x1="15.41" x2="8.59" y1="6.51" y2="10.49"/>'
  };
  function ico(nom, plein){
    var s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    s.setAttribute("viewBox", "0 0 24 24");
    s.setAttribute("fill", plein ? "currentColor" : "none");
    s.setAttribute("stroke", "currentColor");
    s.setAttribute("stroke-width", "2");
    s.setAttribute("stroke-linecap", "round");
    s.setAttribute("stroke-linejoin", "round");
    s.setAttribute("aria-hidden", "true");
    s.setAttribute("class", "ico ico-" + nom);
    s.innerHTML = ICONES[nom];
    return s;
  }
  var $ = function(id){ return document.getElementById(id); };
  function txt(v){ return typeof v === "string" ? v.trim() : (v == null ? "" : String(v)); }
  function estNb(n){ return typeof n === "number" && isFinite(n); }
  var NF = new Intl.NumberFormat("fr-FR");
  function nb(n){ return NF.format(n); }
  function euros(n){ return NF.format(Math.round(n)) + " €"; }
  function kEuros(n){ return NF.format(Math.round(n / 1000)) + " k€"; }
  function lienSur(u){ return (typeof u === "string" && /^https?:\/\/[^\s"<>]+$/i.test(u.trim())) ? u.trim() : null; }
  function tronquer(s, n){ return s.length > n ? s.slice(0, n) + "…" : s; }
  function pluriel(n, mot, motPluriel){ return n + " " + (n > 1 ? (motPluriel || mot + "s") : mot); }
  function date(iso){ var d = iso ? new Date(iso) : null; return d && !isNaN(d) ? d : null; }
  function fmtDate(iso, o){ var d = date(iso); if (!d) return ""; o.timeZone = "Europe/Paris"; return d.toLocaleDateString("fr-FR", o); }
  function dateCourte(iso){ return fmtDate(iso, {day:"numeric", month:"short"}); }
  function jourCourt(iso){ return fmtDate(iso, {weekday:"short", day:"numeric", month:"short"}); }
  function heure(iso){ var d = date(iso); return d ? d.toLocaleTimeString("fr-FR", {timeZone:"Europe/Paris", hour:"2-digit", minute:"2-digit"}) : ""; }
  function jjmm(iso){ return fmtDate(iso, {day:"2-digit", month:"2-digit"}); }
  function majuscule(s){ return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }
  function lsGet(k){ try { return localStorage.getItem(k); } catch(e){ return null; } }
  function lsSet(k, v){ try { localStorage.setItem(k, v); } catch(e){} }
  function lsDel(k){ try { localStorage.removeItem(k); } catch(e){} }
  function arrondi5(x){ return Math.round(x / 5) * 5; }

  /* ---------- Calculs (rien d'autre n'est estimé) ---------- */
  function lieu(a){ return txt(a.quartier) || txt(a.commune) || "Quartier inconnu"; }
  function lieuComplet(a){
    var q = txt(a.quartier), c = txt(a.commune);
    if (q && c && q.toLowerCase() !== c.toLowerCase()) return q + " · " + c;
    return lieu(a);
  }
  function prixM2(a){ return estNb(a.prix) && estNb(a.surface) && a.surface > 0 ? Math.round(a.prix / a.surface / 10) * 10 : null; }
  function fraisCompris(a){ return estNb(a.prix) ? a.prix * (1 + NOTAIRE) : null; }
  function dpe(a){ var d = txt(a.dpe).toUpperCase(); return /^[A-G]$/.test(d) ? d : null; }
  function estNew(a){ var d = date(a.repereeLe); return !!d && Date.now() - d.getTime() < 7 * JOUR; }
  function plafondPrio(a){ var P = a.prio !== AUTRES ? PRIOS[a.prio] : null; return P && estNb(P.plafond) ? P.plafond : null; }
  /* Drapeau de prix : {niveau, texte, court} ou null. Le frais compris EXACT est comparé aux seuils.
     ok ≤ plafond de la Prio < cible ≤ budget < plafond ≤ tolérance < max (ajouts manuels seulement).
     Autres (Prio 5) : pas de plafond propre, aucun drapeau jusqu'au budget. */
  function drapeauPrix(a){
    if (!estNb(a.prix) || !estNb(BUDGET)) return null;
    var tc = a.prix * (1 + NOTAIRE), pl = plafondPrio(a), tol = estNb(TOLERANCE) ? TOLERANCE : BUDGET, n = "P" + a.prio;
    if (tc <= BUDGET){
      if (pl === null) return null;
      return tc <= pl ? {niveau:"ok", texte:"Sous le plafond " + n, court:"Sous " + n}
                      : {niveau:"cible", texte:"Au-dessus du plafond " + n, court:"Au-dessus " + n};
    }
    if (tc > tol && a.ajoutManuel === true) return {niveau:"max", texte:"Hors budget · gardée, ajoutée par vous", court:"Hors budget"};
    return {niveau:"plafond", texte:"Au-delà du budget", court:"Au-delà budget"};
  }
  function drapeau(a){ var d = drapeauPrix(a); return d ? d.texte : null; }
  /* Ligne d'aide de la fiche, sous le drapeau. */
  function aidePrix(a){
    var d = drapeauPrix(a), pl = plafondPrio(a);
    if (pl !== null && d && (d.niveau === "ok" || d.niveau === "cible")) return "Plafond indicatif P" + a.prio + " : " + kEuros(pl) + " frais compris";
    if (!estNb(BUDGET)) return null;
    return "Budget " + kEuros(BUDGET) + " frais compris" + (estNb(TOLERANCE) && TOLERANCE > BUDGET ? ", toléré jusqu'à " + kEuros(TOLERANCE) : "");
  }
  /* Pastille DPE aux couleurs officielles (taille : carte, fiche, comp). */
  function pastilleDpe(a, taille){
    var d = dpe(a);
    return d ? el("span", {classe:"dpe dpe-" + d.toLowerCase() + " dpe-" + (taille || "carte"), role:"img", "aria-label":"DPE " + d, texte:d}) : null;
  }
  function nomPrio(n){ return n === AUTRES ? (txt(PRIOS[AUTRES] && PRIOS[AUTRES].zone) || "Autres") : "Prio " + n; }
  function courtPrio(n){ return n === AUTRES ? nomPrio(n) : n ? "P" + n : "P?"; }
  /* Ajout manuel : la source affichée est le domaine du lien, pas « Ajout de … ». */
  function domaine(u){ var m = (lienSur(u) || "").match(/^https?:\/\/(?:www\.)?([^\/?#:]+)/i); return m ? m[1].toLowerCase() : ""; }
  function sourceAffichee(a){ return a.ajoutManuel ? (domaine(a.lien) || "Ajout manuel") : txt(a.source); }
  function etatNorm(a){
    var e = txt(a.etat).toLowerCase();
    if (/rafra/.test(e)) return "À rafraîchir";
    if (/r[ée]nov/.test(e)) return "À rénover";
    if (/habitable/.test(e)) return "Habitable en l'état";
    return null;
  }
  /* Montant annuel plausible : écarte une cellule mal formatée dans le tableau plutôt que d'afficher un nombre absurde. */
  function annuel(v){ return estNb(v) && v > 0 && v < 1e5 ? v : null; }
  function energieMois(a){
    var mi = annuel(a.energieMin), ma = annuel(a.energieMax);
    if (mi === null && ma === null) return null;
    var lo = arrondi5((mi !== null ? mi : ma) / 12), hi = arrondi5((ma !== null ? ma : mi) / 12);
    return {lo:Math.min(lo, hi), hi:Math.max(lo, hi)};
  }
  function taxeMois(a){ var t = annuel(a.taxeFonciere); return t !== null ? arrondi5(t / 12) : null; }
  function plage(f){ return f.lo === f.hi ? nb(f.lo) + " €" : nb(f.lo) + " à " + nb(f.hi) + " €"; }
  function adequation(a){ return estNb(a.score) ? Math.round(a.score) : null; }

  /* Ligne de critères des cartes. L'état n'y figure que s'il appelle une vigilance. */
  function criteres(a, court){
    var p = [];
    p.push(estNb(a.surface) ? nb(a.surface) + " m²" : "surface ?");
    if (estNb(a.pieces)) p.push(a.pieces + " p.");
    p.push(estNb(a.chambres) ? a.chambres + " ch." : "ch. non précisé");
    p.push(estNb(a.terrain) ? "Jardin " + nb(a.terrain) + " m²" : "jardin ?");
    if (court) return p.join(" · ");
    /* Le DPE n'est plus dans le texte : la pastille colorée le remplace. */
    if (a.garage === true) p.push("Garage"); else if (a.garage === false) p.push("Sans garage");
    var e = etatNorm(a);
    if (e === "À rafraîchir" || e === "À rénover") p.push(e.toLowerCase());
    return p.join(" · ");
  }

  /* ---------- État ---------- */
  var S = {
    cle:null, api:CONFIG.API_URL, route:{nom:"accueil"}, fond:{nom:"accueil"}, fichePush:false,
    bureau:false, menu:false, tri:null, triBrouillon:null, choix:false,
    chargement:false, echec:false, dernierEssai:0, erreurTexte:"",
    ops:{}, opsAction:{}, files:{}, dialogue:null, brouillons:{}, journalTout:{}, rendreEnAttente:false, appui:false,
    ajout:{texte:"", resultats:null, coches:{}, infos:{}, verif:false, envoi:false, fait:null}
  };
  var D = null;
  var UI = {viewMode:"cards", sort:"pertinence", favoris:false, nouveau:false, sansSuivis:false, compareIds:[], prio:1, favFiltre:"tous", resumeOuvert:false, nvFiltre:"toutes"};
  var FILTRES_FAV = ["tous", "cdc", "p1", "p2"], FILTRES_NV = ["toutes", "ajouts", "pepites"];
  (function(){
    try {
      var u = JSON.parse(lsGet(LS_UI) || "{}");
      if (u.viewMode === "list" || u.viewMode === "cards") UI.viewMode = u.viewMode;
      if (TRIS.some(function(t){ return t.id === u.sort; })) UI.sort = u.sort;
      UI.favoris = u.favoris === true; UI.nouveau = u["new"] === true; UI.sansSuivis = u.sansSuivis === true;
      if (Array.isArray(u.compareIds)) UI.compareIds = u.compareIds.filter(estNb).slice(0, MAX_COMPARER);
      if (NUMS_PRIO.indexOf(u.prio) >= 0) UI.prio = u.prio;
      if (FILTRES_FAV.indexOf(u.favFiltre) >= 0) UI.favFiltre = u.favFiltre;
      UI.resumeOuvert = u.resumeOuvert === true;
      if (FILTRES_NV.indexOf(u.nvFiltre) >= 0) UI.nvFiltre = u.nvFiltre;
    } catch(e){}
  })();
  function sauverUI(){
    lsSet(LS_UI, JSON.stringify({viewMode:UI.viewMode, sort:UI.sort, favoris:UI.favoris, "new":UI.nouveau, sansSuivis:UI.sansSuivis, compareIds:UI.compareIds, prio:UI.prio,
      favFiltre:UI.favFiltre, resumeOuvert:UI.resumeOuvert, nvFiltre:UI.nvFiltre}));
  }

  /* Favori à deux : une colonne « Favori <Prénom> » par personne dans le tableau ; tous = coup de cœur.
     PERSONNES = [{id:"p1", nom, init}, …] arrive de l'API ; une annonce porte aimeePar = ["p1", …]. */
  function aime(a, p){ return !!p && Array.isArray(a.aimeePar) && a.aimeePar.indexOf(p.id) >= 0; }
  function qui(a){ return PERSONNES.filter(function(p){ return aime(a, p); }); }
  function estFavori(a){ return qui(a).length > 0; }
  function estCoupDeCoeur(a){ return PERSONNES.length > 1 && qui(a).length === PERSONNES.length; }
  function seul(a, p){ return aime(a, p) && qui(a).length === 1; }
  function aimeePar(a){
    var n = qui(a).map(function(p){ return p.nom; });
    return n.length ? "Aimée par " + n.join(" et ") : "";
  }
  function appliquerPersonnes(l){
    PERSONNES = (Array.isArray(l) ? l : []).filter(function(p){ return p && txt(p.id) && txt(p.nom); }).slice(0, 2).map(function(p, i){
      return {id:txt(p.id), nom:txt(p.nom), init:txt(p.nom).charAt(0).toUpperCase(), rang:i + 1};
    });
  }
  function annonces(){ return D ? D.annonces.filter(function(a){ return !a.masquee; }) : []; }
  /* {motif, perdu, signale} si l'annonce n'est plus disponible : retirée par la veille (« Veille : sous compromis (était coup de cœur) »)
     ou lien mort signalé par nous (signale : true). Sinon null. */
  function retraitVeille(a){
    var rc = txt(a && a.corbeille ? a.raisonCorbeille : "");
    var signale = RE_LIEN_MORT.test(rc);
    if (!signale && !PREFIXE_VEILLE.test(rc)) return null;
    var reste = rc.replace(PREFIXE_VEILLE, "").trim(), perdu = null;
    var m = /^(.*?)\s*\(([^()]*)\)$/.exec(reste);
    if (m){ reste = m[1]; perdu = txt(m[2]) || null; }
    return {motif:MOTIFS_VEILLE[reste.toLowerCase()] || majuscule(reste) || "Plus en ligne", perdu:perdu, signale:signale};
  }
  /* Le préfixe « Veille : » est réservé à la veille : retiré d'une raison saisie sur le site. */
  function sansPrefixeVeille(t){ return txt(t).replace(/^(\s*veille\s*:\s*)+/i, "").trim(); }
  function enLice(){ return annonces().filter(function(a){ return !a.corbeille; }); }
  function parPrio(n){ return enLice().filter(function(a){ return a.prio === n; }); }
  function suivis(){ return enLice().filter(function(a){ return a.enContact; }); }
  /* Favoris : rangés par adéquation, puis par n°. */
  function parAdequation(x, y){ return comparerNb(x.score, y.score, true) || x.num - y.num; }
  function favoris(){ return enLice().filter(estFavori).sort(parAdequation); }
  function ecarteesParNous(){ return dansCorbeille().filter(function(a){ return !retraitVeille(a); }); }
  /* Nouveautés : toutes les annonces New (moins de 7 jours), quelle que soit leur Prio, Autres comprises ; les plus récentes d'abord. */
  function parRecence(x, y){
    var dx = date(x.repereeLe), dy = date(y.repereeLe);
    return comparerNb(dx && dx.getTime(), dy && dy.getTime(), true) || y.num - x.num;
  }
  function nouveautes(){ return enLice().filter(estNew).sort(parRecence); }
  /* « Pas encore vue » : n° des nouveautés déjà vues sur cet appareil (page Nouveautés ouverte, ou fiche ouverte).
     Par n° et non par date : un ajout porte la date de son envoi, souvent antérieure à son arrivée dans le tableau.
     Premier passage sur l'appareil : tout ce qui est New compte comme vu (pas de compteur gonflé). */
  var VUES = null;
  function vues(){
    if (VUES) return VUES;
    var l = null;
    try { l = JSON.parse(lsGet(LS_VUES) || "null"); } catch(e){}
    if (!Array.isArray(l)){
      if (!D) return {};
      l = nouveautes().map(function(a){ return a.num; });
      lsSet(LS_VUES, JSON.stringify(l));
    }
    VUES = {};
    l.forEach(function(n){ if (estNb(n)) VUES[n] = true; });
    return VUES;
  }
  function marquerVues(nums){
    if (!D || !nums.length) return;
    var v = vues(), change = false;
    nums.forEach(function(n){ if (!v[n]){ v[n] = true; change = true; } });
    /* Seuls les n° encore New sont gardés : la liste reste courte. */
    if (change) lsSet(LS_VUES, JSON.stringify(nouveautes().map(function(a){ return a.num; }).filter(function(n){ return v[n]; })));
  }
  function nonVues(){ var v = vues(); return nouveautes().filter(function(a){ return !v[a.num]; }); }
  function dansCorbeille(){
    return annonces().filter(function(a){ return a.corbeille; }).sort(function(x, y){
      return txt(y.corbeilleLe || y.statutLe).localeCompare(txt(x.corbeilleLe || x.statutLe));
    });
  }
  function trouver(num){
    if (!D) return null;
    for (var i = 0; i < D.annonces.length; i++) if (D.annonces[i].num === num && !D.annonces[i].masquee) return D.annonces[i];
    return null;
  }
  function filtrer(l, avecNew){
    if (UI.favoris) l = l.filter(estFavori);
    if (avecNew && UI.nouveau) l = l.filter(estNew);
    if (avecNew && UI.sansSuivis) l = l.filter(function(a){ return !a.enContact; });
    return l;
  }
  function comparerNb(x, y, desc){
    var vx = estNb(x), vy = estNb(y);
    if (!vx && !vy) return 0; if (!vx) return 1; if (!vy) return -1;
    return desc ? y - x : x - y;
  }
  function trier(l, suivi){
    var c = l.slice();
    c.sort(function(x, y){
      var r = 0;
      if (UI.sort === "prixAsc") r = comparerNb(x.prix, y.prix);
      else if (UI.sort === "prixDesc") r = comparerNb(x.prix, y.prix, true);
      else if (UI.sort === "recent"){
        var k = suivi ? "enContactDepuis" : "repereeLe";
        var dx = date(x[k]), dy = date(y[k]);
        r = comparerNb(dx && dx.getTime(), dy && dy.getTime(), true);
      }
      else r = comparerNb(x.score, y.score, true) || ((y.pepite ? 1 : 0) - (x.pepite ? 1 : 0));
      return r || (x.num - y.num);
    });
    return c;
  }
  function nettoyerComparer(){
    if (!D) return;
    var avant = UI.compareIds.length;
    UI.compareIds = UI.compareIds.filter(function(n){ var a = trouver(n); return a && !a.corbeille; });
    if (UI.compareIds.length !== avant) sauverUI();
  }

  /* ---------- Messages en bas d'écran ---------- */
  var minuteur = null;
  /* genre « attente » : roue + texte, reste affiché jusqu'au message suivant (25 s au plus, délai de l'API). */
  /* action : {texte, faire}, bouton dans le message (« Annuler »). */
  function message(t, genre, action){
    var z = $("message");
    z.textContent = ""; z.hidden = !t;
    if (genre === "attente") z.appendChild(roue());
    if (t) z.appendChild(action ? el("span", {texte:t}) : document.createTextNode(t));
    if (action) z.appendChild(el("button", {type:"button", classe:"message-action", onclick:action.faire}, [action.texte]));
    z.className = "message" + (genre === "erreur" ? " erreur" : genre === "attente" ? " attente" : "") + (action ? " avec-action" : "");
    clearTimeout(minuteur);
    if (t) minuteur = setTimeout(function(){ z.hidden = true; }, genre === "erreur" ? 6000 : genre === "attente" ? DELAI_MAX : action ? DELAI_ANNULER : 2600);
  }
  /* Loader infini des enregistrements en cours (1 à 3 s pour Apps Script). */
  function roue(){ return el("span", {classe:"roue", "aria-hidden":"true"}); }
  /* L'annonce a-t-elle une écriture de ce type en cours ? (statut déjà affiché, enregistrement pas encore confirmé) */
  function enCours(a, action){ return !!S.ops[a.num] && S.opsAction[a.num] === action; }
  $("message").addEventListener("click", function(){ this.hidden = true; });

  /* ---------- API ---------- */
  function erreur(texte, cle){ var e = new Error(texte); e.cle = !!cle; e.api = true; return e; }
  function erreurApi(r){
    var t = r && typeof r.erreur === "string" ? r.erreur : "Réponse inattendue du serveur.";
    return erreur(t, /cl[ée] absente ou incorrecte/i.test(t));
  }
  function appel(url, opts){
    opts = opts || {};
    var ctrl = typeof AbortController === "function" ? new AbortController() : null;
    if (ctrl) opts.signal = ctrl.signal;
    var t = setTimeout(function(){ if (ctrl) ctrl.abort(); }, DELAI_MAX);
    return fetch(url, opts).then(function(rep){
      if (!rep.ok) throw erreur("Le serveur a répondu " + rep.status + ".");
      return rep.json().catch(function(){ throw erreur("Réponse illisible du serveur."); });
    }).then(function(r){
      clearTimeout(t);
      if (!r || r.ok !== true) throw erreurApi(r);
      return r;
    }, function(e){
      clearTimeout(t);
      if (e && e.api) throw e;
      if (navigator.onLine === false) throw erreur("Pas de connexion internet.");
      throw erreur(e && e.name === "AbortError" ? "Le serveur met trop de temps à répondre." : "Le serveur ne répond pas.");
    });
  }
  function lire(){
    if (MODE_TEST) return test.lire();
    if (!S.api) return Promise.reject(erreur("Adresse de l'API manquante dans config.js."));
    return appel(S.api + "?cle=" + encodeURIComponent(S.cle), {cache:"no-store"});
  }
  function ecrire(corps){
    if (MODE_TEST) return test.ecrire(corps);
    var envoi = {cle:S.cle};
    for (var k in corps) envoi[k] = corps[k];
    /* text/plain : pas de requête préalable CORS, qu'Apps Script ne sait pas traiter. */
    return appel(S.api, {method:"POST", headers:{"Content-Type":"text/plain;charset=utf-8"}, body:JSON.stringify(envoi)});
  }

  /* Mode test : lit test/donnees-exemple.json et simule les écritures en mémoire. */
  var test = {
    base:null,
    copie:function(o){ return JSON.parse(JSON.stringify(o)); },
    charger:function(){
      if (test.base) return Promise.resolve(test.base);
      return fetch("test/donnees-exemple.json", {cache:"no-store"}).then(function(r){ return r.json(); }).then(function(d){
        /* Les dates fictives sont recalées pour que la plus récente date d'hier. */
        var max = 0;
        d.annonces.forEach(function(a){ var x = date(a.repereeLe); if (x && x.getTime() > max) max = x.getTime(); });
        var decal = max ? Date.now() - JOUR - max : 0;
        function recaler(o, k){ var x = date(o[k]); if (x) o[k] = new Date(x.getTime() + decal).toISOString(); }
        d.annonces.forEach(function(a){ ["repereeLe","statutLe","enContactDepuis","corbeilleLe","lienVerifieLe"].forEach(function(k){ recaler(a, k); }); });
        (d.ajouts || []).forEach(function(x){ recaler(x, "ajouteLe"); });
        recaler(d.rapport, "derniereVeille");
        (d.journal || []).forEach(function(e){ recaler(e, "le"); });
        test.base = d; return d;
      });
    },
    /* Même découpage que pourSite_ (Code.gs) : ajout manuel d'après la Source, écarts « Écart : » à part. */
    pourSite:function(a){
      a = test.copie(a);
      if (/^\s*ajout de\b/i.test(txt(a.source))) a.ajoutManuel = true;
      if (Array.isArray(a.vigilance)){
        var re = /^\s*[ée]cart\s*:\s*/i;
        var e = a.vigilance.filter(function(t){ return re.test(t); }).map(function(t){ return t.replace(re, "").trim(); });
        var o = a.vigilance.filter(function(t){ return !re.test(t); });
        if (e.length) a.vigilanceCriteres = e;
        if (o.length) a.vigilance = o; else delete a.vigilance;
      }
      return a;
    },
    attendre:function(v){ return new Promise(function(ok){ setTimeout(function(){ ok(v); }, 600); }); },
    /* ?echec=1 : le tableau est injoignable ; ?echec=ecriture : seules les écritures échouent. */
    echouer:function(ecriture){
      var m = location.search.match(/[?&]echec=(1|ecriture)(&|$)/);
      return !!CONFIG.TEST_ECHEC || (!!m && (m[1] === "1" || !!ecriture));
    },
    lire:function(){
      return test.charger().then(function(d){
        if (test.echouer()) return test.attendre().then(function(){ throw erreur("Le serveur ne répond pas (échec simulé)."); });
        var r = test.copie({rapport:d.rapport, reglages:d.reglages, personnes:d.personnes || [], annonces:d.annonces.filter(function(a){ return !a.masquee; }).map(test.pourSite), journal:d.journal || []});
        r.ok = true; r.lu = new Date().toISOString();
        return test.attendre(r);
      });
    },
    /* Version simplifiée de analyserLien_ (Code.gs) : même désenveloppement, mêmes hôtes de suivi. */
    analyser:function(u, deroule){
      var m = String(u || "").trim().match(/^https?:\/\/(?:www\.)?([^\/?#\s]+)([^?#\s]*)(\?[^#\s]*)?/i);
      if (!m) return null;
      var hote = m[1].toLowerCase(), chemin = m[2].replace(/\/+$/, "");
      if (!deroule){
        var cible = cibleRedirection(m[3], hote);
        if (cible){ var r = test.analyser(cible, true); if (r){ if (!r.suivi) r.direct = cible; return r; } }
      }
      if (!/\d{6,}/.test(chemin) && estHoteSuivi(hote)) return {suivi:true, hote:hote, cle:"suivi:" + (hote + chemin + (m[3] || "")).toLowerCase()};
      var q = (m[3] || "").slice(1).split("&").filter(function(p){ return p && !/^(utm_|xtor|gclid|fbclid)/i.test(p); }).sort().join("&");
      return {cle:(hote + chemin + (q ? "?" + q : "")).toLowerCase()};
    },
    cle:function(u){ var r = test.analyser(u); return r ? r.cle : null; },
    verifier:function(d, liens){
      var vus = {}, res = [];
      liens.forEach(function(l){
        var t = String(l).trim(); if (!t) return;
        var an = test.analyser(t), k = an ? an.cle : null, id = k ? "L" + k : "T" + t;
        if (vus[id]){ vus[id].nb++; return; }
        var r = {entree:t, nb:1}; vus[id] = r; res.push(r);
        if (!k){ r.etat = "INVALIDE"; return; }
        if (an.suivi){ r.etat = "LIEN_SUIVI"; r.hote = an.hote; return; }
        if (an.direct) r.direct = an.direct;
        var a = d.annonces.filter(function(x){ return test.cle(x.lien) === k; });
        var corb = a.filter(function(x){ return x.corbeille; })[0], autre = a.filter(function(x){ return !x.corbeille; })[0];
        var att = (d.ajouts || []).filter(function(x){ return !x.traite && test.cle(x.lien) === k; })[0];
        var vu = (d.ajouts || []).filter(function(x){ return x.traite && test.cle(x.lien) === k; }).sort(function(x, y){ return txt(y.traiteLe).localeCompare(txt(x.traiteLe)); })[0];
        if (corb){ r.etat = "IGNOREE"; r.num = corb.num; r.prio = corb.prio; r.quartier = corb.quartier; r.commune = corb.commune; r.corbeilleLe = corb.corbeilleLe; }
        else if (autre){ r.etat = "DOUBLON"; r.num = autre.num; r.prio = autre.prio; r.quartier = autre.quartier; r.commune = autre.commune; if (autre.masquee){ r.masquee = true; r.raisonMasquee = autre.raisonMasquee; } }
        else if (att){ r.etat = "EN_ATTENTE"; r.envoyeLe = att.ajouteLe; }
        else if (vu){ r.etat = "DEJA_ANALYSEE"; r.traiteLe = vu.traiteLe; r.resultat = vu.resultat; }
        else r.etat = "A_TRAITER";
      });
      return res;
    },
    ecrire:function(c){
      return test.charger().then(function(d){
        if (test.echouer(true)) return test.attendre().then(function(){ throw erreur("Échec simulé."); });
        if (c.action === "verifierLiens") return test.attendre({ok:true, resultats:test.verifier(d, c.liens)});
        if (c.action === "ajouter"){
          var res = test.verifier(d, c.liens), ok = res.filter(renvoyable);
          d.ajouts = d.ajouts || [];
          ok.forEach(function(r){
            var x = {lien:r.direct || r.entree, ajouteLe:new Date().toISOString()}, inf = c.infos && txt(c.infos[r.entree]);
            if (inf) x.commentaire = inf.slice(0, 300);
            d.ajouts.push(x);
          });
          if (window.console) console.info("Ajouts simulés :", d.ajouts.slice(-ok.length));
          return test.attendre({ok:true, ajoutes:ok.map(function(r){ return r.entree; }), ecartes:res.filter(function(r){ return !renvoyable(r); })});
        }
        var a = null;
        d.annonces.forEach(function(x){ if (x.num === c.num && !x.masquee) a = x; });
        if (!a) return test.attendre().then(function(){ throw erreur("Annonce n°" + c.num + " introuvable."); });
        d.journal = d.journal || [];
        function journaliser(type, texte){
          var e = {le:new Date().toISOString(), num:a.num, type:type, texte:texte};
          if (type === "Commentaire" && txt(c.par)) e.par = txt(c.par);
          d.journal.push(e); return e;
        }
        if (c.action === "note"){
          if (txt(c.texte)) a.notes = txt(c.texte); else delete a.notes;
          return test.attendre({ok:true, annonce:test.pourSite(a)});
        }
        if (c.action === "corriger"){
          var ch = [], avant = {};
          Object.keys(c.champs || {}).forEach(function(k){
            var av = a[k] === undefined ? null : a[k], ap = c.champs[k];
            if (av === ap) return;
            avant[k] = av;
            if (ap === null) delete a[k]; else a[k] = ap;
            ch.push(k + " : " + (av === null ? "vide" : av) + " → " + (ap === null ? "vide" : ap));
          });
          if (!ch.length) return test.attendre({ok:true, annonce:test.pourSite(a), journal:[]});
          var entrees = [test.copie(journaliser("Correction", "Corrigé · " + ch.join(" · ")))];
          /* Le vrai recalcul de l'API (fonctions pures de Code.gs), pour ne pas en tenir une deuxième version. */
          return fetch("apps-script/Code.gs", {cache:"no-store"}).then(function(r){ return r.text(); }).then(function(src){
            var api = new Function(src + "\n;return {calcul:recalculAnnonce_, texte:texteRecalcul_};")();
            var maj = api.calcul(a, avant, d.reglages);
            if (Object.keys(maj).length){
              var t = api.texte(a, maj);
              Object.keys(maj).forEach(function(k){ a[k] = maj[k]; });
              entrees.push(test.copie(journaliser("Recalcul", t)));
            }
            return test.attendre({ok:true, annonce:test.pourSite(a), journal:entrees});
          });
        }
        if (c.action === "journal"){
          if (!txt(c.texte)) return test.attendre().then(function(){ throw erreur("Commentaire vide."); });
          return test.attendre({ok:true, entree:test.copie(journaliser("Commentaire", txt(c.texte)))});
        }
        /* Même règle que changerStatut_ (Code.gs) : une ligne de journal seulement si le statut change. */
        var t = null, raison = sansPrefixeVeille(c.raison);
        var pf = PERSONNES.filter(function(x){ return x.id === c.qui; })[0];
        if (c.action === "favori" && !pf) return test.attendre().then(function(){ throw erreur("Paramètre « qui » manquant ou inconnu."); });
        if (c.action === "favori" && !!c.valeur !== aime(a, pf)) t = ["Favori", (c.valeur ? "Ajoutée aux favoris de " : "Retirée des favoris de ") + pf.nom];
        else if (c.action === "contact" && !!c.valeur !== !!a.enContact) t = ["Contact", c.valeur ? "Ajoutée au suivi" : "Retirée du suivi"];
        else if (c.action === "corbeille" && !a.corbeille) t = ["Corbeille", "Mise à la corbeille" + (raison ? " : " + raison : "")];
        else if (c.action === "restaurer" && a.corbeille) t = ["Corbeille", "Restaurée" + (txt(a.raisonCorbeille) ? " · ancienne raison : " + txt(a.raisonCorbeille) : "")];
        appliquerStatut(a, c.action, c.valeur, new Date().toISOString(), c.qui);
        if (c.action === "corbeille" && raison) a.raisonCorbeille = raison;
        return test.attendre({ok:true, annonce:test.pourSite(a), journal:t ? [test.copie(journaliser(t[0], t[1]))] : []});
      });
    }
  };

  /* ---------- Clé d'accès et adresse ---------- */
  function lireAdresse(){
    var h = (location.hash || "").replace(/^#/, ""), r = {route:"", cle:null, api:null};
    h.split("&").forEach(function(p){
      if (!p) return;
      var i = p.indexOf("="), k = i < 0 ? p : p.slice(0, i), v = i < 0 ? "" : p.slice(i + 1);
      try { v = decodeURIComponent(v); } catch(e){ v = ""; }
      if (k === "cle") r.cle = v.trim();
      else if (k === "api") r.api = v.trim();
      else if (!r.route) r.route = p;
    });
    return r;
  }
  function analyserRoute(t){
    var m;
    if ((m = t.match(/^prio\/?([1-5])$/))) return {nom:"prio", n:Number(m[1])};
    if ((m = t.match(/^fiche\/(\d+)$/))) return {nom:"fiche", num:Number(m[1])};
    if (/^(nouveautes|favoris|suivi|comparer|ajouter|corbeille)$/.test(t)) return {nom:t};
    return {nom:"accueil"};
  }
  function texteRoute(r){
    if (r.nom === "prio") return "prio/" + r.n;
    if (r.nom === "fiche") return "fiche/" + r.num;
    return r.nom;
  }
  /* Le paramètre cle reste dans l'adresse : un lien copié ou ajouté à l'écran d'accueil garde l'accès. */
  function hashPour(r){ return "#" + texteRoute(r) + (S.cle ? "&cle=" + encodeURIComponent(S.cle) : ""); }
  function aller(r, remplacer){
    var h = hashPour(r);
    if (remplacer){ try { history.replaceState(null, "", h); } catch(e){} surRoute(); }
    else if (location.hash === h) surRoute();
    else location.hash = h;
  }
  function surRoute(){
    var adr = lireAdresse();
    if (adr.cle && adr.cle !== S.cle){
      S.cle = adr.cle; lsSet(LS_CLE, adr.cle);
      if (D && !MODE_TEST) charger(true);
    }
    var r = analyserRoute(adr.route);
    var avant = S.route;
    S.menu = false; S.tri = null; S.choix = false;
    if (r.nom === "fiche"){
      if (!S.demarre) S.fondAuto = true;
      else if (avant.nom !== "fiche") S.fond = avant;
      if (S.fond.nom === "fiche" || S.fond.nom === "ajouter") S.fond = {nom:"accueil"};
    } else {
      S.fichePush = false;
      S.fond = r;
    }
    if (r.nom === "prio"){ UI.prio = r.n; sauverUI(); }
    /* Repère des nouveautés : gardé tant qu'on reste sur la page (fiche comprise), effacé en la quittant. */
    if (r.nom === "fiche") marquerVues([r.num]);
    else if (r.nom !== "nouveautes") S.nvRepere = null;
    S.route = r;
    var changePage = texteRoute(r.nom === "fiche" ? S.fond : r) !== texteRoute(avant.nom === "fiche" ? S.fond : avant);
    S.demarre = true;
    rendre();
    if (changePage && r.nom !== "fiche") window.scrollTo(0, 0);
    /* L'adresse sans route (#cle=…) devient #accueil&cle=… */
    if (location.hash !== hashPour(r)){ try { history.replaceState(null, "", hashPour(r)); } catch(e){} }
  }
  function ouvrirFiche(num){ S.fichePush = true; aller({nom:"fiche", num:num}); }
  function fermerFiche(){
    if (S.route.nom !== "fiche") return;
    if (S.fichePush){ S.fichePush = false; history.back(); }
    else aller(S.fond, true);
  }
  function cleInvalide(){
    lsDel(LS_CLE); lsDel(LS_CACHE);
    S.cle = null; D = null; S.cleRefusee = true; appliquerReglages(null);
    try { history.replaceState(null, "", location.pathname + location.search); } catch(e){}
    rendre();
  }

  /* ---------- Cache et chargement ---------- */
  function lireCache(){
    try {
      var c = JSON.parse(lsGet(LS_CACHE) || "null");
      return c && Array.isArray(c.annonces) ? c : null;
    } catch(e){ return null; }
  }
  function ecrireCache(){ if (D) lsSet(LS_CACHE, JSON.stringify({lu:D.lu, rapport:D.rapport, reglages:D.reglages, personnes:D.personnes, annonces:D.annonces, journal:D.journal.filter(function(e){ return !e.local; })})); }
  function appliquerReglages(g){
    g = g || {};
    BUDGET = estNb(g.budget) ? g.budget : null;
    TOLERANCE = estNb(g.tolerance) ? g.tolerance : BUDGET;
    PRIOS = g.prios && typeof g.prios === "object" ? g.prios : {};
    CRITERES = Array.isArray(g.criteres) ? g.criteres.map(txt).filter(Boolean) : [];
  }
  function charger(force){
    if (S.chargement || (!MODE_TEST && !S.cle)) return;
    if (!force && Date.now() - S.dernierEssai < DELAI_RELECTURE) return;
    S.dernierEssai = Date.now();
    S.chargement = true;
    rendreEtatChargement();
    /* Toute erreur (réseau, réponse, traitement) termine le chargement avec un message : jamais d'attente sans fin. */
    lire().then(function(r){
      appliquer(r);
      S.echec = false;
      ecrireCache();
    }).catch(function(e){
      if (e && e.cle){ cleInvalide(); return; }
      if (!(e && e.api) && window.console) console.error(e);
      S.echec = true; S.erreurTexte = (e && e.message) || "Erreur inconnue.";
    }).then(function(){
      S.chargement = false;
      rendre();
    });
  }
  function appliquer(r){
    var liste = Array.isArray(r.annonces) ? r.annonces : [];
    /* Une écriture en cours garde sa version locale (mise à jour optimiste). */
    liste = liste.map(function(a){
      if (!S.ops[a.num]) return a;
      var local = trouver(a.num);
      if (local) CHAMPS_LOCAUX.forEach(function(k){ if (k in local) a[k] = local[k]; else delete a[k]; });
      return a;
    });
    /* Les commentaires pas encore confirmés par le tableau restent affichés. */
    var enCours = D ? D.journal.filter(function(e){ return e.local; }) : [];
    /* Jamais de pépite en Prio 5 (Autres), quelle que soit la donnée. */
    liste.forEach(function(a){ if (a.prio === AUTRES) a.pepite = false; });
    D = {annonces:liste, rapport:r.rapport || {}, reglages:r.reglages || null, personnes:Array.isArray(r.personnes) ? r.personnes : [],
      lu:r.lu || new Date().toISOString(), journal:(Array.isArray(r.journal) ? r.journal : []).concat(enCours)};
    appliquerReglages(D.reglages);
    appliquerPersonnes(D.personnes);
    nettoyerComparer();
  }

  /* ---------- Écritures (optimistes) ---------- */
  function appliquerStatut(a, action, valeur, maintenant, qui){
    if (action === "favori" && qui){
      var l = (Array.isArray(a.aimeePar) ? a.aimeePar : []).filter(function(id){ return id !== qui; });
      if (valeur) l.push(qui);
      l.sort();
      if (l.length) a.aimeePar = l; else delete a.aimeePar;
    }
    else if (action === "contact"){
      a.enContact = !!valeur;
      if (valeur){ if (!a.enContactDepuis) a.enContactDepuis = maintenant; }
      else delete a.enContactDepuis;
    } else if (action === "corbeille"){
      if (!a.corbeille) a.corbeilleLe = maintenant;
      a.corbeille = true; delete a.aimeePar; a.enContact = false; delete a.enContactDepuis;
    } else if (action === "restaurer"){
      a.corbeille = false; delete a.corbeilleLe; delete a.raisonCorbeille;
    }
    a.statutLe = maintenant;
  }
  /* extra : {raison} pour la corbeille, {qui:"p1"|"p2"} pour un favori. */
  function changerStatut(a, action, valeur, apres, extra){
    extra = extra || {};
    var raison = extra.raison, num = a.num, avant = {};
    CHAMPS_STATUT.forEach(function(k){ if (k in a) avant[k] = a[k]; });
    appliquerStatut(a, action, valeur, new Date().toISOString(), extra.qui);
    if (action === "corbeille" && raison) a.raisonCorbeille = raison;
    if (action === "corbeille") nettoyerComparer();
    S.ops[num] = (S.ops[num] || 0) + 1;
    S.opsAction[num] = action;
    rendre();
    if (apres) apres();
    /* Une file par annonce : deux appuis rapides partent dans l'ordre. */
    var corps = {action:action, num:num};
    if (action === "favori" || action === "contact") corps.valeur = !!valeur;
    if (action === "favori") corps.qui = extra.qui;
    if (action === "corbeille" && raison) corps.raison = raison;
    S.files[num] = (S.files[num] || Promise.resolve()).then(function(){
      return ecrire(corps).then(function(r){
        S.ops[num]--;
        if (!S.ops[num]){
          delete S.ops[num]; delete S.opsAction[num];
          if (extra.fait) extra.fait();
          if (r.annonce && r.annonce.num === num){
            var b = trouver(num) || a;
            CHAMPS_STATUT.forEach(function(k){ if (k in r.annonce) b[k] = r.annonce[k]; else delete b[k]; });
          }
        }
        (Array.isArray(r.journal) ? r.journal : []).forEach(ajouterEntree);
        ecrireCache(); rendre();
      }, function(e){
        S.ops[num]--; if (!S.ops[num]){ delete S.ops[num]; delete S.opsAction[num]; }
        if (e.cle){ cleInvalide(); return; }
        var b = trouver(num) || a;
        CHAMPS_STATUT.forEach(function(k){ if (k in avant) b[k] = avant[k]; else delete b[k]; });
        rendre();
        message("Pas enregistré : " + e.message, "erreur");
      });
    });
  }
  /* « Qui l'aime ? » : chaque interrupteur écrit tout de suite (optimiste, même file par annonce). */
  function basculerFavoriDe(a, p){ if (!a.corbeille) changerStatut(a, "favori", !aime(a, p), null, {qui:p.id}); }
  function basculerContact(a){ if (!a.corbeille) changerStatut(a, "contact", !a.enContact); }
  function mettreCorbeille(a, raison){
    changerStatut(a, "corbeille", true, function(){
      if (S.route.nom === "fiche" && S.route.num === a.num) fermerFiche();
      message("Mise à la corbeille…", "attente");
    }, {raison:raison, fait:function(){ message("Mise à la corbeille"); }});
  }
  /* Même parenthèse que la veille : la corbeille vide les favoris et le suivi, la raison en garde la trace. */
  function raisonLienMort(a){
    var perdu = estCoupDeCoeur(a) ? ["était coup de cœur"] : qui(a).map(function(p){ return "était favori de " + p.nom; });
    if (a.enContact) perdu.push("était en contact");
    return LIEN_MORT + (perdu.length ? " (" + perdu.join(", ") + ")" : "");
  }
  /* Un seul appui : corbeille tout de suite, avec « Annuler » dans le message (remet aussi les favoris et le suivi). */
  function signalerLienMort(a){
    var aimee = qui(a).slice(), suivie = !!a.enContact;
    function annuler(){
      var b = trouver(a.num) || a;
      if (!b.corbeille) return;
      changerStatut(b, "restaurer", true, function(){ message("Annulation…", "attente"); });
      aimee.forEach(function(p){ changerStatut(b, "favori", true, null, {qui:p.id}); });
      if (suivie) changerStatut(b, "contact", true);
      S.files[b.num].then(function(){ if (!b.corbeille) message("Annulé : l'annonce n°" + b.num + " est de retour"); });
    }
    changerStatut(a, "corbeille", true, function(){ message("Lien mort : mise à la corbeille…", "attente"); },
      {raison:raisonLienMort(a), fait:function(){ message("n°" + a.num + " à la corbeille (lien mort)", null, {texte:"Annuler", faire:annuler}); }});
  }
  /* À gauche de Suivre, sur les cartes (rien si pas de lien). */
  function boutonLienMort(a){
    if (a.corbeille || !lienSur(a.lien)) return null;
    return el("button", {type:"button", classe:"carte-lien carte-lien-mort", "aria-label":"Lien mort : mettre l'annonce n°" + a.num + " à la corbeille", title:"Lien mort : mettre à la corbeille",
      onclick:function(e){ e.stopPropagation(); signalerLienMort(a); }}, [ico("lienMort")]);
  }
  function restaurer(a){
    var ou = a.prio === AUTRES ? nomPrio(AUTRES) : "la Prio " + a.prio;
    changerStatut(a, "restaurer", true, function(){ message("Restauration dans " + ou + "…", "attente"); }, {fait:function(){ message("Restaurée dans " + ou); }});
  }
  /* Corbeille : fenêtre de confirmation, avec une raison facultative (colonne « Raison corbeille »). */
  function boutonCorbeille(a, classe, contenu){
    return el("button", {type:"button", classe:classe, "aria-label":"Mettre à la corbeille", "aria-haspopup":"dialog",
      onclick:function(e){ e.stopPropagation(); ouvrirDialogue({type:"corbeille", num:a.num}); }}, contenu);
  }
  function ouvrirDialogue(d){
    S.dialogue = d; rendre(true);
    /* Au clavier (ordinateur), le champ est prêt ; sur téléphone, pas de clavier qui surgit sans demande. */
    if (S.bureau) setTimeout(function(){ var z = document.querySelector(".dialogue textarea"); if (z) z.focus(); }, 30);
  }
  function fermerDialogue(){
    if (!S.dialogue) return;
    /* Corriger : fermer sans enregistrer abandonne la saisie. */
    if (S.dialogue.type === "corriger") delete S.brouillons["corr-" + S.dialogue.num];
    S.dialogue = null; rendre(true);
  }

  /* Prénom facultatif des commentaires du journal : le dernier utilisé est proposé sur cet appareil. */
  function prenom(){ var b = S.brouillons.prenom; return txt(b !== undefined ? b : lsGet(LS_PRENOM)).slice(0, 30); }

  /* ---------- « Qui l'aime ? » : feuille du bas (mobile) ou menu accroché au cœur (ordinateur) ---------- */
  function ouvrirQuiAime(a, ancre){
    if (a.corbeille) return;
    var r = ancre && ancre.getBoundingClientRect ? ancre.getBoundingClientRect() : null;
    S.quiAime = {num:a.num, ancre:r ? {top:r.top, bottom:r.bottom, left:r.left, right:r.right} : null};
    /* Mobile : le bouton retour du téléphone ferme la feuille. */
    if (!S.bureau){ try { history.pushState({quiAime:true}, "", location.href); S.quiAimeHist = true; } catch(e){} }
    rendre(true);
    setTimeout(function(){ var b = document.querySelector(".qui-aime .interrupteur"); if (b && S.bureau) b.focus(); }, 30);
  }
  function fermerQuiAime(){
    if (!S.quiAime) return;
    S.quiAime = null;
    if (S.quiAimeHist){ S.quiAimeHist = false; S.ignorerPop = true; history.back(); }
    rendre(true);
  }
  /* Ordinateur : le menu est accroché au cœur ; si la page défile, il se ferme. */
  document.addEventListener("scroll", function(e){ if (S.quiAime && S.bureau && !(e.target.closest && e.target.closest(".qui-aime"))) fermerQuiAime(); }, {passive:true, capture:true});
  window.addEventListener("popstate", function(){
    if (S.ignorerPop){ S.ignorerPop = false; return; }
    if (S.quiAime){ S.quiAime = null; S.quiAimeHist = false; rendre(true); }
  });
  function lignesQuiAime(a){
    return PERSONNES.map(function(p){
      var on = aime(a, p);
      return el("button", {type:"button", classe:"qa-ligne interrupteur", role:"switch", "aria-checked":on ? "true" : "false",
        onclick:function(){ if (S.quiAime) S.quiAime.focus = PERSONNES.indexOf(p); basculerFavoriDe(a, p); }}, [
        el("span", {classe:"pastille pastille-" + p.rang, "aria-hidden":"true", texte:p.init}),
        el("span", {classe:"qa-nom", texte:p.nom}),
        el("span", {classe:"switch" + (on ? " on" : ""), "aria-hidden":"true"}, [el("span", {classe:"switch-curseur"}, [ico("heart", true)])])
      ]);
    });
  }
  function bandeauCoupDeCoeur(court){
    return el("div", {classe:"qa-cdc", role:"status"}, [ico("heart", true), el("div", null, [
      el("b", {texte:"Coup de cœur commun"}),
      el("span", {texte:court ? "Elle passe en tête des Favoris." : "Vous l'aimez tous les deux : elle passe en tête des Favoris."})
    ])]);
  }
  function quiAime(){
    var q = S.quiAime, a = q ? trouver(q.num) : null;
    if (!q) return null;
    if (!a || a.corbeille){ S.quiAime = null; return null; }
    var contenu = [
      el("div", {classe:"qa-tete"}, [el("h2", {texte:"Qui l'aime ?"}), el("button", {type:"button", classe:"btn-ico", "aria-label":"Fermer", onclick:fermerQuiAime}, [ico("x")])]),
      el("div", {classe:"qa-lignes"}, lignesQuiAime(a)),
      estCoupDeCoeur(a) ? bandeauCoupDeCoeur(S.bureau) : null
    ];
    if (S.bureau){
      var menu = el("div", {classe:"qui-aime qa-menu", role:"dialog", "aria-modal":"true", "aria-label":"Qui l'aime ?"}, contenu);
      /* Sous le cœur, aligné sur son bord droit ; au-dessus s'il manque de place en bas. */
      var r = q.ancre || {top:80, bottom:80, left:0, right:window.innerWidth - 20}, l = 280, h = estCoupDeCoeur(a) ? 236 : 168;
      /* Aligné sur le bord droit du cœur ; s'il n'y a pas la place à gauche, sur son bord gauche. */
      var left = r.right - l >= 8 ? r.right - l : r.left;
      left = Math.max(8, Math.min(window.innerWidth - l - 8, left));
      var haut = r.bottom + 8 + h > window.innerHeight - 8 ? Math.max(8, r.top - 8 - h) : r.bottom + 8;
      menu.style.left = left + "px"; menu.style.top = haut + "px";
      menu.addEventListener("keydown", pieger);
      return el("div", {classe:"couche couche-qa-menu"}, [el("div", {classe:"voile voile-transparent", onclick:fermerQuiAime}), menu]);
    }
    var feuille = el("div", {classe:"feuille qui-aime", role:"dialog", "aria-modal":"true", "aria-label":"Qui l'aime ?"}, [
      el("div", {classe:"poignee", "aria-hidden":"true"}, [el("span")])
    ].concat(contenu).concat([
      el("div", {classe:"feuille-pied"}, [el("button", {type:"button", classe:"btn btn-large qa-fermer", onclick:fermerQuiAime}, ["Fermer"])])
    ]));
    glisserPourFermer(feuille.firstChild, feuille);
    return el("div", {classe:"couche couche-qa"}, [el("div", {classe:"voile", onclick:fermerQuiAime}), feuille]);
  }
  /* Focus gardé dans le menu : Tab passe d'un bouton à l'autre. */
  function pieger(e){
    if (e.key !== "Tab") return;
    var f = Array.prototype.slice.call(e.currentTarget.querySelectorAll("button"));
    if (!f.length) return;
    var i = f.indexOf(document.activeElement), j = e.shiftKey ? (i <= 0 ? f.length - 1 : i - 1) : (i + 1) % f.length;
    e.preventDefault(); f[j].focus();
  }
  /* Glisser vers le bas : la zone de prise fait toute la largeur de la feuille sur 28 px.
     Ferme au-delà de 60 px ou avec un geste rapide, sinon la feuille revient en place. */
  function glisserPourFermer(zone, feuille){
    var y0 = null, t0 = 0, dy = 0;
    zone.addEventListener("pointerdown", function(e){
      y0 = e.clientY; t0 = Date.now(); dy = 0;
      try { zone.setPointerCapture(e.pointerId); } catch(x){}
      feuille.style.transition = "none";
    });
    zone.addEventListener("pointermove", function(e){
      if (y0 === null) return;
      dy = Math.max(0, e.clientY - y0);
      feuille.style.transform = "translateY(" + dy + "px)";
    });
    function fin(){
      if (y0 === null) return;
      var v = dy / Math.max(1, Date.now() - t0);
      y0 = null;
      feuille.style.transition = "transform .18s ease";
      if (dy > 60 || (v > 0.6 && dy > 12)){ feuille.style.transform = "translateY(100%)"; setTimeout(fermerQuiAime, 160); }
      else feuille.style.transform = "";
    }
    zone.addEventListener("pointerup", fin);
    zone.addEventListener("pointercancel", fin);
  }

  /* ---------- Note (mémo libre, une par annonce) ---------- */
  function cleNote(a){ return "note-" + a.num; }
  function brouillonNote(a){ var b = S.brouillons[cleNote(a)]; return b !== undefined ? b : txt(a.notes); }
  function enregistrerNote(a, texte){
    var v = txt(texte).slice(0, MAX_NOTE), avant = a.notes;
    if (v === txt(a.notes)){ delete S.brouillons[cleNote(a)]; return; }
    var num = a.num;
    if (v) a.notes = v; else delete a.notes;
    delete S.brouillons[cleNote(a)];
    S.ops[num] = (S.ops[num] || 0) + 1;
    S.opsAction[num] = "note";
    demanderRendu();
    S.files[num] = (S.files[num] || Promise.resolve()).then(function(){
      return ecrire({action:"note", num:num, texte:v}).then(function(r){
        S.ops[num]--; if (!S.ops[num]){ delete S.ops[num]; delete S.opsAction[num]; }
        var b = trouver(num) || a;
        if (r.annonce && r.annonce.num === num){ if (txt(r.annonce.notes)) b.notes = r.annonce.notes; else delete b.notes; }
        ecrireCache();
        message(v ? "Note enregistrée" : "Note vidée");
        demanderRendu();
      }, function(e){
        S.ops[num]--; if (!S.ops[num]){ delete S.ops[num]; delete S.opsAction[num]; }
        if (e.cle){ cleInvalide(); return; }
        var b = trouver(num) || a;
        if (avant === undefined) delete b.notes; else b.notes = avant;
        if (S.brouillons[cleNote(a)] === undefined) S.brouillons[cleNote(a)] = v;
        message("Note pas enregistrée : " + e.message, "erreur");
        demanderRendu();
      });
    });
  }
  /* ---------- Corriger les infos (prix, surface…) ---------- */
  /* Brouillon du formulaire : textes tels que saisis. Valeur affichée au départ = celle du tableau. */
  function cleCorr(a){ return "corr-" + a.num; }
  function valeurChamp(a, c){
    var v = a[c.k];
    if (c.k === "garage") return v === true ? "oui" : v === false ? "non" : "";
    if (c.k === "dpe") return dpe(a) || "";
    if (c.k === "etat") return etatNorm(a) || "";
    if (c.texte) return txt(v);
    return estNb(v) ? nb(v) : "";
  }
  function brouillonCorr(a){
    var k = cleCorr(a);
    if (!S.brouillons[k]){ var b = {}; CORRIGEABLES.forEach(function(c){ b[c.k] = valeurChamp(a, c); }); S.brouillons[k] = b; }
    return S.brouillons[k];
  }
  /* Texte saisi → valeur à envoyer (null = vider), ou {erreur}. */
  function lireChamp(c, t){
    t = txt(t);
    if (!t) return null;
    if (c.k === "garage") return t === "oui";
    if (c.k === "dpe") return t.toUpperCase();
    if (c.k === "etat") return t;
    if (c.texte) return t.slice(0, 80);
    var n = Number(t.replace(/\/\s*an\s*$/i, "").replace(/[\s\u00a0\u202f€m²]/g, "").replace(",", "."));
    if (!isFinite(n) || n < c.min || n > c.max) return {erreur:c.lib + " : entre " + nb(c.min) + " et " + nb(c.max) + (c.unite ? " " + c.unite : "")};
    return Math.round(n);
  }
  function valeurActuelle(a, k){
    if (k === "garage") return a.garage === true ? true : a.garage === false ? false : null;
    if (k === "dpe") return dpe(a);
    if (k === "etat") return etatNorm(a);
    if (k === "commune" || k === "quartier") return txt(a[k]) || null;
    return estNb(a[k]) ? a[k] : null;
  }
  /* Champs qui changent vraiment, ou {erreur}. */
  function changementsCorr(a){
    var b = brouillonCorr(a), ch = {}, n = 0, err = null;
    CORRIGEABLES.forEach(function(c){
      if (err) return;
      var v = lireChamp(c, b[c.k]);
      if (v && typeof v === "object"){ err = v.erreur; return; }
      if (v !== valeurActuelle(a, c.k)){ ch[c.k] = v; n++; }
    });
    if (!err){
      var mi = lireChamp({lib:"", min:1, max:99999}, b.energieMin), ma = lireChamp({lib:"", min:1, max:99999}, b.energieMax);
      if (mi !== null && ma !== null && mi > ma) err = "Énergie : le montant « au moins » dépasse le montant « au plus »";
    }
    return err ? {erreur:err} : {champs:ch, n:n};
  }
  function corrigerInfos(a, champs){
    var num = a.num, avant = {}, scoreAvant = adequation(a);
    CHAMPS_CORRIGES.forEach(function(k){ if (k in a) avant[k] = a[k]; });
    Object.keys(champs).forEach(function(k){ if (champs[k] === null) delete a[k]; else a[k] = champs[k]; });
    S.ops[num] = (S.ops[num] || 0) + 1;
    S.opsAction[num] = "corriger";
    rendre();
    S.files[num] = (S.files[num] || Promise.resolve()).then(function(){
      return ecrire({action:"corriger", num:num, champs:champs}).then(function(r){
        S.ops[num]--; if (!S.ops[num]){ delete S.ops[num]; delete S.opsAction[num]; }
        var b = trouver(num) || a;
        if (r.annonce && r.annonce.num === num) CHAMPS_CORRIGES.concat(CHAMPS_RECALCULES).forEach(function(k){ if (k in r.annonce) b[k] = r.annonce[k]; else delete b[k]; });
        (Array.isArray(r.journal) ? r.journal : []).forEach(ajouterEntree);
        ecrireCache();
        if (b.prio === AUTRES) b.pepite = false;
        var s = adequation(b);
        message("Infos corrigées" + (s !== null && s !== scoreAvant ? " · adéquation " + (scoreAvant ? scoreAvant + " → " : "") + s + " / 100" : "")
          + (champs.commune !== undefined || champs.quartier !== undefined ? " · la Prio sera revue à la prochaine veille" : ""));
        rendre();
      }, function(e){
        S.ops[num]--; if (!S.ops[num]){ delete S.ops[num]; delete S.opsAction[num]; }
        if (e.cle){ cleInvalide(); return; }
        var b = trouver(num) || a;
        CHAMPS_CORRIGES.forEach(function(k){ if (k in avant) b[k] = avant[k]; else delete b[k]; });
        rendre();
        message("Pas corrigé : " + e.message, "erreur");
      });
    });
  }
  /* charges : seulement l'énergie et la taxe foncière (bouton du bloc Coût). */
  function formulaireCorr(a, charges){
    var b = brouillonCorr(a), k = cleCorr(a);
    var erreur = el("p", {classe:"dlg-erreur", role:"alert"});
    function champ(c){
      var id = "corr-" + c.k;
      if (c.k === "dpe" || c.k === "garage" || c.k === "etat"){
        var choix = c.k === "dpe" ? [["", "?"]].concat("ABCDEFG".split("").map(function(l){ return [l, l]; })) : c.k === "etat" ? [["", "Inconnu"]].concat(ETATS_BIEN.map(function(e){ return [e, e === ETATS_BIEN[0] ? "Habitable" : e]; }))
          : [["", "Inconnu"], ["oui", "Oui"], ["non", "Non"]];
        return el("div", {classe:"corr-champ corr-large"}, [
          el("span", {classe:"dlg-label", id:id, texte:c.lib}),
          el("div", {classe:"segmente corr-choix" + (c.k === "dpe" ? " corr-dpe" : ""), role:"group", "aria-labelledby":id}, choix.map(function(x){
            return el("button", {type:"button", "aria-pressed":b[c.k] === x[0] ? "true" : "false",
              "aria-label":c.lib + " : " + (x[0] ? x[1] : "inconnu"),
              onclick:function(){ b[c.k] = x[0]; rendre(true); }}, [x[1]]);
          }))
        ]);
      }
      var input = el("input", {type:"text", id:id, classe:"corr-input", "data-saisie":k, autocomplete:"off", inputmode:c.texte ? null : "numeric",
        enterkeyhint:"done", placeholder:c.texte ? "" : "?", maxlength:c.texte ? "80" : "12"});
      input.value = b[c.k];
      input.addEventListener("input", function(){ b[c.k] = input.value; erreur.textContent = ""; });
      return el("div", {classe:"corr-champ" + (c.texte ? " corr-large" : "")}, [
        el("label", {classe:"dlg-label", "for":id, texte:c.lib + (c.unite ? " (" + c.unite + ")" : "")}),
        input
      ]);
    }
    return {
      corps:[
        el("p", {classe:"dlg-aide", texte:charges ? "Montants par an, d'après l'annonce, le DPE ou l'agence. La fiche les ramène au mois. Une case vide efface l'info."
          : "D'après l'annonce ou l'agence. Une case vide efface l'info. L'adéquation, les atouts et les points de vigilance sont recalculés. La Prio est revue par la veille si la commune ou le quartier change."}),
        charges ? null : el("div", {classe:"corr-grille"}, CORRIGEABLES.filter(function(c){ return !c.charge; }).map(champ)),
        charges ? null : el("h3", {classe:"surtitre-sec corr-titre", texte:"Charges estimées"}),
        el("div", {classe:"corr-grille"}, CORRIGEABLES.filter(function(c){ return c.charge; }).map(champ)),
        erreur
      ],
      valider:function(){
        var r = changementsCorr(a);
        if (r.erreur){ erreur.textContent = r.erreur; return; }
        delete S.brouillons[k]; S.dialogue = null;
        if (!r.n){ rendre(true); message("Rien n'a changé"); return; }
        corrigerInfos(a, r.champs);
      }
    };
  }
  function blocNote(a){
    var k = cleNote(a), valeur = brouillonNote(a), modifiee = valeur.trim() !== txt(a.notes);
    var zone = el("textarea", {rows:"3", maxlength:String(MAX_NOTE), "data-saisie":k, "aria-label":"Note sur l'annonce n°" + a.num,
      placeholder:"Mémo pour vous deux : contact de l'agence, questions à poser…"});
    zone.value = valeur;
    var bouton = el("button", {type:"button", classe:"btn btn-encre btn-petit", disabled:!modifiee, onclick:function(){ enregistrerNote(a, zone.value); }}, ["Enregistrer"]);
    var etat = S.ops[a.num] && S.opsAction[a.num] === "note" ? el("span", {classe:"note-etat"}, [roue(), "Enregistrement…"])
      : el("span", {classe:"note-etat", texte:modifiee ? "Modifiée, pas encore enregistrée" : ""});
    zone.addEventListener("input", function(){
      S.brouillons[k] = zone.value;
      var m = zone.value.trim() !== txt(a.notes);
      bouton.disabled = !m; etat.textContent = m ? "Modifiée, pas encore enregistrée" : "";
    });
    zone.addEventListener("blur", function(){ if (zone.value.trim() !== txt(a.notes)) enregistrerNote(a, zone.value); });
    return el("section", {classe:"fiche-sec fiche-note"}, [
      el("div", {classe:"note-tete"}, [
        el("h3", {classe:"surtitre-sec"}, [ico("crayon"), " Note"]),
        el("button", {type:"button", classe:"btn btn-contour btn-petit btn-corriger", onclick:function(){ ouvrirDialogue({type:"corriger", num:a.num}); }},
          [enCours(a, "corriger") ? roue() : null, el("span", {texte:"Corriger les infos"})])
      ]),
      zone,
      el("div", {classe:"note-bas"}, [
        etat,
        txt(a.notes) ? el("button", {type:"button", classe:"btn btn-contour btn-petit", onclick:function(){ ouvrirDialogue({type:"viderNote", num:a.num}); }}, ["Vider"]) : null,
        bouton
      ])
    ]);
  }

  /* ---------- Journal de suivi (onglet Journal du tableau, non modifiable depuis le site) ---------- */
  function cleEntree(e){ return [e.num, e.le, e.type, e.texte].join("|"); }
  function ajouterEntree(e){
    if (!D || !e || !estNb(e.num)) return;
    var k = cleEntree(e);
    if (D.journal.some(function(x){ return !x.local && cleEntree(x) === k; })) return;
    D.journal.push(e);
  }
  function journalDe(num){
    if (!D) return [];
    return D.journal.filter(function(e){ return e.num === num; }).sort(function(x, y){ return txt(x.le).localeCompare(txt(y.le)); });
  }
  function quand(iso){
    var d = date(iso); if (!d) return "";
    var jour = function(x){ return x.toLocaleDateString("fr-FR", {timeZone:"Europe/Paris"}); };
    var auj = new Date(), hier = new Date(Date.now() - JOUR);
    var j = jour(d) === jour(auj) ? "aujourd'hui" : jour(d) === jour(hier) ? "hier" : jourCourt(iso);
    return j + " · " + heure(iso);
  }
  var ICONES_JOURNAL = {Favori:"heart", Contact:"suivie", Corbeille:"trash", Restauration:"retour", Commentaire:"message", Correction:"crayon", Recalcul:"cible"};
  function icoEntree(e){ return ico(e.type === "Corbeille" && /^Restaurée/.test(txt(e.texte)) ? "retour" : (ICONES_JOURNAL[e.type] || "historique")); }
  function envoyerCommentaire(a, zone){
    var k = "journal-" + a.num, texte = txt(zone ? zone.value : S.brouillons[k]).slice(0, MAX_NOTE);
    if (!texte) return;
    var e = {num:a.num, le:new Date().toISOString(), type:"Commentaire", texte:texte, local:true};
    var p = prenom();
    if (p) e.par = p;
    if (p) lsSet(LS_PRENOM, p); else lsDel(LS_PRENOM);
    delete S.brouillons.prenom;
    D.journal.push(e);
    delete S.brouillons[k];
    if (zone) zone.blur();
    rendre(true);
    var corps = {action:"journal", num:a.num, texte:texte};
    if (e.par) corps.par = e.par;
    ecrire(corps).then(function(r){
      D.journal = D.journal.filter(function(x){ return x !== e; });
      ajouterEntree(r.entree || {num:e.num, le:e.le, type:e.type, texte:e.texte, par:e.par});
      ecrireCache();
      message("Ajouté au journal");
      demanderRendu();
    }, function(err){
      D.journal = D.journal.filter(function(x){ return x !== e; });
      if (err.cle){ cleInvalide(); return; }
      if (!txt(S.brouillons[k])) S.brouillons[k] = texte;
      message("Pas ajouté au journal : " + err.message, "erreur");
      demanderRendu();
    });
  }
  function entreeJournal(e){
    var auteur = txt(e.par);
    if (e.type === "Commentaire"){
      return el("li", {classe:"j-entree j-commentaire" + (e.local ? " j-envoi" : "")}, [
        el("span", {classe:"j-pastille"}, [icoEntree(e)]),
        el("div", {classe:"j-corps"}, [
          el("p", {classe:"j-ligne"}, [el("b", {texte:auteur || "Commentaire"}), e.local ? el("span", {classe:"j-attente"}, [" · ", roue(), "envoi…"]) : el("time", {datetime:e.le, texte:" · " + quand(e.le)})]),
          el("p", {classe:"j-bulle", texte:txt(e.texte)})
        ])
      ]);
    }
    return el("li", {classe:"j-entree j-auto"}, [
      el("span", {classe:"j-pastille"}, [icoEntree(e)]),
      el("p", {classe:"j-ligne"}, [
        el("span", {texte:txt(e.texte)}),
        auteur ? el("span", {classe:"j-par"}, [" par ", el("b", {texte:auteur})]) : null,
        el("time", {datetime:e.le, texte:" · " + quand(e.le)})
      ])
    ]);
  }
  function blocJournal(a){
    var l = journalDe(a.num), tout = !!S.journalTout[a.num];
    var caches = tout ? 0 : Math.max(0, l.length - JOURNAL_VISIBLE);
    var k = "journal-" + a.num;
    var zone = el("textarea", {rows:"2", maxlength:String(MAX_NOTE), "data-saisie":k, "aria-label":"Ajouter au journal de l'annonce n°" + a.num,
      placeholder:"Appel, visite, réponse de l'agence…"});
    zone.value = S.brouillons[k] || "";
    var bouton = el("button", {type:"button", classe:"btn btn-accent btn-petit", disabled:!txt(zone.value), onclick:function(){ envoyerCommentaire(a, zone); }}, [ico("envoyer"), el("span", {texte:"Ajouter"})]);
    zone.addEventListener("input", function(){ S.brouillons[k] = zone.value; bouton.disabled = !txt(zone.value); });
    zone.addEventListener("keydown", function(ev){ if (ev.key === "Enter" && (ev.metaKey || ev.ctrlKey)){ ev.preventDefault(); envoyerCommentaire(a, zone); } });
    var champPrenom = el("input", {type:"text", classe:"j-prenom", maxlength:"30", autocomplete:"given-name", "data-saisie":"prenom",
      placeholder:"Prénom (facultatif)", "aria-label":"Prénom (facultatif)"});
    champPrenom.value = prenom();
    champPrenom.addEventListener("input", function(){ S.brouillons.prenom = champPrenom.value; });
    champPrenom.addEventListener("keydown", function(ev){ if (ev.key === "Enter"){ ev.preventDefault(); envoyerCommentaire(a, zone); } });
    return el("section", {classe:"fiche-sec journal"}, [
      el("h3", {classe:"surtitre-sec"}, [ico("historique"), " Journal de suivi"]),
      l.length ? null : el("p", {classe:"j-vide", texte:"Rien pour l'instant. Les changements de statut s'y ajoutent tout seuls."}),
      caches ? el("button", {type:"button", classe:"lien-txt j-plus", onclick:function(){ S.journalTout[a.num] = true; rendre(true); }}, ["Afficher " + pluriel(caches, "entrée plus ancienne", "entrées plus anciennes")]) : null,
      l.length ? el("ol", {classe:"j-fil"}, l.slice(caches).map(entreeJournal)) : null,
      el("div", {classe:"j-saisie"}, [zone, el("div", {classe:"j-saisie-bas"}, [champPrenom, bouton])])
    ]);
  }
  function basculerComparer(num){
    var i = UI.compareIds.indexOf(num);
    if (i >= 0) UI.compareIds.splice(i, 1);
    else if (UI.compareIds.length < MAX_COMPARER) UI.compareIds.push(num);
    sauverUI(); rendre();
  }

  /* ---------- Briques d'affichage ---------- */
  function tags(a){
    var t = [];
    /* Ordre fixe : New › Coup de cœur › Pépite (jamais de Pépite en Autres). */
    if (estNew(a)) t.push(el("span", {classe:"tag tag-new", texte:"New"}));
    if (estCoupDeCoeur(a)) t.push(tagCoupDeCoeur());
    if (a.pepite && a.prio !== AUTRES) t.push(el("span", {classe:"tag tag-pepite", texte:"Pépite"}));
    return t.length ? el("div", {classe:"tags"}, t) : null;
  }
  function tagSuivi(){ return el("span", {classe:"tag tag-contact"}, [ico("suivie"), "Suivi"]); }
  function tagCoupDeCoeur(){ return el("span", {classe:"tag tag-cdc", texte:"Coup de cœur"}); }
  /* Initiales sous le cœur (1re personne fond encre, 2e fond accent). */
  function initiales(a){
    var l = qui(a);
    if (!l.length) return null;
    return el("span", {classe:"initiales", "aria-hidden":"true"}, l.map(function(p){ return el("span", {classe:"ini ini-" + p.rang, texte:p.init}); }));
  }
  function repli(){ return el("div", {classe:"repli"}, [ico("maison"), el("span", {texte:"Sans photo"})]); }
  function image(a, o){
    o = o || {};
    var box = el("div", {classe:"img" + (o.classe ? " " + o.classe : "")});
    var url = lienSur(a.photo);
    if (url){
      var im = el("img", {src:url, alt:"", loading:o.direct ? null : "lazy", decoding:"async", referrerpolicy:"no-referrer"});
      im.addEventListener("error", function(){ im.remove(); box.classList.add("sans-photo"); box.insertBefore(repli(), box.firstChild); });
      box.appendChild(im);
    } else {
      box.classList.add("sans-photo");
      box.appendChild(repli());
    }
    if (o.tags !== false){ var t = tags(a); if (t) box.appendChild(t); }
    if (o.coeur) box.appendChild(coeur(a, "coeur-boite"));
    if (o.partage){ var bp = boutonPartager(a, "coeur partage-boite"); if (bp) box.appendChild(bp); }
    if (o.coeurIndic && estFavori(a)) box.appendChild(el("span", {classe:"coeur-boite indic", "aria-label":aimeePar(a)}, [ico("heart", true), initiales(a)]));
    return box;
  }
  function coeur(a, classe){
    var f = estFavori(a);
    return el("button", {type:"button", classe:"coeur" + (classe ? " " + classe : "") + (f ? " actif" : ""), "aria-haspopup":"dialog",
      "aria-label":"Qui l'aime ? Annonce n°" + a.num + (f ? ", " + aimeePar(a).toLowerCase() : ", personne pour l'instant"), disabled:a.corbeille,
      "aria-busy":enCours(a, "favori") ? "true" : null, onclick:function(e){ e.stopPropagation(); ouvrirQuiAime(a, this); }}, [enCours(a, "favori") ? roue() : ico("heart", f), initiales(a)]);
  }
  /* Œil Suivre / Suivi de la vue liste, à côté du cœur. */
  function oeil(a){
    return el("button", {type:"button", classe:"oeil" + (a.enContact ? " actif" : ""), "aria-pressed":a.enContact ? "true" : "false", disabled:a.corbeille,
      "aria-label":(a.enContact ? "Suivie, retirer du suivi" : "Suivre") + " l'annonce n°" + a.num, title:a.enContact ? "Suivi" : "Suivre",
      "aria-busy":enCours(a, "contact") ? "true" : null, onclick:function(e){ e.stopPropagation(); basculerContact(a); }}, [enCours(a, "contact") ? roue() : ico(a.enContact ? "suivie" : "suivre")]);
  }
  /* ---------- Partager une annonce ---------- */
  /* Lien de fiche SANS la clé d'accès : le message part dans WhatsApp ou un SMS. Ne pas utiliser hashPour(). */
  function lienFiche(num){ return location.origin + location.pathname + "#fiche/" + num; }
  function textePartage(a){
    var l1 = ["Annonce n°" + a.num];
    var lieuP = txt(a.quartier) || txt(a.commune);
    if (lieuP) l1.push(lieuP);
    if (estNb(a.surface)) l1.push(nb(a.surface) + " m²");
    if (estNb(a.prix)) l1.push(euros(a.prix));
    var lignes = [l1.join(" · "), "Fiche : " + lienFiche(a.num)];
    var url = lienSur(a.lien);
    if (url) lignes.push("Annonce : " + url);
    return lignes.join("\n");
  }
  /* Garde-fou : un texte qui contiendrait le paramètre de clé (#cle=, &cle=, ?cle=) n'est jamais partagé.
     Le préfixe évite de bloquer une annonce dont l'adresse contient « article= » ou « vehicle= ». */
  function partageSur(t){ return !/[#&?]cle=/i.test(t); }
  function copierTexte(t){
    if (!navigator.clipboard || !navigator.clipboard.writeText) return Promise.reject(new Error("presse-papier indisponible"));
    return navigator.clipboard.writeText(t);
  }
  function partager(a){
    var t = textePartage(a);
    if (!partageSur(t)){ message("Partage annulé : le lien contiendrait la clé d'accès.", "erreur"); return; }
    function repli(){
      copierTexte(t).then(function(){ message("Copié"); }, function(){ message("Copie impossible : partagez le lien de l'annonce à la main.", "erreur"); });
    }
    if (navigator.share){
      navigator.share({title:"Annonce n°" + a.num, text:t}).catch(function(e){ if (!(e && e.name === "AbortError")) repli(); });
    } else repli();
  }
  function boutonPartager(a, classe){
    if (a.corbeille) return null;
    return el("button", {type:"button", classe:classe, "aria-label":"Partager l'annonce n°" + a.num,
      onclick:function(e){ e.stopPropagation(); partager(a); }}, [ico("partager")]);
  }
  function badgePrio(a){
    if (a.prio === AUTRES) return el("span", {classe:"badge-prio badge-autres"}, [el("span", {"aria-hidden":"true", texte:"📌 "}), nomPrio(AUTRES)]);
    return el("span", {classe:"badge-prio", texte:courtPrio(a.prio)});
  }
  function caseComparer(a){
    var coche = UI.compareIds.indexOf(a.num) >= 0, plein = !coche && UI.compareIds.length >= MAX_COMPARER;
    return el("label", {classe:"case-comparer" + (plein ? " desactive" : ""), onclick:function(e){ e.stopPropagation(); }}, [
      el("input", {type:"checkbox", checked:coche, disabled:plein, onchange:function(){ basculerComparer(a.num); }}),
      el("span", {classe:"case", "aria-hidden":"true"}),
      el("span", {texte:"Comparer"})
    ]);
  }
  function lienAnnonce(a, classe, contenu){
    var url = lienSur(a.lien);
    if (!url) return el("span", {classe:classe + " sans-lien", "aria-disabled":"true"}, ["Pas de lien"]);
    return el("a", {classe:classe, href:url, target:"_blank", rel:"noopener noreferrer", onclick:function(e){ e.stopPropagation(); }}, contenu);
  }
  /* Raccourci vers l'annonce, en bas à droite des cartes (rien si pas de lien). */
  function lienCarte(a){
    var url = lienSur(a.lien);
    return url ? el("a", {classe:"carte-lien", href:url, target:"_blank", rel:"noopener noreferrer", "aria-label":"Voir l'annonce n°" + a.num + " (nouvel onglet)", title:"Voir l'annonce",
      onclick:function(e){ e.stopPropagation(); }}, [ico("externe")]) : null;
  }
  function cliquable(noeud, num){
    noeud.setAttribute("tabindex", "0");
    noeud.setAttribute("role", "link");
    noeud.addEventListener("click", function(e){ if (e.target.closest("button, a, label, input")) return; ouvrirFiche(num); });
    noeud.addEventListener("keydown", function(e){ if ((e.key === "Enter" || e.key === " ") && e.target === noeud){ e.preventDefault(); ouvrirFiche(num); } });
    return noeud;
  }
  /* Drapeau de prix (classes dr-ok, dr-cible, dr-plafond, dr-max). */
  function pastilleDrapeau(a, court){
    var d = drapeauPrix(a);
    return d ? el("span", {classe:"drapeau dr-" + d.niveau, texte:court ? d.court : d.texte}) : null;
  }
  /* Bouton Suivre / Suivi des cartes (même action que dans la fiche). */
  function boutonSuivre(a){
    return el("button", {type:"button", classe:"carte-suivre" + (a.enContact ? " actif" : ""), "aria-pressed":a.enContact ? "true" : "false",
      "aria-busy":enCours(a, "contact") ? "true" : null, onclick:function(e){ e.stopPropagation(); basculerContact(a); }}, [enCours(a, "contact") ? roue() : ico(a.enContact ? "suivie" : "suivre"), el("span", {texte:a.enContact ? "Suivi" : "Suivre"})]);
  }
  /* Ligne « ≈ X k€ frais compris » + drapeau, sous le prix. */
  function ligneFraisCompris(a){
    var fc = fraisCompris(a);
    return fc ? el("div", {classe:"carte-fc"}, [el("span", {texte:"≈ " + kEuros(fc) + " frais compris"}), pastilleDrapeau(a)]) : null;
  }
  /* Ligne des critères : texte, puis pastille DPE calée à droite. */
  function ligneCriteres(a, court){
    return el("div", {classe:"carte-crit"}, [el("span", {texte:criteres(a, court)}), pastilleDpe(a, "carte")]);
  }
  /* 1re ligne du corps : Prio › Suivi (pas de source sur les cartes, elle est dans la fiche). */
  function ligneMeta(a, sansSuivi){
    return el("div", {classe:"carte-meta"}, [
      badgePrio(a),
      a.enContact && !sansSuivi ? tagSuivi() : null
    ]);
  }

  /* ---------- Cartes et lignes ---------- */
  function carte(a, suivi){
    var choisie = S.route.nom === "fiche" && S.route.num === a.num && S.bureau;
    var m2 = prixM2(a);
    var corps = el("div", {classe:"carte-corps"}, [
      ligneMeta(a, true),
      el("div", {classe:"carte-prix"}, [el("span", {texte:estNb(a.prix) ? euros(a.prix) : "Prix non précisé"}), m2 ? el("span", {classe:"m2", texte:nb(m2) + " €/m²"}) : null]),
      ligneFraisCompris(a),
      el("div", {classe:"carte-lieu"}, [el("b", {texte:lieuComplet(a)})]),
      ligneCriteres(a),
      suivi
        ? el("div", {classe:"carte-contact"}, [ico("suivie"), el("span", {texte:"Suivi depuis le " + (dateCourte(a.enContactDepuis) || "?")})])
        : el("div", {classe:"carte-bas"}, [caseComparer(a), el("div", {classe:"carte-bas-droite"}, [boutonLienMort(a), boutonSuivre(a), lienCarte(a)])]),
      suivi ? derniereActivite(a) : null
    ]);
    var art = el("article", {classe:"carte" + (choisie ? " choisie" : "") + (suivi ? " carte-suivi" : ""), "aria-label":lieu(a) + ", " + (estNb(a.prix) ? euros(a.prix) : "prix non précisé")}, [
      el("div", {classe:"carte-haut"}, [image(a, {coeur:true, partage:true}), corps])
    ]);
    if (suivi){
      art.appendChild(el("div", {classe:"carte-actions"}, [
        el("button", {type:"button", classe:"act-retirer", onclick:function(e){ e.stopPropagation(); changerStatut(a, "contact", false, function(){ message("Retirée du suivi : elle reste dans sa Prio"); }); }}, ["Retirer du suivi"]),
        boutonCorbeille(a, "act-corbeille", [ico("trash")]),
        lienAnnonce(a, "act-annonce", [S.bureau ? "Voir l'annonce ↗" : "Annonce ↗"])
      ]));
    }
    return cliquable(art, a.num);
  }
  /* Carte de l'onglet Favoris : pas d'évaluation ni de case Comparer, une ligne « Aimée par… ». */
  function carteFavori(a){
    var m2 = prixM2(a), cdc = estCoupDeCoeur(a);
    var corps = S.bureau
      ? el("div", {classe:"carte-corps"}, [
          el("div", {classe:"carte-meta"}, [badgePrio(a), cdc ? tagCoupDeCoeur() : null]),
          el("div", {classe:"carte-prix", texte:estNb(a.prix) ? euros(a.prix) : "Prix non précisé"}),
          el("div", {classe:"carte-lieu"}, [el("b", {texte:lieu(a)})]),
          ligneCriteres(a, true),
          el("div", {classe:"carte-aimee", texte:aimeePar(a)})
        ])
      : el("div", {classe:"carte-corps"}, [
          ligneMeta(a),
          el("div", {classe:"carte-prix"}, [el("span", {texte:estNb(a.prix) ? euros(a.prix) : "Prix non précisé"}), m2 ? el("span", {classe:"m2", texte:nb(m2) + " €/m²"}) : null]),
          ligneFraisCompris(a),
          el("div", {classe:"carte-lieu"}, [el("b", {texte:lieuComplet(a)})]),
          ligneCriteres(a),
          el("div", {classe:"carte-aimee", texte:aimeePar(a)})
        ]);
    var art = el("article", {classe:"carte carte-fav" + (S.bureau ? " carte-h" : "") + (cdc ? " carte-cdc" : ""), "aria-label":lieu(a) + ", " + (estNb(a.prix) ? euros(a.prix) : "prix non précisé")}, [
      el("div", {classe:"carte-haut"}, [image(a, {coeur:true, partage:!S.bureau, tags:!S.bureau}), corps])
    ]);
    return cliquable(art, a.num);
  }
  /* Carte du Suivi : la dernière entrée du journal, le fil complet est dans la fiche. */
  function derniereActivite(a){
    var l = journalDe(a.num), e = l[l.length - 1];
    if (!e) return null;
    var t = (e.type === "Commentaire" && txt(e.par) ? txt(e.par) + " : " : "") + txt(e.texte);
    return el("div", {classe:"carte-journal"}, [icoEntree(e), el("span", null, [el("time", {datetime:e.le, texte:quand(e.le)}), " · " + tronquer(t, 140)])]);
  }
  function ligneMobile(a){
    var m2 = estNb(a.surface) ? " · " + nb(a.surface) + " m²" : "";
    return cliquable(el("div", {classe:"ligne-annonce"}, [
      el("div", {classe:"la-txt"}, [
        el("div", {classe:"la-haut"}, [el("span", {classe:"la-prix", texte:estNb(a.prix) ? euros(a.prix) : "Prix ?"}), tags(a)]),
        el("div", {classe:"la-lieu"}, [el("b", {texte:lieu(a)}), m2])
      ]),
      oeil(a),
      coeur(a)
    ]), a.num);
  }
  function tableauBureau(liste){
    var corps = el("tbody");
    liste.forEach(function(a){
      var m2 = prixM2(a), choisie = S.route.nom === "fiche" && S.route.num === a.num;
      corps.appendChild(cliquable(el("tr", {classe:choisie ? "choisie" : null}, [
        el("td", {classe:"t-prix", texte:estNb(a.prix) ? euros(a.prix) : "—"}),
        el("td", {classe:"t-gris", texte:m2 ? nb(m2) + " €/m²" : "—"}),
        el("td", {classe:"t-lieu", texte:lieu(a)}),
        el("td", {texte:estNb(a.surface) ? nb(a.surface) + " m²" : "—"}),
        el("td", {texte:estNb(a.chambres) ? String(a.chambres) : "—"}),
        el("td", null, [tags(a)]),
        el("td", {classe:"t-gris", texte:courtPrio(a.prio) + " · " + (sourceAffichee(a) || "—")}),
        el("td", {classe:"t-coeur"}, [oeil(a), coeur(a)])
      ]), a.num));
    });
    return el("div", {classe:"tableau-defil"}, [el("table", {classe:"tableau"}, [
      el("thead", null, [el("tr", null, ["Prix","€/m²","Quartier","Surface","Ch.","Tags","Prio · source","Suivi · Favori"].map(function(t){ return el("th", {scope:"col", texte:t}); }))]),
      corps
    ])]);
  }
  function squelettes(mode){
    var l = [];
    for (var i = 0; i < (mode === "list" ? 6 : 3); i++){
      l.push(mode === "list"
        ? el("div", {classe:"sq-ligne"}, [el("i"), el("i"), el("i")])
        : el("div", {classe:"sq-carte"}, [el("div", {classe:"sq-img"}), el("div", {classe:"sq-corps"}, [el("i"), el("i"), el("i"), el("i")])]));
    }
    return el("div", {classe:"squelettes " + (mode === "list" ? "sq-liste" : "sq-cartes"), "aria-hidden":"true"}, l);
  }

  /* ---------- Barre d'outils, tri ---------- */
  function libelleTri(){ return TRIS.filter(function(t){ return t.id === UI.sort; })[0]; }
  function barreOutils(type, n){
    var t = libelleTri();
    var boutonTri = el("button", {type:"button", classe:"puce puce-tri" + (S.tri ? " ouverte" : ""), "aria-haspopup":"true", "aria-expanded":S.tri ? "true" : "false",
      onclick:function(e){ e.stopPropagation(); S.tri = S.tri ? null : (S.bureau ? "menu" : "feuille"); S.triBrouillon = UI.sort; rendre(); }},
      S.bureau ? [ico("tri"), el("span", {texte:"Tri : " + t.nom}), el("span", {classe:"caret", "aria-hidden":"true", texte:S.tri ? "▴" : "▾"})] : [ico("tri"), el("span", {texte:t.court})]);
    var zoneTri = el("div", {classe:"zone-tri"}, [boutonTri, S.tri === "menu" ? menuTri() : null]);
    var outils = el("div", {classe:"outils"}, [
      S.bureau ? el("span", {classe:"outils-nb", texte:D ? pluriel(n, "annonce") : "Chargement…"}) : null,
      zoneTri,
      /* Mobile : cœur seul pour gagner de la place. */
      el("button", {type:"button", classe:"puce" + (S.bureau ? "" : " puce-ico"), "aria-pressed":UI.favoris ? "true" : "false", "aria-label":"Favoris", title:"Favoris", onclick:function(){ UI.favoris = !UI.favoris; sauverUI(); rendre(); }}, [ico("heart", true), S.bureau ? el("span", {texte:"Favoris"}) : null]),
      type === "prio" ? el("button", {type:"button", classe:"puce", "aria-pressed":UI.nouveau ? "true" : "false", onclick:function(){ UI.nouveau = !UI.nouveau; sauverUI(); rendre(); }}, ["New"]) : null,
      type === "prio" ? el("button", {type:"button", classe:"puce" + (S.bureau ? "" : " puce-ico"), "aria-pressed":UI.sansSuivis ? "true" : "false", "aria-label":"Masquer les annonces suivies", title:"Masquer les annonces suivies", onclick:function(){ UI.sansSuivis = !UI.sansSuivis; sauverUI(); rendre(); }}, [ico("masquer"), S.bureau ? el("span", {texte:"Masquer les suivis"}) : null]) : null,
      el("span", {classe:"espace"}),
      el("div", {classe:"segmente", role:"group", "aria-label":"Affichage"}, [["cards","Cartes","lignes"],["list","Liste","menu"]].map(function(m){
        return el("button", {type:"button", "aria-pressed":UI.viewMode === m[0] ? "true" : "false", "aria-label":m[1],
          onclick:function(){ UI.viewMode = m[0]; sauverUI(); rendre(); }}, S.bureau ? [m[1]] : [ico(m[2])]);
      }))
    ]);
    return outils;
  }
  function optionsTri(choix, surChoix){
    return TRIS.map(function(t){
      return el("button", {type:"button", classe:"opt-tri", role:"menuitemradio", "aria-checked":choix === t.id ? "true" : "false", onclick:function(e){ e.stopPropagation(); surChoix(t.id); }}, [
        el("span", {classe:"radio", "aria-hidden":"true"}),
        el("span", {classe:"opt-txt"}, [el("b", {texte:t.nom}), t.sous ? el("small", {texte:t.sous}) : null])
      ]);
    });
  }
  function menuTri(){
    return el("div", {classe:"menu-tri", role:"menu"}, optionsTri(UI.sort, function(id){ UI.sort = id; S.tri = null; sauverUI(); rendre(); }));
  }
  function feuilleTri(){
    return couche("Trier", [
      el("p", {classe:"surtitre-sec", texte:"Trier par"}),
      el("div", {classe:"liste-tri", role:"menu"}, optionsTri(S.triBrouillon, function(id){ S.triBrouillon = id; rendre(); }))
    ], el("button", {type:"button", classe:"btn btn-accent btn-large", onclick:function(){ UI.sort = S.triBrouillon; S.tri = null; sauverUI(); rendre(); }}, [el("span", {texte:"Appliquer"}), ico("fleche")]),
    function(){ S.tri = null; rendre(); });
  }
  /* Feuille du bas générique (tri, choix pour comparer). */
  function couche(titre, contenu, pied, fermer){
    return el("div", {classe:"couche"}, [
      el("div", {classe:"voile", onclick:fermer}),
      el("div", {classe:"feuille", role:"dialog", "aria-modal":"true", "aria-label":titre}, [
        el("div", {classe:"feuille-tete"}, [el("h2", {texte:titre}), el("button", {type:"button", classe:"btn-ico", "aria-label":"Fermer", onclick:fermer}, [ico("x")])]),
        el("div", {classe:"feuille-corps"}, contenu),
        pied ? el("div", {classe:"feuille-pied"}, [pied]) : null
      ])
    ]);
  }

  /* ---------- Vue liste (Prio, Suivi) ---------- */
  function vueListe(type, n){
    var base = type === "prio" ? parPrio(n) : suivis();
    var liste = trier(filtrer(base, type === "prio"), type === "suivi");
    var panneau = S.bureau && S.route.nom === "fiche" ? panneauFiche() : null;
    var col = el("div", {classe:"col-liste"}, [type === "prio" ? rappelPrio(n) : null, barreOutils(type, liste.length)]);
    if (!D) col.appendChild(squelettes(UI.viewMode));
    else if (type === "prio" && n === AUTRES && !base.length){
      /* Autres vide : un message et un seul lien d'action. */
      col.appendChild(el("div", {classe:"vide-autres"}, [
        el("p", {texte:"Aucune annonce ici. Les liens que vous ajoutez hors de nos secteurs apparaîtront dans cet onglet."}),
        el("button", {type:"button", classe:"btn btn-contour", onclick:function(){ aller({nom:"ajouter"}); }}, [ico("plus"), el("span", {texte:"Ajouter des annonces"})])
      ]));
    }
    else if (!liste.length){
      var filtre = UI.favoris || (type === "prio" && (UI.nouveau || UI.sansSuivis));
      col.appendChild(el("p", {classe:"vide", texte:filtre ? "Aucune annonce ne correspond aux filtres." :
        type === "suivi" ? "Aucune annonce suivie. Utilisez « Suivre » sur une carte ou dans une fiche pour la retrouver ici." : "Aucune annonce en " + nomPrio(n) + " pour l'instant."}));
    }
    else if (UI.viewMode === "list") col.appendChild(S.bureau ? tableauBureau(liste) : el("div", {classe:"lignes"}, liste.map(ligneMobile)));
    else col.appendChild(el("div", {classe:"cartes" + (type === "suivi" ? " cartes-suivi" : "")}, liste.map(function(a){ return carte(a, type === "suivi"); })));
    if (S.bureau && type === "prio" && UI.compareIds.length) col.appendChild(bandeauComparer());
    return el("div", {classe:"vue-liste" + (panneau ? " avec-panneau" : "")}, [col, panneau]);
  }
  /* Rappel de la Prio en tête de liste : zone et plafond indicatif (frais compris), venus de l'onglet Réglages. */
  function rappelPrio(n){
    if (n === AUTRES){
      return el("div", {classe:"tete-autres"}, [
        el("h2", null, [el("span", {"aria-hidden":"true", texte:"📌 "}), "Vos ajouts hors de nos secteurs"]),
        el("p", {texte:"Pas de plafond propre" + (estNb(BUDGET) ? " · repère : budget de " + kEuros(BUDGET) + " frais compris" : "")})
      ]);
    }
    var P = PRIOS[n];
    if (!P || (!txt(P.zone) && !estNb(P.plafond))) return null;
    return el("div", {classe:"rappel-prio"}, [
      el("span", {classe:"badge-prio", texte:"P" + n}),
      el("div", {classe:"rp-txt"}, [
        txt(P.zone) ? el("b", {texte:txt(P.zone)}) : null,
        estNb(P.plafond) ? el("span", {texte:"Plafond indicatif " + kEuros(P.plafond) + " frais compris"}) : null
      ])
    ]);
  }
  function bandeauComparer(){
    var n = UI.compareIds.length;
    return el("div", {classe:"bandeau-comparer-in"}, [
      el("span", {texte:pluriel(n, "annonce sélectionnée", "annonces sélectionnées")}),
      el("button", {type:"button", onclick:function(){ aller({nom:"comparer"}); }}, ["Comparer →"])
    ]);
  }

  /* ---------- Fiche ---------- */
  function listeDuFond(){
    var f = S.fond;
    if (f.nom === "prio") return trier(filtrer(parPrio(f.n), true), false);
    if (f.nom === "suivi") return trier(filtrer(suivis(), false), true);
    if (f.nom === "favoris") return favorisFiltres();
    if (f.nom === "nouveautes") return nouveautesFiltrees(nouveautes());
    return null;
  }
  function ligneCout(lib, val, o){
    o = o || {};
    return el("div", {classe:"cout-ligne" + (o.total ? " total" : "")}, [
      el("div", null, [el("span", {classe:o.dpe ? "lib-dpe" : null}, [lib, o.dpe || null]), o.sous ? el("small", {texte:o.sous}) : null]),
      val === null ? el("span", {classe:"inconnu", texte:o.inconnu || "non précisée"}) : el("b", {texte:val})
    ]);
  }
  function blocCout(a){
    var sec = el("section", {classe:"fiche-sec cout"}, [el("h3", {classe:"surtitre-sec", texte:"Coût"})]);
    if (estNb(a.prix)){
      var notaire = Math.round(a.prix * NOTAIRE / 100) * 100;
      sec.appendChild(ligneCout("Prix affiché", euros(a.prix)));
      sec.appendChild(ligneCout("Frais de notaire estimés", "≈ " + euros(notaire), {sous:"7,5 % · ancien"}));
      sec.appendChild(ligneCout("Prix frais compris", "≈ " + euros(a.prix + notaire), {total:true}));
    } else sec.appendChild(el("p", {classe:"inconnu", texte:"Prix non précisé dans l'annonce."}));
    var en = energieMois(a), tx = taxeMois(a);
    var ch = el("div", {classe:"charges"}, [el("div", {classe:"note-tete"}, [
      el("h4", {classe:"surtitre-sec", texte:"Charges estimées"}),
      a.corbeille ? null : el("button", {type:"button", classe:"btn btn-contour btn-petit btn-corriger", "aria-label":(en && tx !== null ? "Modifier" : "Compléter") + " les charges",
        onclick:function(){ ouvrirDialogue({type:"corriger", num:a.num, charges:true}); }}, [enCours(a, "corriger") ? roue() : null, el("span", {texte:en && tx !== null ? "Modifier" : "Compléter"})])
    ])]);
    if (!en && tx === null) ch.appendChild(el("p", {classe:"inconnu", texte:"Énergie et taxe foncière non précisées."}));
    else {
      ch.appendChild(ligneCout("Énergie", en ? "≈ " + plage(en) + " / mois" : null, {dpe:pastilleDpe(a, "fiche")}));
      ch.appendChild(ligneCout("Taxe foncière", tx !== null ? "≈ " + nb(tx) + " € / mois" : null, tx !== null ? {sous:nb(a.taxeFonciere) + " € / an"} : null));
      if (en && tx !== null) ch.appendChild(ligneCout("Charges connues", "≈ " + plage({lo:en.lo + tx, hi:en.hi + tx}) + " / mois", {total:true, sous:"hors assurance"}));
    }
    sec.appendChild(ch);
    return sec;
  }
  function puces(a){
    var p = [];
    function puce(val, inconnu){ p.push(el("span", {classe:"chip" + (val ? "" : " inconnu"), texte:val || inconnu})); }
    puce(estNb(a.surface) ? nb(a.surface) + " m²" : null, "Surface non précisée");
    puce(estNb(a.pieces) ? pluriel(a.pieces, "pièce") : null, "Pièces non précisées");
    puce(estNb(a.chambres) ? pluriel(a.chambres, "chambre") : null, "Chambres non précisées");
    puce(estNb(a.terrain) ? "Jardin " + nb(a.terrain) + " m²" : null, "Jardin non précisé");
    if (dpe(a)) p.push(el("span", {classe:"chip chip-dpe"}, [pastilleDpe(a, "fiche"), "DPE"])); else puce(null, "DPE non précisé");
    if (a.garage === true) puce("Garage"); else if (a.garage === false) puce("Sans garage");
    puce(etatNorm(a), "État non précisé");
    return el("div", {classe:"chips"}, p);
  }
  /* Fiche que la veille n'a pas pu ouvrir (Leboncoin, Bien'ici…) : lien présent, « Lien vérifié le » vide. */
  function lienNonVerifie(a){ return !!lienSur(a.lien) && !a.lienVerifieLe; }
  /* « Lien vérifié le JJ/MM », « · à revérifier » au-delà de 21 jours (annonces affichées seulement). */
  function lienVerifie(a){
    var d = date(a.lienVerifieLe);
    if (a.corbeille || !d || !lienSur(a.lien)) return null;
    var vieux = Date.now() - d.getTime() > LIEN_A_REVERIFIER * JOUR;
    return el("span", {classe:"lien-verifie", texte:"Lien vérifié le " + jjmm(a.lienVerifieLe) + (vieux ? " · à revérifier" : "")});
  }
  /* Bandeau d'une annonce retirée par la veille : « Plus disponible · Sous compromis · le 05/10 ». */
  function bandeauRetrait(a, rv){
    return el("div", {classe:"fiche-retrait"}, [
      el("p", {classe:"fr-titre"}, [el("span", {classe:"tag tag-retrait", texte:"Plus disponible"}), el("b", {texte:rv.motif + " · le " + (jjmm(a.corbeilleLe || a.statutLe) || "?")})]),
      rv.perdu ? el("p", {classe:"fr-perdu", texte:majuscule(rv.perdu)}) : null
    ]);
  }
  function anciennete(a){
    var d = date(a.repereeLe); if (!d) return null;
    var j = Math.floor((Date.now() - d.getTime()) / JOUR);
    return j <= 0 ? "repérée aujourd'hui" : j === 1 ? "repérée hier" : "repérée il y a " + j + " j";
  }
  function contenuFiche(a){
    var m2 = prixM2(a), s = adequation(a), fc = fraisCompris(a);
    var plus = Array.isArray(a.atouts) ? a.atouts : [], moins = Array.isArray(a.vigilance) ? a.vigilance : [];
    var ecarts = (Array.isArray(a.vigilanceCriteres) ? a.vigilanceCriteres : []).map(txt).filter(Boolean);
    var meta = ["n°" + a.num, sourceAffichee(a), anciennete(a)].filter(Boolean).join(" · ");
    var rv = retraitVeille(a);
    return el("div", {classe:"fiche"}, [
      image(a, {classe:"fiche-img", direct:true}),
      el("div", {classe:"fiche-in"}, [
        rv ? bandeauRetrait(a, rv) : null,
        el("div", {classe:"fiche-meta"}, [badgePrio(a), el("span", {texte:meta}), lienNonVerifie(a) ? el("span", {classe:"tag tag-nonverif", texte:"Lien non vérifié"}) : lienVerifie(a)]),
        a.corbeille && !rv ? el("p", {classe:"fiche-etat-suivi", texte:"Dans la corbeille depuis le " + (dateCourte(a.corbeilleLe || a.statutLe) || "?") + (txt(a.raisonCorbeille) ? " : " + txt(a.raisonCorbeille) : "")}) : null,
        a.enContact ? el("p", {classe:"fiche-etat-suivi"}, [ico("suivie"), " Suivi depuis le " + (dateCourte(a.enContactDepuis) || "?")]) : null,
        el("div", {classe:"fiche-prix"}, [el("span", {classe:"prix", texte:estNb(a.prix) ? euros(a.prix) : "Prix non précisé"}), m2 ? el("span", {classe:"m2", texte:nb(m2) + " €/m²"}) : null]),
        fc ? el("div", {classe:"fiche-fc"}, [el("b", {texte:"≈ " + kEuros(fc) + " frais compris"}), pastilleDrapeau(a)]) : null,
        fc && aidePrix(a) ? el("p", {classe:"fiche-aide-prix", texte:aidePrix(a)}) : null,
        el("div", {classe:"fiche-lieu"}, [el("h2", {texte:lieuComplet(a)}), txt(a.titre) ? el("p", {texte:txt(a.titre)}) : null]),
        ecarts.length ? el("div", {classe:"hors-criteres"}, [
          el("p", {classe:"hc-titre", texte:"Hors de nos critères · " + pluriel(ecarts.length, "écart")}),
          el("ul", {classe:"hc-liste"}, ecarts.map(function(t){ return el("li", {texte:t}); }))
        ]) : null,
        el("div", {classe:"encart-adequation"}, [ico("cible"), el("div", null, [
          enCours(a, "corriger") ? el("b", {classe:"adeq-calcul"}, [roue(), "Recalcul de l'adéquation…"]) : el("b", {texte:s !== null ? "Adéquation " + s + " / 100" : "Adéquation non notée"}),
          a.pepite ? el("small", {texte:"Pépite"}) : null
        ])]),
        txt(a.resume) ? el("p", {classe:"fiche-resume", texte:txt(a.resume)}) : null,
        puces(a)
      ]),
      S.fond.nom === "suivi" && !a.corbeille ? blocJournal(a) : null,
      a.corbeille ? null : blocNote(a),
      blocCout(a),
      (plus.length || moins.length || ecarts.length) ? el("div", {classe:"fiche-points"}, [
        plus.length ? el("section", {classe:"fiche-sec atouts"}, [el("h3", {classe:"surtitre-sec", texte:"Atouts"}), el("ul", null, plus.map(function(p){ return el("li", null, [ico("check"), el("span", {texte:txt(p)})]); }))]) : null,
        (moins.length || ecarts.length) ? el("section", {classe:"fiche-sec vigilance"}, [el("h3", {classe:"surtitre-sec"}, [ico("alerte"), " Points de vigilance"]),
          /* Les écarts à nos critères en tête, en gras, puis un filet, puis les autres points. */
          ecarts.length ? el("ul", {classe:"vig-ecarts"}, ecarts.map(function(p){ return el("li", null, [ico("alerte"), el("span", {texte:p})]); })) : null,
          moins.length ? el("ul", {classe:ecarts.length ? "vig-autres" : null}, moins.map(function(p){ return el("li", null, [ico("alerte"), el("span", {texte:txt(p)})]); })) : null]) : null
      ]) : null
    ]);
  }
  function actionsFiche(a){
    var dansComp = UI.compareIds.indexOf(a.num) >= 0, plein = !dansComp && UI.compareIds.length >= MAX_COMPARER;
    if (a.corbeille){
      return el("div", {classe:"fiche-actions"}, [
        el("button", {type:"button", classe:"act act-large", onclick:function(){ restaurer(a); }}, [el("span", {texte:"Restaurer"})]),
        lienAnnonce(a, "act-cta", [el("span", {texte:S.bureau ? "Voir l'annonce" : "Annonce"}), ico("externe")])
      ]);
    }
    return el("div", {classe:"fiche-actions"}, [
      el("button", {type:"button", classe:"act act-favori" + (estFavori(a) ? " favori-actif" : ""), "aria-haspopup":"dialog", "aria-label":"Qui l'aime ?" + (estFavori(a) ? " " + aimeePar(a) : ""),
        onclick:function(){ ouvrirQuiAime(a, this); }}, [el("span", {classe:"act-coeur"}, [enCours(a, "favori") ? roue() : ico("heart", estFavori(a)), initiales(a)]), el("span", {texte:"Favori"})]),
      el("button", {type:"button", classe:"act" + (a.enContact ? " actif" : ""), "aria-pressed":a.enContact ? "true" : "false", onclick:function(){ basculerContact(a); }}, [enCours(a, "contact") ? roue() : ico(a.enContact ? "suivie" : "suivre"), el("span", {texte:a.enContact ? "Suivi" : "Suivre"})]),
      el("button", {type:"button", classe:"act" + (dansComp ? " actif" : ""), "aria-pressed":dansComp ? "true" : "false", disabled:plein, title:plein ? "3 annonces au plus" : null, onclick:function(){ basculerComparer(a.num); }}, [ico("colonnes"), el("span", {texte:"Comparer"})]),
      boutonCorbeille(a, "act", [ico("trash"), el("span", {texte:"Corbeille"})]),
      lienAnnonce(a, "act-cta", [el("span", {texte:S.bureau ? "Voir l'annonce" : "Annonce"}), ico("externe")])
    ]);
  }
  /* Fiche sans annonce : lien partagé vers une annonce supprimée ou masquée, appareil sans clé, ou chargement. */
  function ficheAbsente(){
    if (!MODE_TEST && !S.cle) return el("div", {classe:"fiche-absente"}, [
      el("h2", {texte:"Lien privé nécessaire"}),
      el("p", {texte:"Ouvrez une première fois le site avec votre lien privé reçu par mail, puis rouvrez cette fiche."})]);
    if (!D && S.echec) return el("div", {classe:"fiche-absente"}, [
      el("h2", {texte:"Tableau injoignable"}),
      el("p", {classe:"gris", texte:"Raison : " + (S.erreurTexte || "inconnue")}),
      el("button", {type:"button", classe:"btn btn-accent", onclick:function(){ charger(true); }}, ["Réessayer"])
    ]);
    if (!D || (S.chargement && !trouver(S.route.num))) return el("p", {classe:"vide", texte:"Chargement…"});
    return el("div", {classe:"fiche-absente"}, [
      el("h2", {texte:"Annonce introuvable"}),
      el("p", {texte:"L'annonce n°" + S.route.num + " n'est plus dans le tableau ou a été masquée par la veille."}),
      el("button", {type:"button", classe:"btn btn-accent", onclick:function(){ S.fond = {nom:"accueil"}; aller({nom:"accueil"}, true); }}, ["Retour à l'accueil"])
    ]);
  }
  function panneauFiche(){
    var a = trouver(S.route.num);
    var liste = listeDuFond(), i = a && liste ? liste.indexOf(a) : -1;
    return el("aside", {classe:"panneau-fiche", "aria-label":"Fiche de l'annonce"}, [
      el("div", {classe:"panneau-tete"}, [
        el("span", {texte:"Fiche" + (i >= 0 ? " · " + (i + 1) + " / " + liste.length : a ? " · n°" + a.num : "")}),
        el("div", {classe:"panneau-btns"}, [
          a ? boutonPartager(a, "btn-ico") : null,
          el("button", {type:"button", classe:"btn-ico", "aria-label":"Fermer la fiche", onclick:fermerFiche}, [ico("x")])
        ])
      ]),
      el("div", {classe:"panneau-defil", "data-garde":"fiche-" + S.route.num}, [a ? contenuFiche(a) : ficheAbsente()]),
      a ? actionsFiche(a) : null
    ]);
  }
  /* Fiche mobile en plein écran : Partager et Fermer restent en haut pendant le défilement. */
  function feuilleFiche(){
    var a = trouver(S.route.num);
    var tete = el("div", {classe:"feuille-fiche-tete"}, [
      a ? boutonPartager(a, "btn-ico btn-partage") : null,
      el("button", {type:"button", classe:"btn-ico", "aria-label":"Fermer la fiche", onclick:fermerFiche}, [ico("x")])
    ]);
    var feuille = el("div", {classe:"feuille-fiche", role:"dialog", "aria-modal":"true", "aria-label":a ? "Annonce n°" + a.num : "Annonce"}, [
      tete,
      el("div", {classe:"feuille-fiche-defil", "data-garde":"fiche-" + S.route.num}, [a ? contenuFiche(a) : ficheAbsente()]),
      a ? actionsFiche(a) : null
    ]);
    return el("div", {classe:"couche couche-fiche"}, [el("div", {classe:"voile", onclick:fermerFiche}), feuille]);
  }
  /* ---------- Favoris ---------- */
  function personneDuFiltre(f){ return PERSONNES.filter(function(p){ return p.id === f; })[0] || null; }
  function favorisFiltres(){
    var l = favoris(), f = UI.favFiltre, p = personneDuFiltre(f);
    if (f === "cdc") return l.filter(estCoupDeCoeur);
    if (p) return l.filter(function(a){ return aime(a, p); });
    /* « Tous » : coups de cœur, puis chaque personne seule, dans l'ordre du tableau. */
    return l.filter(estCoupDeCoeur).concat.apply(l.filter(estCoupDeCoeur), PERSONNES.map(function(x){ return l.filter(function(a){ return seul(a, x); }); }));
  }
  function filtresFavoris(){
    var l = favoris();
    var defs = [{id:"tous", n:l.length, contenu:[el("span", {texte:"Tous"})], lib:"Tous"}];
    if (PERSONNES.length > 1) defs.push({id:"cdc", n:l.filter(estCoupDeCoeur).length,
      contenu:[el("span", {classe:"deux-coeurs", "aria-hidden":"true"}, [ico("heart", true), ico("heart", true)]), el("span", {texte:PERSONNES.map(function(p){ return p.init; }).join(" & ")})],
      lib:"Coups de cœur, " + PERSONNES.map(function(p){ return p.nom; }).join(" et ")});
    PERSONNES.forEach(function(p){
      defs.push({id:p.id, n:l.filter(function(a){ return aime(a, p); }).length, contenu:[el("span", {classe:"pastille pastille-" + p.rang, "aria-hidden":"true", texte:p.init})], lib:"Favoris de " + p.nom});
    });
    return el("div", {classe:"filtres-fav", role:"group", "aria-label":"Filtrer les favoris"}, [
      S.bureau ? el("span", {classe:"outils-nb", texte:D ? pluriel(l.length, "favori") : "Chargement…"}) : null
    ].concat(defs.map(function(d){
      return el("button", {type:"button", classe:"puce puce-fav", "aria-pressed":UI.favFiltre === d.id ? "true" : "false", "aria-label":d.lib + " : " + d.n,
        onclick:function(){ UI.favFiltre = d.id; sauverUI(); rendre(); }}, d.contenu.concat([el("small", {texte:String(d.n)})]));
    })));
  }
  function sectionFavoris(titre, liste, classe){
    if (!liste.length) return null;
    return el("section", {classe:"sec-fav" + (classe ? " " + classe : "")}, [
      el("div", {classe:"sec-fav-tete"}, [el("h2", null, titre), el("span", {classe:"gris", texte:String(liste.length)})]),
      el("div", {classe:"cartes cartes-fav"}, liste.map(carteFavori))
    ]);
  }
  function vueFavoris(){
    var box = el("div", {classe:"favoris"}, [filtresFavoris()]);
    if (!D){ box.appendChild(squelettes("cards")); return box; }
    var tous = favoris(), f = UI.favFiltre;
    if (f !== "tous" && f !== "cdc" && !personneDuFiltre(f)) f = UI.favFiltre = "tous";
    if (!tous.length){ box.appendChild(el("p", {classe:"vide", texte:"Pas encore de favori. Touchez le cœur d'une annonce pour dire qui l'aime."})); return box; }
    if (f === "tous"){
      var cdc = tous.filter(estCoupDeCoeur), seules = PERSONNES.map(function(p){ return tous.filter(function(a){ return seul(a, p); }); });
      /* Une section vide n'est pas affichée (sectionFavoris renvoie null). */
      /* Ordinateur : les favoris d'une seule personne regroupés sous « Prénom 1 · Prénom 2 ». */
      var secs = [sectionFavoris([ico("heart", true), " Coups de cœur"], cdc, "sec-cdc")].concat(S.bureau
        ? [sectionFavoris([PERSONNES.map(function(p){ return p.nom; }).join(" · ")], [].concat.apply([], seules))]
        : PERSONNES.map(function(p, i){ return sectionFavoris([p.nom], seules[i]); }));
      secs.forEach(function(x){ if (x) box.appendChild(x); });
      return box;
    }
    var liste = favorisFiltres();
    if (!liste.length){
      box.appendChild(el("p", {classe:"vide", texte:f === "cdc" ? "Pas encore d'annonce qui vous plaise à tous les deux." : "Aucun favori de " + personneDuFiltre(f).nom + " pour l'instant."}));
      return box;
    }
    box.appendChild(el("div", {classe:"cartes cartes-fav"}, liste.map(carteFavori)));
    return box;
  }

  /* ---------- Nouveautés ---------- */
  /* Ligne compacte : vignette, prix et drapeau, lieu, critères ; à droite la Prio et les marques utiles.
     o.actions : œil et cœur (page Nouveautés) ; o.repere : point « pas encore vue ». */
  function ligneNouveaute(a, o){
    o = o || {};
    var ecarts = Array.isArray(a.vigilanceCriteres) && a.vigilanceCriteres.length > 0;
    var marques = [
      badgePrio(a),
      a.pepite && a.prio !== AUTRES ? el("span", {classe:"tag tag-pepite", texte:"Pépite"}) : null,
      a.ajoutManuel ? el("span", {classe:"tag tag-ajout", texte:"Notre ajout"}) : null,
      ecarts ? el("span", {classe:"tag tag-ecart", texte:"Hors critères"}) : null,
      estCoupDeCoeur(a) ? tagCoupDeCoeur() : null
    ];
    var etiquette = "n°" + a.num + ", " + lieu(a) + ", " + (estNb(a.prix) ? euros(a.prix) : "prix non précisé") + (o.repere ? ", pas encore vue" : "");
    return cliquable(el("div", {classe:"ligne-nv" + (o.repere ? " non-vue" : ""), "aria-label":etiquette}, [
      el("div", {classe:"nv-vignette"}, [image(a, {tags:false}), o.repere ? el("span", {classe:"point-nv", "aria-hidden":"true"}) : null]),
      el("div", {classe:"nv-txt"}, [
        el("div", {classe:"nv-haut"}, [el("span", {classe:"la-prix", texte:estNb(a.prix) ? euros(a.prix) : "Prix ?"}), pastilleDrapeau(a, true)]),
        el("div", {classe:"nv-lieu"}, [el("b", {texte:lieuComplet(a)})]),
        el("div", {classe:"nv-crit"}, [el("span", {texte:criteres(a, true)}), pastilleDpe(a, "carte")]),
        el("div", {classe:"nv-marques"}, marques)
      ]),
      o.actions ? el("div", {classe:"nv-actions"}, [oeil(a), coeur(a)]) : null
    ]), a.num);
  }
  function nouveautesFiltrees(l){
    if (UI.nvFiltre === "ajouts") l = l.filter(function(a){ return a.ajoutManuel; });
    else if (UI.nvFiltre === "pepites") l = l.filter(function(a){ return a.pepite && a.prio !== AUTRES; });
    if (UI.sansSuivis) l = l.filter(function(a){ return !a.enContact; });
    return l;
  }
  function filtresNouveautes(tous){
    var defs = [
      {id:"toutes", lib:"Toutes", n:tous.length},
      {id:"ajouts", lib:"Nos ajouts", n:tous.filter(function(a){ return a.ajoutManuel; }).length},
      {id:"pepites", lib:"Pépites", n:tous.filter(function(a){ return a.pepite && a.prio !== AUTRES; }).length}
    ];
    return el("div", {classe:"filtres-fav filtres-nv", role:"group", "aria-label":"Filtrer les nouveautés"}, defs.map(function(d){
      return el("button", {type:"button", classe:"puce puce-fav", "aria-pressed":UI.nvFiltre === d.id ? "true" : "false", "aria-label":d.lib + " : " + d.n,
        onclick:function(){ UI.nvFiltre = d.id; sauverUI(); rendre(); }}, [el("span", {texte:d.lib}), el("small", {texte:String(d.n)})]);
    }).concat([
      el("button", {type:"button", classe:"puce" + (S.bureau ? "" : " puce-ico"), "aria-pressed":UI.sansSuivis ? "true" : "false", "aria-label":"Masquer les annonces suivies", title:"Masquer les annonces suivies",
        onclick:function(){ UI.sansSuivis = !UI.sansSuivis; sauverUI(); rendre(); }}, [ico("masquer"), S.bureau ? el("span", {texte:"Masquer les suivis"}) : null])
    ]));
  }
  /* Jour de « Repérée le » à Paris : « Aujourd'hui », « Hier », « Mardi 13 octobre ». */
  function cleJour(iso){ return fmtDate(iso, {year:"numeric", month:"2-digit", day:"2-digit"}); }
  function libelleJour(iso){
    var k = cleJour(iso);
    if (!k) return "Date inconnue";
    if (k === cleJour(new Date().toISOString())) return "Aujourd'hui";
    if (k === cleJour(new Date(Date.now() - JOUR).toISOString())) return "Hier";
    return majuscule(fmtDate(iso, {weekday:"long", day:"numeric", month:"long"}));
  }
  function vueNouveautes(){
    var box = el("div", {classe:"nouveautes"});
    if (!D){ box.appendChild(squelettes("list")); return box; }
    var tous = nouveautes();
    /* Les annonces pas encore vues gardent leur repère pendant la visite, puis comptent comme vues. */
    var nv = nonVues();
    S.nvRepere = S.nvRepere || {};
    nv.forEach(function(a){ S.nvRepere[a.num] = true; });
    marquerVues(nv.map(function(a){ return a.num; }));
    box.appendChild(filtresNouveautes(tous));
    var nRep = tous.filter(function(a){ return S.nvRepere[a.num]; }).length;
    box.appendChild(el("p", {classe:"nv-intro"}, [
      nRep ? el("span", {classe:"nv-depuis"}, [el("span", {classe:"point-nv", "aria-hidden":"true"}), pluriel(nRep, "nouvelle", "nouvelles") + " depuis votre dernière visite"]) : null,
      el("span", {classe:"gris", texte:"Repérées ou ajoutées depuis moins de 7 jours, toutes Prio et Autres."})
    ]));
    var liste = nouveautesFiltrees(tous);
    if (!tous.length){ box.appendChild(el("p", {classe:"vide", texte:"Aucune nouvelle annonce ces 7 derniers jours."})); return box; }
    if (!liste.length){ box.appendChild(el("p", {classe:"vide", texte:"Aucune nouveauté ne correspond aux filtres."})); return box; }
    var groupes = [], parJour = {};
    liste.forEach(function(a){
      var k = cleJour(a.repereeLe) || "?";
      if (!parJour[k]){ parJour[k] = {lib:libelleJour(a.repereeLe), l:[]}; groupes.push(parJour[k]); }
      parJour[k].l.push(a);
    });
    groupes.forEach(function(g){
      box.appendChild(el("section", {classe:"nv-jour"}, [
        el("div", {classe:"sec-fav-tete"}, [el("h2", {texte:g.lib}), el("span", {classe:"gris", texte:String(g.l.length)})]),
        el("div", {classe:"lignes lignes-nv"}, g.l.map(function(a){ return ligneNouveaute(a, {actions:true, repere:!!S.nvRepere[a.num]}); }))
      ]));
    });
    return box;
  }

  /* ---------- Accueil ---------- */
  function surtitreVeille(){
    var d = D && D.rapport ? D.rapport.derniereVeille : null;
    return d ? jourCourt(d) + " · dernière veille " + heure(d) : "Veille immobilière";
  }
  function cartePepite(a){
    return cliquable(el("article", {classe:"carte-pepite", "aria-label":lieu(a)}, [
      image(a, {coeurIndic:true}),
      el("div", {classe:"cp-corps"}, [
        el("div", {classe:"cp-prix"}, [el("span", {texte:estNb(a.prix) ? euros(a.prix) : "Prix ?"}), el("b", {texte:courtPrio(a.prio)})]),
        el("div", {classe:"cp-lieu", texte:lieuComplet(a)}),
        el("div", {classe:"cp-crit"}, [el("span", {texte:criteres(a, true)}), pastilleDpe(a, "carte")])
      ])
    ]), a.num);
  }
  /* Accueil : les 3 nouveautés les plus récentes, puis un lien vers toutes. */
  var NV_ACCUEIL = 3;
  function blocNouveautesAccueil(){
    var tous = D ? nouveautes() : [], nv = D ? nonVues() : [], vu = {};
    nv.forEach(function(a){ vu[a.num] = true; });
    var tete = el("div", {classe:"sec-tete"}, [
      el("h2", {classe:"surtitre-sec", texte:"Nouveautés" + (D ? " · " + tous.length : "")}),
      nv.length ? el("span", {classe:"nv-depuis"}, [el("span", {classe:"point-nv", "aria-hidden":"true"}), nv.length + " pas encore " + (nv.length > 1 ? "vues" : "vue")]) : null
    ]);
    var sec = el("section", {classe:"bande sec-nouveautes"}, [tete]);
    if (!D) sec.appendChild(squelettes("list"));
    else if (!tous.length) sec.appendChild(el("p", {classe:"vide", texte:"Aucune nouvelle annonce ces 7 derniers jours."}));
    else {
      sec.appendChild(el("div", {classe:"lignes lignes-nv"}, tous.slice(0, NV_ACCUEIL).map(function(a){ return ligneNouveaute(a, {repere:!!vu[a.num]}); })));
      sec.appendChild(el("button", {type:"button", classe:"btn btn-contour btn-large nv-tout", onclick:function(){ aller({nom:"nouveautes"}); }}, [
        el("span", {texte:tous.length > NV_ACCUEIL ? "Voir les " + tous.length + " nouveautés" : "Voir les nouveautés"}), ico("fleche")
      ]));
    }
    return sec;
  }
  function vueAccueil(){
    var p = el("div", {classe:"accueil"});
    /* Pépites encore New seulement (les pépites favorites sont dans Favoris). */
    var pep = enLice().filter(function(a){ return a.pepite && a.prio !== AUTRES && estNew(a); }).sort(function(x, y){ return comparerNb(x.score, y.score, true) || x.num - y.num; });
    var indic = el("span", {classe:"indic-carrousel", "aria-hidden":"true", texte:pep.length > 1 && !S.bureau ? "1 / " + pep.length : ""});
    var tete = el("div", {classe:"sec-tete"}, [el("h2", {classe:"surtitre-sec", texte:"Pépites du moment"}), S.bureau ? el("span", {classe:"gris", texte:majuscule(surtitreVeille())}) : indic]);
    var sec = el("section", {classe:"sec-pepites"}, [tete]);
    if (!D) sec.appendChild(squelettes("cards"));
    else if (!pep.length) sec.appendChild(el("p", {classe:"vide", texte:"Pas de nouvelle pépite cette semaine."}));
    else {
      var piste = el("div", {classe:"carrousel", "data-garde":"carrousel"}, pep.map(cartePepite));
      piste.addEventListener("scroll", function(){
        var c = piste.firstChild; if (!c) return;
        var i = Math.round(piste.scrollLeft / (c.getBoundingClientRect().width + 12));
        indic.textContent = Math.min(pep.length, i + 1) + " / " + pep.length;
      }, {passive:true});
      sec.appendChild(piste);
      if (S.bureau && pep.length > 3){
        sec.appendChild(el("div", {classe:"fleches"}, [
          el("button", {type:"button", classe:"btn-ico", "aria-label":"Pépites précédentes", onclick:function(){ piste.scrollBy({left:-piste.clientWidth, behavior:"smooth"}); }}, [ico("gauche")]),
          el("button", {type:"button", classe:"btn-ico", "aria-label":"Pépites suivantes", onclick:function(){ piste.scrollBy({left:piste.clientWidth, behavior:"smooth"}); }}, [ico("fleche")])
        ]));
      }
    }
    p.appendChild(sec);
    p.appendChild(blocNouveautesAccueil());

    /* Dernière veille : les 3 stats et le résumé repliable (fermé par défaut, état gardé sur l'appareil). */
    var R = (D && D.rapport) || {}, st = R.stats || {};
    var stats = [["lues","annonces lues"],["retenues","retenues"],["doublons","doublons écartés"]].map(function(s){
      return el("div", {classe:"stat"}, [el("b", {texte:estNb(st[s[0]]) ? nb(st[s[0]]) : "—"}), el("span", {texte:s[1]})]);
    });
    var paras = (Array.isArray(R.paragraphes) ? R.paragraphes : []).map(txt).filter(Boolean);
    var ouvert = UI.resumeOuvert && paras.length > 0;
    var premiere = paras.length ? (paras[0].match(/^.*?[.!?](?=\s|$)/) || [paras[0]])[0] : (D ? "Pas de résumé pour cette veille." : "…");
    function basculerResume(){ UI.resumeOuvert = !UI.resumeOuvert; sauverUI(); rendre(); }
    var resume = el("div", {classe:"resume-veille" + (ouvert ? " ouvert" : "")}, S.bureau
      ? [
          el("div", {classe:"rv-tete"}, [
            el("b", {texte:"Résumé de la veille"}),
            paras.length ? el("button", {type:"button", classe:"rv-bascule", "aria-expanded":ouvert ? "true" : "false", "aria-controls":"rv-texte", onclick:basculerResume},
              [ouvert ? "Replier" : "Lire", el("span", {classe:"chevron" + (ouvert ? " haut" : "")}, [ico("chevron")])]) : null
          ]),
          el("div", {classe:"rv-texte", id:"rv-texte"}, ouvert ? paras.map(function(t){ return el("p", {texte:t}); }) : [el("p", {classe:"rv-apercu", texte:paras.join(" ") || premiere})])
        ]
      : [
          el("button", {type:"button", classe:"rv-bascule rv-ligne", "aria-expanded":ouvert ? "true" : "false", "aria-controls":"rv-texte", disabled:!paras.length, onclick:basculerResume}, [
            el("span", {classe:"rv-txt"}, [el("b", {texte:"Résumé de la veille"}), ouvert ? null : el("span", {classe:"rv-apercu", texte:premiere})]),
            el("span", {classe:"chevron" + (ouvert ? " haut" : "")}, [ico("chevron")])
          ]),
          ouvert ? el("div", {classe:"rv-texte", id:"rv-texte"}, paras.map(function(t){ return el("p", {texte:t}); })) : null
        ]);
    p.appendChild(el("section", {classe:"bande bande-veille"}, [
      el("div", {classe:"sec-tete"}, [el("h2", {classe:"surtitre-sec", texte:"Dernière veille"})]),
      el("div", {classe:"carte-veille"}, [el("div", {classe:"stats"}, stats), resume])
    ]));
    p.appendChild(el("section", {classe:"bande bloc-prios"}, [
      el("h2", {classe:"surtitre-sec", texte:"Par prio"}),
      el("div", {classe:"grille-prios"}, [1,2,3,4].map(function(n){
        var P = PRIOS[n] || {};
        return el("button", {type:"button", classe:"cellule-prio", onclick:function(){ aller({nom:"prio", n:n}); }}, [
          el("span", {classe:"cp-n", texte:"P" + n}),
          el("b", {texte:D ? String(parPrio(n).length) : "—"}),
          el("span", {classe:"cp-txt"}, [
            P.zone ? el("small", {classe:"cp-zone", texte:P.zone}) : null,
            estNb(P.plafond) ? el("small", {texte:"plafond " + kEuros(P.plafond)}) : null
          ])
        ]);
      }).concat([
        /* Autres : ligne fine pleine largeur (mobile), 5e colonne plus étroite (ordinateur). */
        el("button", {type:"button", classe:"cellule-prio cellule-autres", onclick:function(){ aller({nom:"prio", n:AUTRES}); }}, [
          el("span", {classe:"cp-n badge-autres"}, [el("span", {"aria-hidden":"true", texte:"📌 "}), nomPrio(AUTRES)]),
          el("b", {texte:D ? String(parPrio(AUTRES).length) : "—"}),
          el("span", {classe:"cp-txt"}, [el("small", {texte:"Vos ajouts hors secteurs"}), S.bureau ? null : el("small", {texte:"sans plafond propre"})])
        ])
      ]))
    ]));
    p.appendChild(el("section", {classe:"bande bloc-criteres"}, [
      el("h2", {classe:"surtitre-sec", texte:"Nos critères"}),
      el("div", {classe:"chips"}, CRITERES.map(function(c){ return el("span", {classe:"chip", texte:c}); }))
    ]));
    return p;
  }

  /* ---------- Comparer ---------- */
  var LIGNES_COMPARER = [
    {lib:"Prix", v:function(a){ return estNb(a.prix) ? a.prix : null; }, f:euros, best:"min"},
    {lib:"Frais compris", v:fraisCompris, f:function(v){ return "≈ " + kEuros(v); }, best:"min"},
    {lib:"€/m²", v:prixM2, f:nb, best:"min"},
    {lib:"Surface", v:function(a){ return estNb(a.surface) ? a.surface : null; }, f:function(v){ return nb(v) + " m²"; }, best:"max"},
    {lib:"Chambres", v:function(a){ return estNb(a.chambres) ? a.chambres : null; }, f:String, best:"max"},
    {lib:"Pièces", v:function(a){ return estNb(a.pieces) ? a.pieces : null; }, f:String},
    {lib:"Jardin", v:function(a){ return estNb(a.terrain) ? a.terrain : null; }, f:function(v){ return nb(v) + " m²"; }},
    {lib:"DPE", v:dpe, f:String, best:"dpe", noeud:function(v, a){ return pastilleDpe(a, "comp"); }},
    {lib:"Énergie / mois", v:energieMois, f:function(v){ return "≈ " + plage(v); }, best:"energie"},
    {lib:"Taxe fonc. / mois", v:taxeMois, f:function(v){ return "≈ " + nb(v) + " €"; }, best:"min"},
    {lib:"Garage", v:function(a){ return a.garage === true ? "Oui" : a.garage === false ? "Non" : null; }, f:String, best:"oui"},
    {lib:"État", v:etatNorm, f:String},
    {lib:"Adéquation", v:adequation, f:function(v){ return v + " / 100"; }, best:"max"},
    {lib:"Prix vs plafond", v:drapeau, f:String, noeud:function(v, a){ return pastilleDrapeau(a, true); }},
    {lib:"Prio", v:function(a){ return a.prio ? courtPrio(a.prio) : null; }, f:String},
    {lib:"Source", v:function(a){ var s = sourceAffichee(a); return s ? s + (lienNonVerifie(a) ? " · lien non vérifié" : "") : null; }, f:String}
  ];
  /* Gras = meilleure valeur. Une valeur absente n'est jamais la meilleure ; rien en gras si toutes se valent. */
  function meilleurs(ligne, valeurs){
    if (!ligne.best) return [];
    var cles = valeurs.map(function(v){
      if (v === null || v === undefined) return null;
      if (ligne.best === "min" || ligne.best === "max") return v;
      if (ligne.best === "dpe") return v.charCodeAt(0);
      if (ligne.best === "energie") return v.hi;
      if (ligne.best === "oui") return v === "Oui" ? 1 : 0;
      return null;
    });
    var connues = cles.filter(function(k){ return k !== null; });
    if (connues.length < 2) return [];
    var cible = (ligne.best === "max" || ligne.best === "oui") ? Math.max.apply(null, connues) : Math.min.apply(null, connues);
    if (ligne.best === "oui" && cible === 0) return [];
    if (connues.every(function(k){ return k === cible; })) return [];
    return cles.map(function(k){ return k === cible; });
  }
  function candidatsComparer(){
    return enLice().filter(function(a){ return (estFavori(a) || a.enContact) && UI.compareIds.indexOf(a.num) < 0; }).sort(function(x, y){ return comparerNb(x.score, y.score, true); });
  }
  function listeCandidats(){
    var l = candidatsComparer();
    if (!l.length) return [el("p", {classe:"inconnu", texte:"Aucun favori ni annonce suivie à proposer. Cochez « Comparer » sur une carte d'une Prio."})];
    return l.map(function(a){
      return el("button", {type:"button", classe:"candidat", onclick:function(){ basculerComparer(a.num); S.choix = false; rendre(); }}, [
        el("span", {texte:(estNb(a.prix) ? euros(a.prix) : "Prix ?") + " · " + lieu(a)}), ico("plus")
      ]);
    });
  }
  function vueComparer(){
    var sel = UI.compareIds.map(trouver).filter(Boolean);
    var box = el("div", {classe:"comparer"});
    if (!D){ box.appendChild(squelettes("list")); return box; }
    if (!sel.length && !S.bureau){
      box.appendChild(el("div", {classe:"vide-comparer"}, [
        el("p", {texte:"Aucune annonce sélectionnée. Cochez « Comparer » sur une carte, ou ajoutez un favori ici (3 au plus)."}),
        el("button", {type:"button", classe:"btn btn-encre", onclick:function(){ S.choix = true; rendre(); }}, [ico("plus"), el("span", {texte:"Ajouter"})])
      ]));
      return box;
    }
    var vide = sel.length < MAX_COMPARER;
    var tete = el("tr", null, [
      el("th", {classe:"c-lib c-coin", scope:"col"}, S.bureau ? [el("h1", {texte:"Comparer"}), el("p", null, [sel.length + " / " + MAX_COMPARER + " · ", el("button", {type:"button", classe:"lien-txt", onclick:viderComparer}, ["Vider"])])] : [])
    ].concat(sel.map(function(a){
      return el("th", {classe:"c-col", scope:"col"}, [
        el("div", {classe:"c-vignette"}, [
          image(a, {classe:"c-img", tags:S.bureau}),
          el("button", {type:"button", classe:"c-retirer", "aria-label":"Retirer n°" + a.num + " de la comparaison", onclick:function(){ basculerComparer(a.num); }}, [ico("x")])
        ]),
        el("button", {type:"button", classe:"c-lieu", onclick:function(){ ouvrirFiche(a.num); }}, [lieu(a)]),
        el("p", {classe:"c-meta"}, [courtPrio(a.prio) + " · n°" + a.num + " · " + (sourceAffichee(a) || "—"),
          estFavori(a) ? el("span", {classe:"c-coeur", "aria-label":aimeePar(a)}, [" · ", ico("heart", true), " " + qui(a).map(function(p){ return p.init; }).join(" · ")]) : null])
      ]);
    })).concat(vide ? [S.bureau
      ? el("th", {classe:"c-col c-libre", scope:"col"}, [el("b", {texte:"+ Ajouter une annonce"}), el("small", {texte:"Depuis vos favoris et le suivi"}), el("div", {classe:"candidats"}, listeCandidats())])
      : el("th", {classe:"c-plus", scope:"col"}, [el("button", {type:"button", "aria-label":"Ajouter une annonce à comparer", onclick:function(){ S.choix = true; rendre(); }}, [ico("plus")])])] : []));
    var corps = el("tbody");
    LIGNES_COMPARER.forEach(function(L){
      var vals = sel.map(function(a){ var v = L.v(a); return v === undefined ? null : v; });
      var gras = meilleurs(L, vals);
      corps.appendChild(el("tr", null, [el("th", {classe:"c-lib", scope:"row", texte:L.lib})].concat(vals.map(function(v, i){
        if (v !== null && L.noeud) return el("td", {classe:gras[i] ? "meilleur" : null}, [L.noeud(v, sel[i])]);
        return el("td", {classe:gras[i] ? "meilleur" : null, texte:v === null ? "—" : L.f(v)});
      })).concat(vide ? [el("td", {classe:"c-vide"})] : [])));
    });
    if (S.bureau){
      corps.appendChild(el("tr", {classe:"c-liens"}, [el("th", {classe:"c-lib"})].concat(sel.map(function(a){
        return el("td", null, [lienAnnonce(a, "lien-annonce", ["Voir l'annonce ↗"])]);
      })).concat(vide ? [el("td", {classe:"c-vide"})] : [])));
    }
    box.appendChild(el("div", {classe:"comparer-defil"}, [el("table", {classe:"table-comparer cols-" + sel.length}, [el("thead", null, [tete]), corps])]));
    if (!S.bureau){
      box.appendChild(el("div", {classe:"pied-comparer"}, [
        el("button", {type:"button", classe:"pc-vider", onclick:viderComparer}, ["Vider la sélection"]),
        el("button", {type:"button", classe:"pc-ajouter", disabled:!vide, onclick:function(){ S.choix = true; rendre(); }}, [el("span", {texte:"+ Ajouter"}), ico("fleche")])
      ]));
    }
    return box;
  }
  function viderComparer(){ UI.compareIds = []; sauverUI(); rendre(); }
  function feuilleChoix(){
    return couche("Ajouter à la comparaison", [el("p", {classe:"surtitre-sec", texte:"Favoris et suivi"}), el("div", {classe:"candidats"}, listeCandidats())], null, function(){ S.choix = false; rendre(); });
  }

  /* ---------- Ajouter des annonces ---------- */
  var RE_LIEN = /(?:https?:\/\/|www\.)[^\s<>"«»]+|\b(?:[a-z0-9-]+\.)+[a-z]{2,}\/[^\s<>"«»]*/gi;
  /* Un lien par ligne ou en vrac. Dès qu'il y a au moins un lien, les lignes sans lien (titre, « J'ai trouvé une annonce… »
     ajoutés par les applis au partage) sont ignorées ; sans aucun lien, le texte est gardé et ressort INVALIDE. */
  function extraireEntrees(texte){
    var liens = [], autres = [], vus = {};
    function ajouter(l, e){ if (e && !vus[e]){ vus[e] = true; l.push(e); } }
    String(texte || "").split(/\r?\n/).forEach(function(l){
      l = l.trim(); if (!l) return;
      var m = l.match(RE_LIEN);
      if (!m) { ajouter(autres, l.slice(0, 300)); return; }
      m.forEach(function(u){
        u = u.replace(/[)\].,;:!?'»"]+$/, "");
        if (!/^https?:\/\//i.test(u)) u = "https://" + u;
        ajouter(liens, u);
      });
    });
    return liens.length ? liens : autres;
  }
  /* Libellé tiré uniquement de l'adresse : le navigateur ne peut pas lire la page de l'annonce. */
  function libelleAdresse(u){
    try {
      var x = new URL(u), hote = x.hostname.replace(/^www\./, "");
      var id = (x.pathname.match(/(\d{5,})(?!.*\d{5,})/) || [])[1];
      if (id) return hote + " · " + (/seloger\.com$/.test(hote) ? "annonce " : "") + tronquer(id, 10);
      var seg = x.pathname.split("/").filter(Boolean).pop() || "";
      try { seg = decodeURIComponent(seg); } catch(e){}
      seg = seg.replace(/\.(html?|php|aspx?)$/i, "");
      return seg ? hote + " · " + tronquer(seg, 26) : hote;
    } catch(e){ return tronquer(u, 40); }
  }
  /* Hôtes de redirection des mails d'alerte et raccourcisseurs : même liste que HOTES_SUIVI (Code.gs). */
  var HOTES_SUIVI = [
    /^(click|clic|clicks|track|tracking|trk|links|link)\./, /(^|\.)ct\.sendgrid\.net$/, /(^|\.)list-manage\.com$/, /(^|\.)mjt\.lu$/,
    /(^|\.)r\.mailjet\.com$/, /(^|\.)sendib[mt]\d*\.com$/, /(^|\.)hubspotlinks\.com$/, /^(bit\.ly|tinyurl\.com|t\.co|goo\.gl|ow\.ly|lnkd\.in)$/
  ];
  function estHoteSuivi(h){ return HOTES_SUIVI.some(function(re){ return re.test(h); }); }
  var PARAMS_CIBLE = ["url", "u", "q", "target", "redirect", "redirect_url", "dest"];
  function cibleRedirection(requete, hote){
    var p = (requete || "").slice(1).split("&");
    for (var i = 0; i < p.length; i++){
      var j = p[i].indexOf("="); if (j < 1) continue;
      var nom, val;
      try { nom = decodeURIComponent(p[i].slice(0, j)).toLowerCase(); val = decodeURIComponent(p[i].slice(j + 1).replace(/\+/g, " ")).trim(); } catch(e){ continue; }
      if (PARAMS_CIBLE.indexOf(nom) < 0) continue;
      var m = val.match(/^https?:\/\/([^\/?#\s:@]+)/i);
      if (m && m[1].toLowerCase().replace(/^www\./, "") !== hote.replace(/^www\./, "")) return val;
    }
    return null;
  }
  function hoteDe(u){ try { return new URL(u).hostname.replace(/^www\./, ""); } catch(e){ return ""; } }
  /* Sites que la veille ne sait pas lire : un champ facultatif (prix, surface, commune) part avec le lien, dans « Commentaire ». */
  var SITES_ILLISIBLES = [/(^|\.)leboncoin\.fr$/, /(^|\.)bienici\.com$/];
  var MAX_INFOS = 300;
  function siteIllisible(u){ var h = hoteDe(u); return !!h && SITES_ILLISIBLES.some(function(re){ return re.test(h); }); }
  function nomSite(u){ return /leboncoin/.test(hoteDe(u)) ? "Leboncoin" : "Bien'ici"; }
  function infosDe(r){ return txt(S.ajout.infos[r.entree]).slice(0, MAX_INFOS); }
  var ETATS = {
    A_TRAITER:{badge:"À traiter"}, DOUBLON:{badge:"Doublon"}, IGNOREE:{badge:"Ignorée"}, EN_ATTENTE:{badge:"En attente"}, DEJA_ANALYSEE:{badge:"Déjà analysée"},
    LIEN_SUIVI:{badge:"Lien de mail"}, INVALIDE:{badge:"Invalide"}
  };
  /* Envoyable à la veille : nouveau lien, ou lien déjà analysé à renvoyer (sauf s'il a été ajouté au tableau). Même règle que renvoyable_ (Code.gs). */
  function renvoyable(r){
    if (r.etat === "A_TRAITER") return true;
    return r.etat === "DEJA_ANALYSEE" && !/^\s*ajout[ée]e/i.test(txt(r.resultat));
  }
  /* complet : texte entier du Résultat (affiché au survol ou au toucher). */
  function detailVerif(r, complet){
    var lieuR = txt(r.quartier) || txt(r.commune) || "quartier inconnu";
    var d;
    if (r.etat === "A_TRAITER") d = "Nouvelle annonce";
    else if (r.etat === "DOUBLON" && r.masquee) d = "Déjà en base · n°" + r.num + ", masquée" + (txt(r.raisonMasquee) ? " : " + txt(r.raisonMasquee) : "");
    else if (r.etat === "DOUBLON") d = "Déjà en base · n°" + r.num + " · P" + (r.prio || "?") + ", " + lieuR;
    else if (r.etat === "DEJA_ANALYSEE"){
      var res = txt(r.resultat);
      d = "Déjà analysée" + (r.traiteLe ? " le " + fmtDate(r.traiteLe, {day:"2-digit", month:"2-digit"}) : "") + (res ? " : " + (complet ? res : tronquer(res, 80)) : "");
      if (renvoyable(r)) d += " · cocher pour renvoyer";
    }
    else if (r.etat === "LIEN_SUIVI") d = "Lien de suivi d'un mail : ouvrez l'annonce et copiez l'adresse de sa page";
    else if (r.etat === "IGNOREE"){
      var rvi = retraitVeille(trouver(r.num));
      d = rvi ? "Plus disponible (" + rvi.motif.toLowerCase() + ") depuis le " + (dateCourte(r.corbeilleLe) || "?") : "Dans la corbeille depuis le " + (dateCourte(r.corbeilleLe) || "?");
    }
    else if (r.etat === "EN_ATTENTE") d = "Déjà envoyée" + (r.envoyeLe ? " le " + dateCourte(r.envoyeLe) : "") + ", pas encore analysée";
    else d = "Ce n'est pas un lien d'annonce";
    return d + (r.nb > 1 ? " · collé " + r.nb + " fois" : "");
  }
  function titreVerif(r){
    if (r.etat === "INVALIDE") return "« " + tronquer(r.entree, 40) + " »";
    if (r.etat === "LIEN_SUIVI") return txt(r.hote) || hoteDe(r.entree);
    if (r.etat === "A_TRAITER" || r.etat === "EN_ATTENTE" || r.etat === "DEJA_ANALYSEE") return libelleAdresse(r.direct || r.entree);
    return hoteDe(r.entree) + " · " + (txt(r.quartier) || txt(r.commune) || "n°" + r.num || "");
  }
  function verifier(){
    var A = S.ajout, entrees = extraireEntrees(A.texte);
    if (!entrees.length || A.verif || (!MODE_TEST && !S.cle)) return;
    A.verif = true; rendre();
    ecrire({action:"verifierLiens", liens:entrees}).then(function(r){
      A.resultats = r.resultats || []; A.coches = {};
      /* Seuls les nouveaux liens sont pré-cochés ; un renvoi se coche à la main. */
      A.resultats.forEach(function(x, i){ if (x.etat === "A_TRAITER") A.coches[i] = true; });
    }, function(e){
      if (e.cle){ cleInvalide(); return; }
      message("Vérification impossible : " + e.message, "erreur");
    }).then(function(){ A.verif = false; rendre(); });
  }
  function envoyerAjouts(){
    var A = S.ajout;
    var choisis = (A.resultats || []).filter(function(r, i){ return renvoyable(r) && A.coches[i]; });
    var liens = choisis.map(function(r){ return r.entree; });
    if (!liens.length || A.envoi) return;
    var renvois = {}, directs = {};
    var infos = {}, avecInfos = {};
    choisis.forEach(function(r){
      if (r.etat === "DEJA_ANALYSEE") renvois[r.entree] = true;
      if (r.direct) directs[r.entree] = r.direct;
      var t = infosDe(r);
      if (t && siteIllisible(r.direct || r.entree)){ infos[r.entree] = t; avecInfos[r.entree] = true; }
    });
    A.envoi = true; rendre();
    ecrire({action:"ajouter", liens:liens, infos:infos}).then(function(r){
      A.fait = {ajoutes:r.ajoutes || [], ecartes:r.ecartes || [], renvois:renvois, directs:directs, infos:avecInfos};
      A.texte = ""; A.resultats = null; A.coches = {}; A.infos = {};
    }, function(e){
      if (e.cle){ cleInvalide(); return; }
      message("Pas envoyé : " + e.message, "erreur");
    }).then(function(){ A.envoi = false; rendre(); });
  }
  function nbCoches(){
    var A = S.ajout;
    return (A.resultats || []).filter(function(r, i){ return renvoyable(r) && A.coches[i]; }).length;
  }
  function blocSaisie(){
    var A = S.ajout;
    var zone = el("textarea", {id:"saisie-liens", rows:S.bureau ? "14" : "6", placeholder:"https://www.leboncoin.fr/ad/ventes_immobilieres/…\nhttps://www.seloger.com/annonces/…",
      autocapitalize:"off", autocomplete:"off", spellcheck:"false", "aria-label":"Liens d'annonces"});
    zone.value = A.texte;
    var btnVerif = el("button", {type:"button", classe:"btn btn-encre btn-large", onclick:verifier}, []);
    var sansCle = !MODE_TEST && !S.cle;
    function majBouton(){
      var n = extraireEntrees(zone.value).length;
      btnVerif.disabled = !n || A.verif || sansCle;
      btnVerif.textContent = "";
      if (A.verif) btnVerif.appendChild(roue());
      btnVerif.appendChild(el("span", {texte:A.verif ? "Vérification…" : "Vérifier " + pluriel(n, "lien")}));
      if (!A.verif) btnVerif.appendChild(ico("fleche"));
    }
    zone.addEventListener("input", function(){
      A.texte = zone.value;
      if (A.resultats){ A.resultats = null; A.coches = {}; rendreVerification(); }
      majBouton();
    });
    majBouton();
    var coller = (navigator.clipboard && navigator.clipboard.readText) ? el("button", {type:"button", classe:"btn btn-contour btn-large", onclick:function(){
      navigator.clipboard.readText().then(function(t){
        if (!t) return;
        zone.value = (zone.value.trim() ? zone.value.replace(/\s+$/, "") + "\n" : "") + t.trim();
        zone.dispatchEvent(new Event("input"));
      }, function(){ message("Collage refusé par le navigateur : faites un appui long dans la zone.", "erreur"); });
    }}, ["Coller"]) : null;
    return el("div", {classe:"saisie"}, [
      S.bureau ? el("h1", {texte:"Ajouter des annonces"}) : null,
      sansCle ? el("p", {classe:"avis-cle", role:"alert", texte:"Ouvrez une première fois le site avec votre lien privé, puis partagez à nouveau."}) : null,
      S.bureau ? el("p", {classe:"gris", texte:"Collez un ou plusieurs liens, un par ligne ou en vrac."}) : el("label", {classe:"lib-champ", "for":"saisie-liens", texte:"Liens d'annonces"}),
      zone,
      el("div", {classe:"saisie-btns" + (coller ? "" : " seul")}, [coller, btnVerif])
    ]);
  }
  function blocVerification(){
    var A = S.ajout, box = el("div", {classe:"verification", id:"verification"});
    if (S.bureau) box.appendChild(el("h2", {classe:"surtitre-sec", texte:"Vérification"}));
    if (!A.resultats){
      if (S.bureau) box.appendChild(el("p", {classe:"inconnu", texte:A.verif ? "Vérification en cours…" : "Les liens collés seront vérifiés ici avant l'envoi à la veille."}));
      return box;
    }
    box.appendChild(el("ul", {classe:"resultats"}, A.resultats.map(function(r, i){
      var actif = renvoyable(r);
      var coche = actif && !!A.coches[i];
      return el("li", {classe:"resultat" + (actif ? "" : " estompe") + (r.etat === "INVALIDE" ? " invalide" : "")}, [
        el("label", {classe:"res-case"}, [
          el("input", {type:"checkbox", checked:coche, disabled:!actif, "aria-label":titreVerif(r), onchange:function(e){ A.coches[i] = e.target.checked; rendre(); }}),
          el("span", {classe:"case", "aria-hidden":"true"}, [ico("check")])
        ]),
        el("div", {classe:"res-txt", title:detailVerif(r, true) !== detailVerif(r) ? detailVerif(r, true) : null,
          onclick:function(e){ var sp = e.currentTarget.querySelector(".res-detail"); sp.textContent = sp.textContent === detailVerif(r) ? detailVerif(r, true) : detailVerif(r); }},
          [el("b", {texte:titreVerif(r)}), el("span", {classe:"res-detail", texte:detailVerif(r)}), lienVersAnnonce(r), coche ? champInfos(r) : null]),
        el("span", {classe:"badge-etat e-" + r.etat.toLowerCase(), texte:ETATS[r.etat] ? ETATS[r.etat].badge : r.etat})
      ]);
    })));
    box.appendChild(el("p", {classe:"note", texte:"Vérification sur le lien exact : une même maison publiée par une autre agence sera repérée par la veille."}));
    var n = nbCoches();
    box.appendChild(el("div", {classe:"envoi"}, [el("button", {type:"button", classe:"btn btn-accent btn-large", disabled:!n || A.envoi, onclick:envoyerAjouts}, [
      A.envoi ? roue() : null,
      el("span", {texte:A.envoi ? "Envoi…" : n ? "Envoyer " + pluriel(n, "annonce") + " à la veille" : "Aucune annonce à envoyer"}), A.envoi ? null : ico("fleche")
    ])]));
    return box;
  }
  /* Lien Leboncoin ou Bien'ici coché : ce qu'on sait du bien, pour que la veille l'ajoute même sans lire la page. */
  function champInfos(r){
    var u = r.direct || r.entree;
    if (!siteIllisible(u)) return null;
    var id = "infos-" + encodeURIComponent(r.entree).replace(/[^\w]/g, "").slice(-40);
    var champ = el("input", {type:"text", id:id, classe:"res-infos-champ", "data-saisie":"", maxlength:String(MAX_INFOS), autocomplete:"off",
      placeholder:"Ex. 420 000 €, 130 m², Talant", "aria-label":"Infos sur l'annonce (facultatif)"});
    champ.value = txt(S.ajout.infos[r.entree]);
    champ.addEventListener("input", function(){ S.ajout.infos[r.entree] = champ.value; });
    champ.addEventListener("blur", function(){ demanderRendu(); });
    return el("div", {classe:"res-infos", onclick:function(e){ e.stopPropagation(); }}, [
      el("label", {"for":id, texte:nomSite(u) + " ne se lit pas en automatique : prix, surface, commune (facultatif)"}),
      champ
    ]);
  }
  /* Doublon ou annonce en corbeille : lien vers sa fiche. Fermer la fiche ramène sur Ajouter, résultats intacts.
     Rien pour une annonce masquée (elle n'a pas de fiche) ni tant que les annonces ne sont pas chargées. */
  function lienVersAnnonce(r){
    if ((r.etat !== "DOUBLON" && r.etat !== "IGNOREE") || r.masquee || !estNb(r.num) || !trouver(r.num)) return null;
    return el("button", {type:"button", classe:"res-voir", "aria-label":"Voir l'annonce n°" + r.num,
      onclick:function(e){ e.stopPropagation(); ouvrirFiche(r.num); }}, ["Voir l'annonce n°" + r.num, ico("fleche")]);
  }
  function rendreVerification(){
    var v = $("verification");
    if (v) v.replaceWith(blocVerification());
  }
  function blocConfirmation(){
    var A = S.ajout, f = A.fait, n = f.ajoutes.length;
    var etats = {DOUBLON:"Déjà en base", IGNOREE:"Dans la corbeille", EN_ATTENTE:"Déjà en attente", DEJA_ANALYSEE:"Déjà analysée", LIEN_SUIVI:"Lien de mail", INVALIDE:"Invalide"};
    return el("div", {classe:"confirmation"}, [
      el("span", {classe:"grand-check", "aria-hidden":"true"}, [ico("check")]),
      el("h2", {texte:n ? pluriel(n, "annonce envoyée", "annonces envoyées") + " à la veille." : "Aucune annonce envoyée."}),
      el("ul", {classe:"envoyes"}, f.ajoutes.map(function(u){ return el("li", null, [el("b", {texte:libelleAdresse(f.directs[u] || u)}), el("span", {texte:(f.renvois[u] ? "Renvoyée" : "Envoyée") + (f.infos && f.infos[u] ? " avec vos infos" : "")})]); })
        .concat(f.ecartes.map(function(r){ return el("li", {classe:"estompe"}, [el("b", {texte:titreVerif(r)}), el("span", {texte:"Écartée : " + (etats[r.etat] || r.etat).toLowerCase()})]); }))),
      el("button", {type:"button", classe:"btn btn-contour btn-large", onclick:function(){ A.fait = null; rendre(); var z = $("saisie-liens"); if (z) z.focus(); }}, [el("span", {texte:"Ajouter d'autres liens"}), ico("plus")])
    ]);
  }
  function vueAjouter(){
    var A = S.ajout;
    if (S.bureau) return el("div", {classe:"ajouter"}, [blocSaisie(), el("div", {classe:"ajouter-droite"}, [A.fait ? blocConfirmation() : blocVerification()])]);
    return el("div", {classe:"ajouter"}, A.fait ? [blocConfirmation()] : [blocSaisie(), blocVerification()]);
  }

  /* ---------- Corbeille ---------- */
  /* Deux groupes : nos décisions, puis les annonces plus disponibles (retirées par la veille, ou lien mort signalé). */
  function vueCorbeille(){
    var l = dansCorbeille(), nous = l.filter(function(a){ return !retraitVeille(a); }), auto = l.filter(retraitVeille);
    var intro = "Gardées pour que la veille ne les repropose jamais.";
    var box = el("div", {classe:"corbeille"}, [S.bureau
      ? el("div", {classe:"corbeille-tete"}, [el("h1", {texte:"Corbeille"}), el("span", {classe:"gris", texte:pluriel(l.length, "annonce") + " · " + intro.charAt(0).toLowerCase() + intro.slice(1, -1)})])
      : el("p", {classe:"corbeille-intro", texte:intro})]);
    if (!D){ box.appendChild(squelettes("list")); return box; }
    if (!l.length){ box.appendChild(el("p", {classe:"vide", texte:"La corbeille est vide."})); return box; }
    function bouton(a){ return el("button", {type:"button", classe:"btn btn-contour", disabled:!!S.ops[a.num], onclick:function(){ restaurer(a); }}, ["Restaurer"]); }
    function retiree(a){ var rv = retraitVeille(a); return (rv && !rv.signale ? "Retirée par la veille le " : "Retirée le ") + (dateCourte(a.corbeilleLe || a.statutLe) || "?") + " · " + courtPrio(a.prio); }
    function raison(a){
      var rv = retraitVeille(a);
      if (rv) return el("p", {classe:"raison-retrait"}, [el("span", {classe:"tag tag-retrait", texte:"Plus disponible"}), el("span", {texte:rv.motif + (rv.perdu ? " · " + rv.perdu : "")})]);
      return txt(a.raisonCorbeille) ? el("p", {classe:"raison-corbeille"}, [ico("message"), el("span", {texte:txt(a.raisonCorbeille)})]) : null;
    }
    function groupe(titre, liste){
      if (!liste.length) return;
      box.appendChild(el("h2", {classe:"corbeille-groupe", texte:titre + " · " + liste.length}));
      if (S.bureau){
        box.appendChild(el("table", {classe:"tableau tableau-corbeille"}, [
          el("thead", null, [el("tr", null, ["Prix","Quartier","Bien","Retirée","Raison",""].map(function(t){ return el("th", {scope:"col", texte:t}); }))]),
          el("tbody", null, liste.map(function(a){
            var rv = retraitVeille(a);
            return el("tr", null, [
              el("td", {classe:"t-prix", texte:estNb(a.prix) ? euros(a.prix) : "—"}),
              el("td", {classe:"t-lieu", texte:lieu(a)}),
              el("td", {classe:"t-gris", texte:criteres(a).replace(/ · (à rafraîchir|à rénover)$/, "")}),
              el("td", {classe:"t-gris", texte:retiree(a)}),
              rv ? el("td", null, [raison(a)]) : el("td", {classe:"t-raison" + (txt(a.raisonCorbeille) ? "" : " t-gris"), texte:txt(a.raisonCorbeille) || "—"}),
              el("td", null, [bouton(a)])
            ]);
          }))
        ]));
      } else {
        box.appendChild(el("div", {classe:"lignes-corbeille"}, liste.map(function(a){
          return el("div", {classe:"ligne-corbeille"}, [
            el("div", null, [
              el("b", {texte:(estNb(a.prix) ? euros(a.prix) : "Prix ?") + " · " + lieu(a)}),
              el("p", {texte:criteres(a).replace(/ · (à rafraîchir|à rénover)$/, "")}),
              raison(a),
              el("small", {texte:retiree(a)})
            ]),
            bouton(a)
          ]);
        })));
      }
    }
    groupe("Écartées par nous", nous);
    groupe("Plus disponibles", auto);
    return box;
  }

  /* ---------- En-tête, menu, onglets ---------- */
  function surtitre(){
    if (!D && !S.echec) return "Chargement…";
    var r = S.route.nom === "fiche" ? S.fond : S.route;
    if (r.nom === "prio") return nomPrio(r.n) + " · " + pluriel(trier(filtrer(parPrio(r.n), true)).length, "annonce");
    if (r.nom === "suivi") return "Suivi · " + pluriel(suivis().length, "annonce");
    if (r.nom === "favoris") return "Favoris · " + pluriel(favoris().length, "annonce");
    if (r.nom === "nouveautes") return "Nouveautés · " + pluriel(nouveautes().length, "annonce");
    if (r.nom === "comparer") return "Comparer · " + UI.compareIds.length + " / " + MAX_COMPARER;
    if (r.nom === "corbeille"){
      var nous = ecarteesParNous().length, auto = dansCorbeille().length - nous;
      return "Corbeille · " + nous + (auto ? " · " + auto + " plus dispo." : "");
    }
    return surtitreVeille();
  }
  function pageActive(){ return S.route.nom === "fiche" ? S.fond : S.route; }
  function enteteMobile(h){
    if (S.route.nom === "ajouter"){
      h.className = "entete entete-retour";
      h.appendChild(el("button", {type:"button", classe:"btn-ico", "aria-label":"Retour", onclick:function(){ if (history.length > 1) history.back(); else aller({nom:"accueil"}); }}, [ico("retour")]));
      h.appendChild(el("h1", {texte:"Ajouter des annonces"}));
      return;
    }
    h.className = "entete" + (S.menu ? " menu-ouvert" : "");
    h.appendChild(el("div", {classe:"entete-txt"}, [
      el("p", {classe:"surtitre", texte:surtitre()}),
      el("button", {type:"button", classe:"titre-app", onclick:function(){ aller({nom:"accueil"}); }}, ["Objectif New Home"])
    ]));
    h.appendChild(el("button", {type:"button", classe:"burger" + (S.menu ? " ouvert" : ""), "aria-expanded":S.menu ? "true" : "false", "aria-label":S.menu ? "Fermer le menu" : "Ouvrir le menu",
      onclick:function(){ S.menu = !S.menu; rendre(); }}, [ico(S.menu ? "x" : "menu")]));
  }
  function enteteBureau(h){
    var p = pageActive();
    h.className = "entete entete-bureau";
    h.appendChild(el("button", {type:"button", classe:"titre-app" + (p.nom === "accueil" ? " actif" : ""), onclick:function(){ aller({nom:"accueil"}); }}, ["Objectif New Home"]));
    h.appendChild(el("nav", {classe:"eb-prios", "aria-label":"Priorités"}, [1,2,3,4].map(function(n){
      var actif = p.nom === "prio" && p.n === n;
      return el("button", {type:"button", classe:"eb-prio" + (actif ? " actif" : ""), "aria-current":actif ? "page" : null, onclick:function(){ aller({nom:"prio", n:n}); }}, [
        "Prio " + n, el("small", {texte:D ? String(parPrio(n).length) : ""})
      ]);
    }).concat([
      /* Autres : après un filet, plus discret, sans icône. */
      el("span", {classe:"eb-filet", "aria-hidden":"true"}),
      el("button", {type:"button", classe:"eb-prio eb-autres" + (p.nom === "prio" && p.n === AUTRES ? " actif" : ""), "aria-current":p.nom === "prio" && p.n === AUTRES ? "page" : null,
        onclick:function(){ aller({nom:"prio", n:AUTRES}); }}, [nomPrio(AUTRES), el("small", {texte:D ? String(parPrio(AUTRES).length) : ""})])
    ])));
    /* Icône affichée seulement quand l'en-tête est resserré (le libellé passe alors en info-bulle) : voir styles.css. */
    function lien(nom, lib, compte, classe, icone){
      return el("button", {type:"button", classe:"eb-lien" + (classe ? " " + classe : "") + (p.nom === nom ? " actif" : ""), "aria-current":p.nom === nom ? "page" : null,
        "aria-label":lib + (compte ? " : " + compte : ""), title:lib, onclick:function(){ aller({nom:nom}); }},
        [icone ? ico(icone, icone === "heart") : null, el("span", {classe:"eb-lib", texte:lib}), compte !== null ? el("small", {texte:compte}) : null]);
    }
    h.appendChild(el("div", {classe:"eb-droite"}, [
      lien("nouveautes", "Nouveautés", D ? String(nouveautes().length) : "", "eb-court", "nouveau"),
      lien("favoris", "Favoris", D ? String(favoris().length) : "", null, "heart"),
      lien("suivi", "Suivi", D ? String(suivis().length) : "", null, "suivie"),
      lien("comparer", "Comparer", UI.compareIds.length + "/" + MAX_COMPARER, null, "colonnes"),
      lien("corbeille", "Corbeille", null, "gris eb-court", "trash"),
      el("button", {type:"button", classe:"btn eb-ajouter" + (p.nom === "ajouter" ? " actif" : ""), onclick:function(){ aller({nom:"ajouter"}); }}, ["+ Ajouter", el("span", {classe:"eb-suite", texte:"\u00a0des annonces"})])
    ]));
  }
  function menuMobile(){
    var actif = pageActive().nom;
    function entree(nom, icone, lib, compte, classe, extra){
      return el("button", {type:"button", classe:"menu-entree" + (classe ? " " + classe : "") + (actif === nom ? " actif" : ""), "aria-current":actif === nom ? "page" : null,
        onclick:function(){ S.menu = false; aller({nom:nom}); }}, [
        ico(icone, nom === "favoris"), el("span", {texte:lib}), extra || null, compte !== null ? el("small", {texte:compte}) : null
      ]);
    }
    var nCdc = D ? favoris().filter(estCoupDeCoeur).length : 0, nNv = D ? nonVues().length : 0;
    return el("div", {classe:"couche couche-menu"}, [
      el("div", {classe:"voile", onclick:function(){ S.menu = false; rendre(); }}),
      el("nav", {classe:"menu", "aria-label":"Menu"}, [
        entree("accueil", "maison", "Accueil", null),
        entree("nouveautes", "nouveau", "Nouveautés", D ? String(nouveautes().length) : null, null,
          nNv ? el("small", {classe:"pilule-nv", "aria-label":nNv + " pas encore " + (nNv > 1 ? "vues" : "vue")}, ["+" + nNv]) : null),
        entree("favoris", "heart", "Favoris", D ? String(favoris().length) : null, "menu-favoris",
          nCdc ? el("small", {classe:"pilule-cdc", "aria-label":nCdc + " coups de cœur"}, [String(nCdc) + " ", el("span", {classe:"deux-coeurs", "aria-hidden":"true"}, [ico("heart", true), ico("heart", true)])]) : null),
        entree("suivi", "suivie", "Suivi", D ? String(suivis().length) : null),
        entree("comparer", "colonnes", "Comparer", UI.compareIds.length + " / " + MAX_COMPARER),
        entree("ajouter", "plus", "Ajouter des annonces", null),
        entree("corbeille", "trash", "Corbeille", D ? String(ecarteesParNous().length) : null, "menu-corbeille")
      ])
    ]);
  }
  function rendreOnglets(){
    var nav = $("onglets-prio");
    nav.textContent = "";
    var cache = S.bureau || !S.cle && !MODE_TEST || S.route.nom === "ajouter" || (S.route.nom === "comparer");
    nav.hidden = cache;
    document.body.classList.toggle("sans-onglets", cache);
    if (cache) return;
    var p = pageActive();
    /* Nom + nombre d'annonces seulement (plus de compteur « new »). Autres : colonne étroite, sans icône. */
    NUMS_PRIO.forEach(function(n){
      var actif = p.nom === "prio" && p.n === n, nb = D ? parPrio(n).length : null, autres = n === AUTRES;
      nav.appendChild(el("button", {type:"button", classe:"onglet" + (autres ? " onglet-autres" + (nb === 0 ? " vide" : "") : "") + (actif ? " actif" : ""),
        "aria-current":actif ? "page" : null, "aria-label":nomPrio(n) + (nb !== null ? ", " + pluriel(nb, "annonce") : ""), onclick:function(){ aller({nom:"prio", n:n}); }}, [
        el("b", {texte:nomPrio(n)}),
        autres && nb === 0 ? null : el("small", {texte:nb !== null ? String(nb) : "…"})
      ]));
    });
  }
  function rendreBandeaux(){
    var b = $("bandeau-comparer"), p = pageActive();
    var voir = !S.bureau && UI.compareIds.length > 0 && (p.nom === "prio" || p.nom === "suivi") && S.route.nom !== "fiche";
    b.hidden = !voir; b.textContent = "";
    if (voir) b.appendChild(bandeauComparer());
    document.body.classList.toggle("avec-bandeau", voir);
    var e = $("bandeau-echec");
    e.hidden = !S.echec; e.textContent = "";
    if (S.echec){
      e.appendChild(el("span", {texte:"Tableau injoignable" + (D && D.lu ? " · données du " + jourCourt(D.lu) + " " + heure(D.lu) : ""), title:S.erreurTexte || null}));
      e.appendChild(el("button", {type:"button", classe:"lien-txt", onclick:function(){ charger(true); }}, ["Réessayer"]));
    }
    rendreEtatChargement();
  }
  function rendreEtatChargement(){
    $("barre-charge").hidden = !(S.chargement && D);
  }
  function rendreCouches(){
    var c = $("couches");
    c.textContent = "";
    var bloque = false;
    if (!S.bureau && S.menu){ c.appendChild(menuMobile()); bloque = true; }
    if (S.route.nom === "fiche" && !S.bureau){ c.appendChild(feuilleFiche()); bloque = true; }
    if (S.route.nom === "fiche" && S.bureau){
      var f = S.fond.nom;
      if (f !== "prio" && f !== "suivi") c.appendChild(el("div", {classe:"tiroir-fiche"}, [panneauFiche()]));
    }
    if (S.tri === "feuille"){ c.appendChild(feuilleTri()); bloque = true; }
    if (S.choix && !S.bureau){ c.appendChild(feuilleChoix()); bloque = true; }
    var dlg = dialogue();
    if (dlg){ c.appendChild(dlg); bloque = true; }
    var qa = quiAime();
    if (qa){ c.appendChild(qa); if (!S.bureau) bloque = true; }
    document.documentElement.classList.toggle("bloque", bloque);
    /* Une couche déjà ouverte au rendu précédent ne rejoue pas son animation d'entrée
       (sinon la feuille remonte à chaque interrupteur touché). */
    var avant = S.couchesOuvertes || {}, maintenant = {};
    Array.prototype.forEach.call(c.children, function(n){
      var k = n.className + (S.route.nom === "fiche" ? "#" + S.route.num : "");
      maintenant[k] = true;
      if (avant[k]) n.classList.add("deja");
    });
    S.couchesOuvertes = maintenant;
    /* Menu « Qui l'aime ? » (ordinateur) : le focus reste sur l'interrupteur touché. */
    if (S.quiAime && S.bureau && S.quiAime.focus !== undefined){
      var b = c.querySelectorAll(".qui-aime .interrupteur")[S.quiAime.focus];
      if (b) b.focus();
    }
  }
  function dialogue(){
    var d = S.dialogue, a = d ? trouver(d.num) : null;
    if (!d) return null;
    if (!a){ S.dialogue = null; return null; }
    var resume = ["n°" + a.num, lieu(a), estNb(a.prix) ? euros(a.prix) : null].filter(Boolean).join(" · ");
    var corps, pied;
    if (d.type === "corbeille"){
      var k = "raison-" + a.num;
      var zone = el("textarea", {rows:"3", maxlength:String(MAX_RAISON), "data-saisie":k, id:"raison-corbeille", placeholder:"Trop de travaux, quartier bruyant…"});
      zone.value = S.brouillons[k] || "";
      zone.addEventListener("input", function(){ S.brouillons[k] = zone.value; });
      corps = [
        el("p", {classe:"dlg-resume", texte:resume}),
        el("label", {classe:"dlg-label", "for":"raison-corbeille", texte:"Pourquoi ? (facultatif)"}),
        zone,
        el("div", {classe:"dlg-rapides"}, RAISONS_RAPIDES.map(function(r){
          return el("button", {type:"button", classe:"puce", onclick:function(){
            var v = txt(zone.value); zone.value = v ? v + ", " + r.toLowerCase() : r; S.brouillons[k] = zone.value;
          }}, [r]);
        })),
        el("p", {classe:"dlg-aide", texte:"La raison s'affiche dans la Corbeille. L'annonce reste connue : la veille ne la reproposera pas."})
      ];
      pied = [
        el("button", {type:"button", classe:"btn btn-contour", onclick:fermerDialogue}, ["Annuler"]),
        el("button", {type:"button", classe:"btn btn-danger", onclick:function(){
          var brut = txt(zone.value), raison = sansPrefixeVeille(brut).slice(0, MAX_RAISON);
          delete S.brouillons[k]; S.dialogue = null;
          mettreCorbeille(a, raison.toLowerCase() === LIEN_MORT.toLowerCase() ? raisonLienMort(a) : raison);
          if (raison !== brut.slice(0, MAX_RAISON)) message("« Veille : » est réservé à la veille : retiré de la raison");
        }}, [ico("trash"), el("span", {texte:"Mettre à la corbeille"})])
      ];
    } else if (d.type === "corriger"){
      var f = formulaireCorr(a, d.charges);
      corps = [el("p", {classe:"dlg-resume", texte:resume})].concat(f.corps);
      pied = [
        el("button", {type:"button", classe:"btn btn-contour", onclick:function(){ delete S.brouillons[cleCorr(a)]; fermerDialogue(); }}, ["Annuler"]),
        el("button", {type:"button", classe:"btn btn-accent", onclick:f.valider}, [ico("check"), el("span", {texte:"Enregistrer"})])
      ];
    } else {
      corps = [
        el("p", {classe:"dlg-resume", texte:resume}),
        el("p", {classe:"dlg-texte", texte:"La note sera effacée du tableau, pour vous deux. Le journal de suivi n'est pas touché."})
      ];
      pied = [
        el("button", {type:"button", classe:"btn btn-contour", onclick:fermerDialogue}, ["Annuler"]),
        el("button", {type:"button", classe:"btn btn-danger", onclick:function(){ S.dialogue = null; delete S.brouillons[cleNote(a)]; enregistrerNote(a, ""); rendre(true); }}, ["Vider la note"])
      ];
    }
    var titre = d.type === "corbeille" ? "Mettre à la corbeille ?" : d.type === "corriger" ? (d.charges ? "Charges estimées" : "Corriger les infos") : "Vider la note ?";
    return el("div", {classe:"couche couche-dialogue"}, [
      el("div", {classe:"voile", onclick:fermerDialogue}),
      el("div", {classe:"feuille dialogue", role:"alertdialog", "aria-modal":"true", "aria-label":titre}, [
        el("div", {classe:"feuille-tete"}, [el("h2", {texte:titre}), el("button", {type:"button", classe:"btn-ico", "aria-label":"Fermer", onclick:fermerDialogue}, [ico("x")])]),
        el("div", {classe:"feuille-corps dlg-corps"}, corps),
        el("div", {classe:"feuille-pied dlg-pied"}, pied)
      ])
    ]);
  }
  function ecranCle(){
    if (S.cleRefusee) return el("div", {classe:"ecran"}, [el("h2", {texte:"Clé refusée"}), el("p", {texte:"Le tableau a refusé la clé de ce lien. Ouvrez le dernier lien reçu par mail : la clé a peut-être changé."})]);
    return el("div", {classe:"ecran"}, [el("h2", {texte:"Lien incomplet"}), el("p", {texte:"Ouvrez le lien complet reçu par mail : il contient la clé d'accès au tableau."})]);
  }
  function ecranEchec(){
    return el("div", {classe:"ecran"}, [
      el("h2", {texte:"Tableau injoignable"}),
      el("p", {texte:"Les annonces n'ont pas pu être chargées."}),
      el("p", {classe:"gris", texte:"Raison : " + (S.erreurTexte || "inconnue")}),
      el("button", {type:"button", classe:"btn btn-accent", onclick:function(){ charger(true); }}, ["Réessayer"])
    ]);
  }
  function contenuPage(){
    /* Partage reçu sur un appareil sans clé : la page Ajouter garde le texte et explique quoi faire. */
    if (!MODE_TEST && !S.cle && S.route.nom === "ajouter" && S.ajout.texte) return vueAjouter();
    if (!MODE_TEST && !S.cle) return ecranCle();
    if (!D && S.echec) return ecranEchec();
    var r = pageActive();
    if (r.nom === "prio") return vueListe("prio", r.n);
    if (r.nom === "suivi") return vueListe("suivi");
    if (r.nom === "favoris") return vueFavoris();
    if (r.nom === "nouveautes") return vueNouveautes();
    if (r.nom === "comparer") return vueComparer();
    if (r.nom === "ajouter") return vueAjouter();
    if (r.nom === "corbeille") return vueCorbeille();
    return vueAccueil();
  }

  /* ---------- Rendu ---------- */
  function garderDefilements(){
    var g = {};
    document.querySelectorAll("[data-garde]").forEach(function(n){ g[n.getAttribute("data-garde")] = [n.scrollTop, n.scrollLeft]; });
    return g;
  }
  function rendreDefilements(g){
    document.querySelectorAll("[data-garde]").forEach(function(n){
      var v = g[n.getAttribute("data-garde")];
      if (v){ n.scrollTop = v[0]; n.scrollLeft = v[1]; }
    });
  }
  /* Un champ marqué data-saisie garde son texte, son curseur et le clavier du téléphone :
     le rendu attend que la saisie soit finie (relecture automatique, réponse du tableau). */
  function champActif(){ var f = document.activeElement; return f && f.hasAttribute && f.hasAttribute("data-saisie") ? f : null; }
  function rendreSiAttente(){ if (S.rendreEnAttente && !S.appui && !champActif()) rendre(); }
  function demanderRendu(){ S.rendreEnAttente = true; setTimeout(rendreSiAttente, 0); }
  function rendre(force){
    if (!force && champActif()){ S.rendreEnAttente = true; return; }
    S.rendreEnAttente = false;
    var y = window.scrollY, g = garderDefilements();
    /* Fiche ouverte par un lien direct : la liste derrière est celle de sa Prio. */
    if (S.fondAuto && D){
      var af = trouver(S.route.num);
      if (af && af.prio) S.fond = {nom:"prio", n:af.prio};
      S.fondAuto = false;
    }
    var h = $("entete");
    h.textContent = "";
    if (S.bureau) enteteBureau(h); else enteteMobile(h);
    var b = document.body;
    b.className = b.className.replace(/\bpage-\w+/g, "").trim();
    b.classList.add("page-" + pageActive().nom);
    b.classList.toggle("bureau", S.bureau);
    /* Pas de re-rendu de la page pendant la saisie des liens : le texte et le curseur restent en place. */
    var saisie = document.activeElement && document.activeElement.id === "saisie-liens" && pageActive().nom === "ajouter";
    if (!saisie){
      var c = $("contenu");
      c.textContent = "";
      try { c.appendChild(contenuPage()); }
      catch(e){
        if (window.console) console.error(e);
        c.appendChild(el("div", {classe:"ecran"}, [el("h2", {texte:"Affichage impossible"}), el("p", {classe:"gris", texte:String(e && e.message || e)})]));
      }
    }
    rendreOnglets();
    rendreBandeaux();
    rendreCouches();
    rendreDefilements(g);
    window.scrollTo(0, y);
  }

  /* ---------- Partage reçu d'une autre appli (Web Share Target, voir manifest.webmanifest) ---------- */
  var PARAMS_PARTAGE = ["partage_titre", "partage_texte", "partage_lien"];
  /* Lit ?partage_titre=…&partage_texte=…&partage_lien=…, nettoie l'adresse et prépare la page Ajouter.
     Les applis mettent souvent le lien dans le texte, parfois aussi dans url : extraireEntrees dédoublonne. */
  function lirePartage(){
    var q = (location.search || "").replace(/^\?/, ""), morceaux = [], reste = [], vu = false;
    q.split("&").forEach(function(p){
      if (!p) return;
      var i = p.indexOf("="), k = i < 0 ? p : p.slice(0, i), v = i < 0 ? "" : p.slice(i + 1);
      try { k = decodeURIComponent(k); } catch(e){}
      if (PARAMS_PARTAGE.indexOf(k) < 0){ reste.push(p); return; }
      vu = true;
      try { v = decodeURIComponent(v.replace(/\+/g, " ")); } catch(e){ v = ""; }
      v = v.trim();
      if (v) morceaux.push(v);
    });
    if (!vu) return null;
    /* 1. Adresse nettoyée tout de suite : un rechargement ne rejoue pas le partage.
          Les autres paramètres (test=1 en mode test) sont gardés. */
    var adr = lireAdresse();
    try { history.replaceState(null, "", location.pathname + (reste.length ? "?" + reste.join("&") : "") + "#ajouter" + (adr.cle ? "&cle=" + encodeURIComponent(adr.cle) : "")); } catch(e){}
    /* 2. Texte ajouté à la suite d'une saisie éventuelle. */
    /* Seuls les liens vont dans la zone ; un partage sans lien garde son texte (il ressortira INVALIDE). */
    var t = morceaux.join("\n"), liens = extraireEntrees(t);
    if (!t) return null;
    if (new RegExp(RE_LIEN.source, "i").test(t)){
      /* Un seul lien Leboncoin ou Bien'ici : le texte qui l'accompagne (titre de l'annonce) pré-remplit ses infos. */
      var reste = t.replace(new RegExp(RE_LIEN.source, "gi"), " ").replace(/\s+/g, " ").trim();
      if (liens.length === 1 && reste && siteIllisible(liens[0]) && !txt(S.ajout.infos[liens[0]])) S.ajout.infos[liens[0]] = reste.slice(0, MAX_INFOS);
      t = liens.join("\n");
    }
    S.ajout.texte = (S.ajout.texte.trim() ? S.ajout.texte.replace(/\s+$/, "") + "\n" : "") + t;
    S.ajout.resultats = null; S.ajout.coches = {}; S.ajout.fait = null;
    return t;
  }

  /* ---------- Démarrage ---------- */
  var mq = window.matchMedia("(min-width: 1024px)");
  S.bureau = mq.matches;
  function surChangementLargeur(){ S.bureau = mq.matches; S.tri = null; S.menu = false; rendre(); }
  if (mq.addEventListener) mq.addEventListener("change", surChangementLargeur); else mq.addListener(surChangementLargeur);

  var adr = lireAdresse();
  S.cle = adr.cle || lsGet(LS_CLE);
  if (adr.cle) lsSet(LS_CLE, adr.cle);
  /* Déploiement de test : #api=… n'est accepté qu'en dehors du site de production. */
  if (!PROD){
    if (adr.api && API_TEST.test(adr.api)) lsSet(LS_API, adr.api);
    var apiTest = lsGet(LS_API);
    if (apiTest && API_TEST.test(apiTest)){
      S.api = apiTest;
      document.body.appendChild(el("div", {classe:"badge-test", texte:"API de test"}));
    }
  }
  if (MODE_TEST) document.body.appendChild(el("div", {classe:"badge-test", texte:"Données de test"}));
  var partage = lirePartage();
  var cache = (MODE_TEST || S.cle) ? lireCache() : null;
  if (cache) appliquer(cache);
  window.addEventListener("hashchange", surRoute);
  surRoute();
  charger(true);
  /* Jamais d'envoi automatique : la vérification seulement, l'envoi reste un appui sur le bouton. */
  if (partage && (MODE_TEST || S.cle)) verifier();
  /* Mode test : contrôles lançables depuis la console. onhTests.partage() vérifie qu'aucun texte partagé ne contient la clé. */
  if (MODE_TEST) window.onhTests = {
    partage:function(){
      var fautifs = annonces().filter(function(a){ return !partageSur(textePartage(a)); }).map(function(a){ return a.num; });
      var r = {ok:!fautifs.length && !!annonces().length, annonces:annonces().length, fautifs:fautifs, exemple:annonces()[0] ? textePartage(annonces()[0]) : null};
      if (window.console) console.log("onhTests.partage", r.ok ? "OK" : "ÉCHEC", r);
      return r;
    },
    texte:function(num){ var a = trouver(num); return a ? textePartage(a) : null; },
    /* Journal et statut d'une annonce, pour vérifier une restauration ou une raison de corbeille. */
    journal:function(num){ return journalDe(num).map(function(e){ return {type:e.type, par:e.par || "", texte:e.texte}; }); },
    statut:function(num){ var a = trouver(num); return a ? {corbeille:!!a.corbeille, raison:a.raisonCorbeille || null, retrait:retraitVeille(a)} : null; }
  };

  /* Plusieurs personnes modifient le même tableau : relire au retour au premier plan, au plus toutes les 30 s. */
  document.addEventListener("visibilitychange", function(){ if (document.visibilityState === "visible") charger(false); });
  window.addEventListener("focus", function(){ charger(false); });
  window.addEventListener("online", function(){ if (S.echec) charger(true); });
  /* Pendant un appui (doigt ou souris), le rendu attend : sinon le bouton visé serait remplacé avant le clic. */
  document.addEventListener("pointerdown", function(){ S.appui = true; }, true);
  function finAppui(){ S.appui = false; setTimeout(rendreSiAttente, 350); }
  document.addEventListener("pointerup", finAppui, true);
  document.addEventListener("pointercancel", finAppui, true);
  document.addEventListener("focusout", function(){ setTimeout(rendreSiAttente, 0); });
  document.addEventListener("keydown", function(e){
    if (e.key !== "Escape") return;
    if (S.dialogue){ fermerDialogue(); return; }
    if (S.quiAime){ fermerQuiAime(); return; }
    if (S.tri || S.menu || S.choix){ S.tri = null; S.menu = false; S.choix = false; rendre(); }
    else if (S.route.nom === "fiche") fermerFiche();
  });
  document.addEventListener("click", function(e){
    if (S.tri === "menu" && !e.target.closest(".zone-tri")){ S.tri = null; rendre(); }
  });

  if ("serviceWorker" in navigator && location.protocol === "https:"){
    window.addEventListener("load", function(){ navigator.serviceWorker.register("sw.js").catch(function(){}); });
  }
})();
