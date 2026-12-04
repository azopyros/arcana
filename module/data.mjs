import { ARCANA } from "./config.mjs";

const {
  BooleanField, HTMLField, NumberField, SchemaField, StringField
} = foundry.data.fields;

/** Un entier positif ou nul. */
const entier = (initial = 0, options = {}) =>
  new NumberField({ required: true, nullable: false, integer: true, min: 0, initial, ...options });

/* -------------------------------------------- */
/*  Acteurs                                     */
/* -------------------------------------------- */

/**
 * Personnage, joueur ou non joueur.
 * Les blessures sont des cubes rouges. Le seuil (`blessures.max`) est calculé :
 * 5, plus les bonus des Talents sans Cicatrice, plus un bonus libre.
 */
export class PersonnageData extends foundry.abstract.TypeDataModel {
  static defineSchema() {
    const competences = Object.fromEntries(
      Object.keys(ARCANA.competences).map(c => [c, entier(0, { max: ARCANA.pointsMax })])
    );
    return {
      pnj: new BooleanField({ initial: false }),
      competences: new SchemaField(competences),
      blessures: new SchemaField({
        value: entier(0)
      }),
      seuilBonus: new NumberField({ required: true, nullable: false, integer: true, initial: 0 }),
      armure: new SchemaField({
        depenses: entier(0),
        bonus: entier(0)
      }),
      ressources: entier(5),
      biographie: new HTMLField()
    };
  }

  prepareDerivedData() {
    const items = this.parent.items;

    // Cartes : une Origine, des Talents. Un Talent sous une Cicatrice ne compte plus.
    this.origine = items.find(i => i.type === "origine") ?? null;
    this.talents = items.filter(i => i.type === "talent");
    const actifs = this.talents.filter(t => !t.system.cicatrice);
    const somme = cle => actifs.reduce((total, t) => total + (t.system[cle] ?? 0), 0);
    this.arcaniste = actifs.some(t => t.system.arcaniste);
    this.deuxArmes = actifs.some(t => t.system.deuxArmes);

    this.blessures.max = Math.max(1, ARCANA.seuilDeBase + this.seuilBonus + somme("bonusSeuil"));

    // Cubes gris : armures portées et bouclier tenu s'additionnent, plus Maîtrise d'armure.
    const armures = items.filter(i => (i.type === "armure") && i.system.equipee);
    const max = armures.reduce((total, a) => total + a.system.cubes, 0) + this.armure.bonus
      + (armures.length ? somme("bonusCubes") : 0);
    this.armure.max = max;
    this.armure.value = Math.max(0, max - this.armure.depenses);
    this.armureLourde = armures.some(a => a.system.categorie === "lourde");

    // Points effectifs : une armure lourde retire 1 point en Discrétion.
    this.points = { ...this.competences };
    if ( this.armureLourde ) this.points.discretion = Math.max(0, this.points.discretion - 1);

    this.aTerre = this.blessures.value >= this.blessures.max;
    this.initiative = ARCANA.initiative.personnage;

    // Combat à deux armes : deux armes Légères en main.
    const enMain = items.filter(i => (i.type === "arme") && i.system.emplacement);
    this.deuxArmesLegeres = (enMain.length >= 2) && enMain.every(a => a.system.legere);
  }

  /** Bonus d'un Test : +2 par point. */
  bonusTest(competence) {
    return 2 * (this.points[competence] ?? 0);
  }

  /** Réserve de combat : 1 dé plus 1 dé par point. */
  reserve(competence) {
    return 1 + (this.points[competence] ?? 0);
  }
}

/** Monstre : sbire, ennemi ou boss. `blessures.max` correspond aux points de vie. */
export class MonstreData extends foundry.abstract.TypeDataModel {
  static LOCALIZATION_PREFIXES = ["ARCANA.Monstre"];

  static defineSchema() {
    return {
      categorie: new StringField({ required: true, choices: ARCANA.categoriesMonstre, initial: "ennemi" }),
      typeCreature: new StringField({ required: true, choices: ARCANA.typesCreature, initial: "humanoide" }),
      blessures: new SchemaField({
        value: entier(0),
        max: entier(2, { min: 1 })
      }),
      attaque: entier(2, { min: 1 }),
      description: new HTMLField(),
      // Anciens champs : les Talents sont désormais des cartes. Gardés pour la migration (voir migrations.mjs).
      cuirasse: entier(0),
      meute: new BooleanField({ initial: false }),
      intrepide: new BooleanField({ initial: false }),
      volant: new BooleanField({ initial: false }),
      talents: new HTMLField()
    };
  }

