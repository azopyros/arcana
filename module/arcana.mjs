/**
 * Arcana — un jeu de rôle de magie et de conséquences.
 * Point d'entrée du système pour Foundry VTT v14.
 */
import { ARCANA } from "./config.mjs";
import { ArmeData, ArmureData, MonstreData, ObjetData, OrigineData, PersonnageData, TalentData } from "./data.mjs";
import { ArcanaItemSheet, MonstreSheet, PersonnageSheet } from "./sheets.mjs";
import { activerCarteDeChat, infligerBlessures, lancerReserve, lancerTest } from "./rolls.mjs";
import { montrerCarte } from "./cartes.mjs";
import { BarreDeJeu } from "./hud.mjs";
import { construireCompendiums } from "./compendiums.mjs";
import {
  ANNEAU, ActionsRapides, ArcanaToken, ECHELLE_JETON, activerAnneaux, activerPastilles, activerShaderAnneau, agrandirJetons,
  bloquerRotation, redresserTokens
} from "./tokens.mjs";
import { activerInterface } from "./interface.mjs";
import { migrerIcones, migrerTalentsMonstres } from "./migrations.mjs";

const { DocumentSheetConfig } = foundry.applications.apps;
const { loadTemplates } = foundry.applications.handlebars;

const IMAGES = ARCANA.images;

Hooks.once("init", () => {
  CONFIG.ARCANA = ARCANA;
  game.arcana = { lancerTest, lancerReserve, infligerBlessures, montrerCarte, construireCompendiums };

  Object.assign(CONFIG.Actor.dataModels, {
    personnage: PersonnageData,
    monstre: MonstreData
  });
  Object.assign(CONFIG.Item.dataModels, {
    origine: OrigineData,
    talent: TalentData,
    arme: ArmeData,
    armure: ArmureData,
    objet: ObjetData
  });

  // Tokens à anneau dynamique, coloré selon le Personnage ou la catégorie du monstre.
  CONFIG.Token.objectClass = ArcanaToken;
  activerShaderAnneau();

  // L'ordre du Round est fixe : boss, Personnages, ennemis, sbires (voir ARCANA.initiative).
  CONFIG.Combat.initiative = { formula: "@initiative", decimals: 0 };

  CONFIG.Actor.trackableAttributes = {
    personnage: { bar: ["blessures"], value: ["ressources"] },
    monstre: { bar: ["blessures"], value: [] }
  };

  DocumentSheetConfig.registerSheet(Actor, "arcana", PersonnageSheet, {
    types: ["personnage"], makeDefault: true, label: "ARCANA.Fiche.personnage"
  });
  DocumentSheetConfig.registerSheet(Actor, "arcana", MonstreSheet, {
    types: ["monstre"], makeDefault: true, label: "ARCANA.Fiche.monstre"
  });
  DocumentSheetConfig.registerSheet(Item, "arcana", ArcanaItemSheet, {
    types: ["origine", "talent", "arme", "armure", "objet"], makeDefault: true, label: "ARCANA.Fiche.objet"
  });

  game.settings.register("arcana", "afficherMain", {
    name: "ARCANA.Reglage.afficherMain",
    hint: "ARCANA.Reglage.afficherMainAide",
    scope: "client",
    config: true,
    type: Boolean,
    default: true,
    requiresReload: true
  });
  game.settings.register("arcana", "mainOuverte", {
    scope: "client",
    config: false,
    type: Boolean,
    default: true
  });
  game.settings.register("arcana", "masquerMacros", {
    name: "ARCANA.Reglage.masquerMacros",
    hint: "ARCANA.Reglage.masquerMacrosAide",
    scope: "client",
    config: true,
    type: Boolean,
    default: true,
    onChange: masquer => document.body.classList.toggle("arcana-sans-macros", masquer)
  });
  game.settings.register("arcana", "actionsRapides", {
    name: "ARCANA.Reglage.actionsRapides",
    hint: "ARCANA.Reglage.actionsRapidesAide",
    scope: "client",
    config: true,
    type: Boolean,
    default: true,
    onChange: () => game.arcana.actionsRapides?.rafraichir()
  });

  game.settings.register("arcana", "anneauxActives", {
    scope: "world",
    config: false,
    type: Boolean,
    default: false
  });
  game.settings.register("arcana", "jetonsAgrandis", {
    scope: "world",
    config: false,
    type: Boolean,
    default: false
  });

  bloquerRotation();
  activerPastilles();
  activerInterface();

  return loadTemplates({ "arcana.carte": "systems/arcana/templates/partials/carte.hbs" });
});

Hooks.once("ready", () => {
  document.body.classList.toggle("arcana-sans-macros", game.settings.get("arcana", "masquerMacros"));
  BarreDeJeu.activer();
  ActionsRapides.activer();
  redresserTokens();
  migrerTalentsMonstres().then(migrerIcones).then(activerAnneaux).then(agrandirJetons);
});

/** Image par défaut selon le type, si aucune n'a été choisie ; le token d'un acteur reprend son image. */
function imageParDefaut(doc, data) {
  const img = IMAGES[doc.type];
  if ( img && !data.img ) doc.updateSource({ img });
  if ( (doc.documentName === "Actor") && !data.prototypeToken?.texture?.src ) {
    doc.updateSource({ "prototypeToken.texture.src": doc.img });
  }
}
Hooks.on("preCreateActor", imageParDefaut);
Hooks.on("preCreateItem", imageParDefaut);

/** Aucun token ne pivote, tous ont un anneau. Les Personnages ont un token lié et amical ; les monstres non. */
Hooks.on("preCreateActor", (actor, data) => {
  actor.updateSource({ "prototypeToken.lockRotation": true });
  if ( !foundry.utils.hasProperty(data, "prototypeToken.ring.enabled") ) {
    actor.updateSource({ "prototypeToken.ring": ANNEAU });
  }
  if ( !foundry.utils.hasProperty(data, "prototypeToken.texture.scaleX") ) {
    actor.updateSource({ "prototypeToken.texture.scaleX": ECHELLE_JETON, "prototypeToken.texture.scaleY": ECHELLE_JETON });
  }
  if ( actor.type !== "personnage" ) return;
  actor.updateSource({
    "prototypeToken.actorLink": true,
    "prototypeToken.disposition": CONST.TOKEN_DISPOSITIONS.FRIENDLY
  });
});

Hooks.on("renderChatMessageHTML", activerCarteDeChat);
