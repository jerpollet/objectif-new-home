/* Recalcul après correction : Code.gs exécuté dans Node contre un tableau simulé (données fictives).
   node test/recalcul.test.js */
"use strict";
const fs = require("fs"), path = require("path"), assert = require("assert");
const src = fs.readFileSync(path.join(__dirname, "../apps-script/Code.gs"), "utf8");

function feuille(donnees){
  const f = {
    d:donnees,
    getLastRow:() => f.d.length, getLastColumn:() => f.d[0].length,
    getDataRange:() => f.getRange(1, 1, f.d.length, f.d[0].length),
    getRange:(l, c, n = 1, m = 1) => ({
      getValues:() => Array.from({length:n}, (_, i) => Array.from({length:m}, (_, j) => (f.d[l - 1 + i] || [])[c - 1 + j] ?? "")),
      getValue:() => (f.d[l - 1] || [])[c - 1] ?? "",
      setValue(v){ f.d[l - 1][c - 1] = v; return this; },
      setValues(v){ v.forEach((r, i) => { f.d[l - 1 + i] = f.d[l - 1 + i] || []; r.forEach((x, j) => { f.d[l - 1 + i][c - 1 + j] = x; }); }); return this; },
      getNumberFormat:() => "0", setNumberFormat(){ return this; }
    })
  };
  return f;
}
function monter(annonce, journal = []){
  const outils = "return {COLONNES, corriger_, recalculerCorrections, sansSujetsConnus_};";
  const onglets = {};
  const api = new Function("SpreadsheetApp", "Logger", "LockService", src + "\n" + outils)(
    {getActive:() => ({getSheetByName:n => onglets[n] || null}), flush(){}}, {log(){}}, {getScriptLock:() => ({waitLock(){}, releaseLock(){}})});
  const cles = api.COLONNES.map(c => c[0]);
  onglets.Annonces = feuille([api.COLONNES.map(c => c[1]), cles.map(k => annonce[k] ?? "")]);
  onglets.Journal = feuille([["Date", "N°", "Par", "Type", "Texte"], ...journal]);
  onglets.Rapport = feuille([["Dernière veille", new Date("2026-01-10T12:00:00Z")]]);
  onglets["Réglages"] = feuille([["Clé", "Valeur"], ["Plafond", 600000], ["Plafond max", 620000], ["Prio 2 cible", 570000],
    ["Critère", "≥ 100 m²"], ["Critère", "4 ch. ou 3 + bureau"], ["Critère", "Jardin ≤ 1 500 m²"], ["Critère", "DPE ≤ E"]]);
  return {api, onglets, lire:k => onglets.Annonces.d[1][cles.indexOf(k)]};
}
const BASE = {num:7, prio:2, commune:"Ville Exemple", quartier:"Quartier Exemple", prix:500000, surface:140, score:60, source:"Agence Exemple",
  vigilance:"DPE, garage, chambres et état non précisés\nRue passante", atouts:"140 m², 6 pièces", resume:"Maison fictive. Fiche illisible : DPE, chambres, garage et état restent à confirmer."};
let n = 0;
function test(nom, f){ f(); n++; console.log("ok  " + nom); }

test("infos complétées : score, vigilance, atouts, résumé, journal", () => {
  const t = monter(BASE), r = t.api.corriger_({num:7, champs:{chambres:4, dpe:"D", garage:true}});
  assert.equal(t.lire("score"), 76);
  assert.equal(t.lire("vigilance"), "État non précisé\nRue passante");
  assert.equal(t.lire("atouts"), "140 m², 6 pièces\nDPE D\nGarage\n4 chambres");
  assert.equal(t.lire("resume"), "Maison fictive. Fiche illisible : l'état reste à confirmer.");
  assert.deepEqual(r.journal.map(e => e.type), ["Correction", "Recalcul"]);
  assert.equal(r.annonce.score, 76);
});
test("aller-retour : effacer une info ramène le score de départ", () => {
  const t = monter(BASE);
  t.api.corriger_({num:7, champs:{dpe:"D"}});
  t.api.corriger_({num:7, champs:{dpe:null}});
  assert.equal(t.lire("score"), 60);
  assert.match(t.lire("vigilance"), /DPE non précisé/);
  assert.doesNotMatch(t.lire("atouts"), /DPE/);
});
test("une correction déjà recalculée n'est pas comptée deux fois", () => {
  const t = monter(BASE);
  t.api.corriger_({num:7, champs:{dpe:"D"}});
  t.api.recalculerCorrections();
  assert.equal(t.lire("score"), 65);
  t.api.corriger_({num:7, champs:{garage:true}});
  assert.equal(t.lire("score"), 68);
});
test("rattrapage : corrections d'avant la V3.12, seulement après la dernière veille", () => {
  const apres = [new Date("2026-01-10T13:00:00Z"), 7, "", "Correction", "Corrigé · Chambres : vide → 4 · DPE : vide → D"];
  const avant = [new Date("2026-01-09T13:00:00Z"), 7, "", "Correction", "Corrigé · Garage : vide → oui"];
  const t = monter(Object.assign({}, BASE, {chambres:4, dpe:"D", garage:"Oui"}), [avant, apres]);
  t.api.recalculerCorrections(); t.api.recalculerCorrections();
  assert.equal(t.lire("score"), 73);
});
test("DPE F : écart pour nos ajouts, pépite retirée", () => {
  const t = monter(Object.assign({}, BASE, {source:"Ajout de Exemple", pepite:"Oui"}));
  t.api.corriger_({num:7, champs:{dpe:"F"}});
  assert.match(t.lire("vigilance"), /^Écart : DPE F\n/);
  assert.equal(t.lire("pepite"), "");
  assert.equal(t.lire("score"), 50);
});
test("prix, état et charges", () => {
  const t = monter(Object.assign({}, BASE, {atouts:"Environ 537 500 € frais compris, sous le plafond indicatif de la Prio 2 (570 000 €)"}));
  const r = t.api.corriger_({num:7, champs:{prix:570000, etat:"À rénover", energieMin:1200, energieMax:1700, taxeFonciere:1500}});
  assert.match(t.lire("vigilance"), /^Environ 612 800 € frais compris : au-delà du budget de 600 000 €, dans la marge de 620 000 €/);
  assert.match(t.lire("vigilance"), /« À rénover » : travaux à chiffrer/);
  assert.doesNotMatch(t.lire("atouts"), /frais compris/);
  assert.equal(r.annonce.taxeFonciere, 1500);
  assert.throws(() => t.api.corriger_({num:7, champs:{etat:"Autre"}}), /État invalide/);
});
test("annonce à compléter : première note et titre", () => {
  const t = monter({num:7, prio:5, source:"Ajout de Exemple", score:0, titre:"Annonce n°1 à compléter",
    vigilance:"À compléter : site illisible, ouvrez l'annonce (manquent : prix, surface, commune…)"});
  t.api.corriger_({num:7, champs:{prix:300000}});
  assert.equal(t.lire("score"), 0);
  assert.match(t.lire("vigilance"), /manquent : surface, commune…/);
  t.api.corriger_({num:7, champs:{surface:120, commune:"Ville Exemple"}});
  assert.equal(t.lire("score"), 50);
  assert.equal(t.lire("titre"), "Annonce de 120 m² à Ville Exemple");
  assert.equal(t.lire("vigilance"), "Chambres, DPE, garage et état non précisés");
});
console.log(n + " tests passés");