  prepareDerivedData() {
    this.abattu = this.blessures.value >= this.blessures.max;
    this.initiative = ARCANA.initiative[this.categorie] ?? ARCANA.initiative.ennemi;

    // Cuirassé vient des cartes Talent (sans Cicatrice) : chaque carte dit combien de dés elle annule.
    const talents = this.parent.items.filter(i => (i.type === "talent") && !i.system.cicatrice);
    this.cuirasse += talents.reduce((total, t) => total + t.system.cuirasse, 0);
  }
}

/* -------------------------------------------- */
/*  Objets                                      */
/* -------------------------------------------- */

/** Champs communs : prix en Ressources et description. */
class ObjetBaseData extends foundry.abstract.TypeDataModel {
  static defineSchema() {
    return {
      prix: entier(0),
      description: new HTMLField()
    };
  }
}

export class ArmeData extends ObjetBaseData {
  static LOCALIZATION_PREFIXES = ["ARCANA.Arme"];

  static defineSchema() {
    return {
      ...super.defineSchema(),
      competence: new StringField({ required: true, choices: ARCANA.competences, initial: "athletisme" }),
      portee: new StringField({ required: true, blank: true, initial: "Mêlée 1 m" }),
      legere: new BooleanField({ initial: false }),
      lourde: new BooleanField({ initial: false }),
      deuxMains: new BooleanField({ initial: false }),
      deJet: new BooleanField({ initial: false }),
      distance: new BooleanField({ initial: false }),
      emplacement: new StringField({ required: true, blank: true, choices: ARCANA.emplacements, initial: "" }),
      affutee: new BooleanField({ initial: false }),
      enchantement: new HTMLField()
    };
  }

  get tags() {
    return Object.entries(ARCANA.tagsArme).filter(([k]) => this[k]).map(([, label]) => game.i18n.localize(label));
  }

  /** Une arme À distance ne peut pas être utilisée avec une armure lourde. */
  get utilisable() {
    const actor = this.parent.actor;
    return !(this.distance && actor?.system.armureLourde);
  }
}

export class ArmureData extends ObjetBaseData {
  static LOCALIZATION_PREFIXES = ["ARCANA.ArmureItem"];

  static defineSchema() {
    return {
      ...super.defineSchema(),
      categorie: new StringField({ required: true, choices: ARCANA.categoriesArmure, initial: "legere" }),
      cubes: entier(1),
      equipee: new BooleanField({ initial: false }),
      particularite: new StringField({ required: true, blank: true }),
      enchantement: new HTMLField()
    };
  }
}

/* -------------------------------------------- */
/*  Cartes de Personnage : Origine et Talents   */
/* -------------------------------------------- */

/** Origine : le milieu où le Personnage a grandi, et la capacité qu'il en hérite. */
export class OrigineData extends foundry.abstract.TypeDataModel {
  static defineSchema() {
    return {
      accroche: new StringField({ required: true, blank: true }),
      capacite: new StringField({ required: true, blank: true }),
      effet: new HTMLField()
    };
  }
}

/** Talent : de compétence, d'atout ou de capacité. Une Cicatrice le désactive pour toujours. */
export class TalentData extends foundry.abstract.TypeDataModel {
  static defineSchema() {
    return {
      categorie: new StringField({ required: true, choices: ARCANA.categoriesTalent, initial: "capacite" }),
      accroche: new StringField({ required: true, blank: true }),
      capacite: new StringField({ required: true, blank: true }),
      effet: new HTMLField(),
      cicatrice: new BooleanField({ initial: false }),
      bonusSeuil: entier(0),
      bonusCubes: entier(0),
      cuirasse: entier(0),
      arcaniste: new BooleanField({ initial: false }),
      deuxArmes: new BooleanField({ initial: false })
    };
  }
}

export class ObjetData extends ObjetBaseData {
  static LOCALIZATION_PREFIXES = ["ARCANA.Objet"];

  static defineSchema() {
    return {
      ...super.defineSchema(),
      effet: new StringField({ required: true, blank: true }),
      quantite: entier(1),
      legere: new BooleanField({ initial: false })
    };
  }
}
