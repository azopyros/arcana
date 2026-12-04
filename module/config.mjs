/** Configuration du système Arcana. Les libellés sont des clés de traduction (lang/fr.json). */
export const ARCANA = {};

/** Compétences, rangées par groupe comme sur la carte de compétences. */
ARCANA.groupesCompetences = {
  physique: ["athletisme", "acrobaties", "escamotage", "precision"],
  social: ["persuasion", "tromperie", "intimidation", "perspicacite"],
  exploration: ["perception", "investigation", "survie", "discretion"],
  savoir: ["arcanes", "histoire", "nature", "medecine"]
};

ARCANA.competences = Object.fromEntries(
  Object.values(ARCANA.groupesCompetences).flat().map(c => [c, `ARCANA.Competence.${c}`])
);

/** Points max par compétence, et max avec l'aide d'un autre Personnage. */
ARCANA.pointsMax = 3;
ARCANA.pointsMaxAvecAide = 4;

/** Seuil de blessures de départ. */
ARCANA.seuilDeBase = 5;

/** Difficultés de référence. */
ARCANA.difficultes = {
  5: "ARCANA.DD.facile",
  10: "ARCANA.DD.normale",
  15: "ARCANA.DD.difficile",
  20: "ARCANA.DD.tresDifficile",
  25: "ARCANA.DD.presqueImpossible"
};

ARCANA.modesDeLancer = {
  normal: "ARCANA.Mode.normal",
  avantage: "ARCANA.Mode.avantage",
  desavantage: "ARCANA.Mode.desavantage"
};

/** Catégories de monstres, avec leur rang dans l'ordre du Round (le boss d'abord, les sbires en dernier). */
ARCANA.categoriesMonstre = {
  sbire: "ARCANA.Categorie.sbire",
  ennemi: "ARCANA.Categorie.ennemi",
  boss: "ARCANA.Categorie.boss"
};

ARCANA.initiative = {
  boss: 40,
  personnage: 30,
  ennemi: 20,
  sbire: 10
};

/** Types de créatures : originelles puis du Chaos. */
ARCANA.typesCreature = {
  artificiel: "ARCANA.TypeCreature.artificiel",
  bete: "ARCANA.TypeCreature.bete",
  dragon: "ARCANA.TypeCreature.dragon",
  humanoide: "ARCANA.TypeCreature.humanoide",
  mortVivant: "ARCANA.TypeCreature.mortVivant",
  plante: "ARCANA.TypeCreature.plante",
  aberration: "ARCANA.TypeCreature.aberration",
  celeste: "ARCANA.TypeCreature.celeste",
  elementaire: "ARCANA.TypeCreature.elementaire",
  fee: "ARCANA.TypeCreature.fee",
  fielon: "ARCANA.TypeCreature.fielon",
  monstruosite: "ARCANA.TypeCreature.monstruosite"
};

/** Tags d'arme. */
ARCANA.tagsArme = {
  legere: "ARCANA.Tag.legere",
  lourde: "ARCANA.Tag.lourde",
  deuxMains: "ARCANA.Tag.deuxMains",
  deJet: "ARCANA.Tag.deJet",
  distance: "ARCANA.Tag.distance"
};

/** Emplacements en main. */
ARCANA.emplacements = {
  "": "ARCANA.Emplacement.aucun",
  primaire: "ARCANA.Emplacement.primaire",
  secondaire: "ARCANA.Emplacement.secondaire"
};

ARCANA.categoriesArmure = {
  bouclier: "ARCANA.Armure.bouclier",
  legere: "ARCANA.Armure.legere",
  lourde: "ARCANA.Armure.lourde"
};

/** Les trois types de Talent. */
ARCANA.categoriesTalent = {
  competence: "ARCANA.TalentCategorie.competence",
  atout: "ARCANA.TalentCategorie.atout",
  capacite: "ARCANA.TalentCategorie.capacite"
};

/** Images par défaut des nouveaux documents : les icônes peintes livrées avec Foundry. */
ARCANA.images = {
  personnage: "icons/environment/people/commoner.webp",
  monstre: "icons/creatures/abilities/mouth-teeth-sharp.webp",
  origine: "icons/sundries/flags/banner-worn-green.webp",
  talent: "icons/magic/symbols/runes-star-orange.webp",
  arme: "icons/weapons/swords/sword-guard.webp",
  armure: "icons/equipment/chest/breastplate-layered-leather-brown.webp",
  objet: "icons/containers/bags/pack-simple-leather-tan.webp"
};

/**
 * Couleurs de l'anneau des tokens (anneaux dynamiques de Foundry), tirées du design system.
 * Sur une carte de jeu souvent sombre, on prend les teintes claires (thème Candlelight) pour qu'elles se voient.
 */
ARCANA.anneaux = {
  fond: "#1c1712",
  personnage: "#c9a55a",   // or : les Personnages des joueurs
  pnj: "#7fb3b5",          // arcane : les Personnages non joueurs
  sbire: "#b9aa92",        // encre pâle : les sbires
  ennemi: "#d97068",       // oxblood clair : les ennemis
  boss: "#8c2f2b"          // oxblood profond : le boss
};

/** Compendiums du système, remplis depuis les fichiers de `donnees/`. */
ARCANA.compendiums = ["origines", "talents", "armes", "armures", "equipement", "bestiaire", "talents-monstres"];

/** Manœuvres achetables avec un succès (rappel affiché sur les cartes de chat). */
ARCANA.manoeuvres = {
  desarmer: "ARCANA.Manoeuvre.desarmer",
  renverser: "ARCANA.Manoeuvre.renverser",
  repousser: "ARCANA.Manoeuvre.repousser",
  feinter: "ARCANA.Manoeuvre.feinter",
  intimider: "ARCANA.Manoeuvre.intimider",
  balayage: "ARCANA.Manoeuvre.balayage"
};
