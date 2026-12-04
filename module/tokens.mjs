import { lancerReserve } from "./rolls.mjs";
import { changerBlessures, depenserCubeGris } from "./actions.mjs";
import { ARCANA } from "./config.mjs";

/* -------------------------------------------- */
/*  Les tokens ne pivotent pas                  */
/* -------------------------------------------- */

/** Un token reste toujours tourné vers le haut : pas de rotation automatique en se déplaçant. */
export function bloquerRotation() {
  Hooks.on("preMoveToken", (token, movement) => {
    movement.autoRotate = false;
  });
  Hooks.on("preCreateToken", (token) => {
    token.updateSource({ lockRotation: true, rotation: 0 });
  });
}

/** Au démarrage (MJ) : redresse les tokens existants et verrouille leur rotation. */
export async function redresserTokens() {
  if ( !game.user.isGM ) return;
  for ( const scene of game.scenes ) {
    const maj = scene.tokens.filter(t => t.rotation || !t.lockRotation)
      .map(t => ({ _id: t.id, rotation: 0, lockRotation: true }));
    if ( maj.length ) await scene.updateEmbeddedDocuments("Token", maj);
  }
  const acteurs = game.actors.filter(a => !a.prototypeToken.lockRotation)
    .map(a => ({ _id: a.id, "prototypeToken.lockRotation": true }));
  if ( acteurs.length ) await Actor.implementation.updateDocuments(acteurs);
}

/* -------------------------------------------- */
/*  Anneaux dynamiques                          */
/* -------------------------------------------- */

/**
 * Token Arcana : la couleur de son anneau dit qui il est (Personnage, PNJ, sbire, ennemi, boss),
 * et l'anneau pulse quand le Personnage est à terre ou le monstre abattu.
 * Une couleur choisie à la main dans la configuration du token reste prioritaire.
 */
export class ArcanaToken extends foundry.canvas.placeables.Token {
  getRingColors() {
    const actor = this.actor;
    const choisies = this.document.ring.colors;
    const couleurs = {};
    if ( !actor ) return couleurs;
    const cle = actor.type === "personnage" ? (actor.system.pnj ? "pnj" : "personnage") : actor.system.categorie;
    const { Color } = foundry.utils;
    if ( !choisies.ring && ARCANA.anneaux[cle] ) couleurs.ring = Color.from(ARCANA.anneaux[cle]);
    if ( !choisies.background ) couleurs.background = Color.from(ARCANA.anneaux.fond);
    return couleurs;
  }

  getRingEffects() {
    const effets = super.getRingEffects();
    const s = this.actor?.system;
    if ( s?.aTerre || s?.abattu ) effets.push(foundry.canvas.placeables.tokens.TokenRing.effects.RING_PULSE);
    return effets;
  }
}

/**
 * Shader d'anneau qui découpe l'image du token en cercle, juste à l'intérieur de l'anneau.
 * Foundry dessine l'image par-dessus l'anneau sans la découper : pensé pour des portraits détourés,
 * il laisserait une icône carrée et opaque cacher l'anneau. Ici, toute image fonctionne.
 */
// Foundry place l'anneau à partir des 2/3 du rayon (voir l'article « Dynamic Token Rings »).
const RAYON_SUJET = 0.68;
const TokenRingSamplerShader = foundry.canvas.rendering.shaders.TokenRingSamplerShader;
export class ArcanaTokenRingShader extends TokenRingSamplerShader {
  static classPluginName = "arcanaTokenRingBatch";

  static _batchFragmentShader = TokenRingSamplerShader._batchFragmentShader.replace(
    "vec4 processedColor = processTokenColor(alphaAdjustedColor);",
    `vec4 processedColor = processTokenColor(alphaAdjustedColor);
    processedColor *= 1.0 - smoothstep(${RAYON_SUJET - 0.02}, ${RAYON_SUJET}, dist);`
  );
}

/** Toutes les configurations d'anneau utilisent le shader Arcana. */
export function activerShaderAnneau() {
  Hooks.on("initializeDynamicTokenRingConfig", anneaux => {
    for ( const id of anneaux.configIDs ) anneaux.getConfig(id).framework.shaderClass = ArcanaTokenRingShader;
  });
}

/** Réglages d'anneau à donner aux tokens Arcana. */
export const ANNEAU = { enabled: true, subject: { scale: 1 } };

/**
 * Échelle de l'image des tokens : l'anneau dynamique garde une marge dans sa case ;
 * à 1,18 il la remplit presque. Le token occupe toujours exactement sa case (déplacement, sélection).
 */
export const ECHELLE_JETON = 1.18;

/** Une fois (MJ) : agrandit l'image des acteurs et tokens existants restés à l'échelle 1. */
export async function agrandirJetons() {
  if ( !game.user.isGM || game.settings.get("arcana", "jetonsAgrandis") ) return;
  const echelle = { scaleX: ECHELLE_JETON, scaleY: ECHELLE_JETON };
  const aLEchelle1 = texture => (texture.scaleX === 1) && (texture.scaleY === 1);
  const acteurs = game.actors.filter(a => ["personnage", "monstre"].includes(a.type) && aLEchelle1(a.prototypeToken.texture))
    .map(a => ({ _id: a.id, "prototypeToken.texture": echelle }));
  if ( acteurs.length ) await Actor.implementation.updateDocuments(acteurs);
  for ( const scene of game.scenes ) {
    const tokens = scene.tokens.filter(t => t.actor && aLEchelle1(t.texture)).map(t => ({ _id: t.id, texture: echelle }));
    if ( tokens.length ) await scene.updateEmbeddedDocuments("Token", tokens);
  }
  await game.settings.set("arcana", "jetonsAgrandis", true);
}

/** Au démarrage (MJ) : active l'anneau sur les acteurs et les tokens du monde qui ne l'ont pas encore. */
export async function activerAnneaux() {
  if ( !game.user.isGM || game.settings.get("arcana", "anneauxActives") ) return;
  const acteurs = game.actors.filter(a => ["personnage", "monstre"].includes(a.type) && !a.prototypeToken.ring.enabled)
    .map(a => ({ _id: a.id, "prototypeToken.ring.enabled": true }));
  if ( acteurs.length ) await Actor.implementation.updateDocuments(acteurs);
  for ( const scene of game.scenes ) {
    const tokens = scene.tokens.filter(t => t.actor && !t.ring.enabled).map(t => ({ _id: t.id, "ring.enabled": true }));
    if ( tokens.length ) await scene.updateEmbeddedDocuments("Token", tokens);
  }
  // Une seule fois : si le MJ désactive ensuite un anneau à la main, on le laisse.
  await game.settings.set("arcana", "anneauxActives", true);
}

/* -------------------------------------------- */
/*  Pastilles sur les tokens                    */
/* -------------------------------------------- */

const ROUGE = 0x8c2f2b;
const VELIN = 0xf4ecdc;

/**
 * Dessine sur le token ses blessures (cubes rouges, visibles de tous comme à la table). Le seuil reste secret.
 */
function dessinerPastilles(token) {
  const actor = token.actor;
  if ( !actor || !["personnage", "monstre"].includes(actor.type) ) return;
  if ( !token.arcanaPastilles || token.arcanaPastilles.destroyed ) {
    token.arcanaPastilles = token.addChild(new PIXI.Container());
  }
  const conteneur = token.arcanaPastilles;
  for ( const enfant of conteneur.removeChildren() ) enfant.destroy();

  const taille = Math.max(16, Math.round(canvas.grid.size * 0.25));
  // Les pastilles sont posées sur le bord bas de l'anneau, en diagonale (à 45°), comme des sceaux.
  const diagonale = 0.44 * 0.7071;
  const pastille = (valeur, couleur, cote) => {
    const g = new PIXI.Graphics();
    g.lineStyle(2, VELIN, 1).beginFill(couleur, 1).drawRoundedRect(0, 0, taille, taille, 4).endFill();
    const cx = token.w * (0.5 + cote * diagonale);
    const cy = token.h * (0.5 + diagonale);
    g.position.set(cx - (taille / 2), cy - (taille / 2));
    const texte = new PIXI.Text(String(valeur), {
      fontFamily: "IBM Plex Sans Condensed, Arial Narrow, sans-serif",
      fontSize: Math.round(taille * 0.7),
      fontWeight: "600",
      fill: VELIN
    });
    texte.resolution = 3;
    texte.anchor.set(0.5);
    texte.position.set(taille / 2, taille / 2);
    g.addChild(texte);
    conteneur.addChild(g);
  };

  const { value } = actor.system.blessures;
  if ( value > 0 ) pastille(value, ROUGE, 1);
  // Les cubes gris ne sont pas affichés sur le token : ils sont dans la barre de jeu du joueur.
}

export function activerPastilles() {
  Hooks.on("drawToken", dessinerPastilles);
  Hooks.on("refreshToken", (token, flags) => {
    if ( flags.refreshState || flags.refreshSize || flags.refreshBars ) dessinerPastilles(token);
  });
  // Blessures, catégorie, PNJ : les pastilles et l'anneau (couleur, pulsation) suivent l'acteur.
  const redessiner = actor => {
    for ( const token of actor?.getActiveTokens?.() ?? [] ) {
      dessinerPastilles(token);
      token.renderFlags.set({ refreshRingVisuals: true });
    }
  };
  Hooks.on("updateActor", redessiner);
  for ( const hook of ["createItem", "updateItem", "deleteItem"] ) {
    Hooks.on(hook, item => redessiner(item.parent));
  }
}

/* -------------------------------------------- */
/*  Actions rapides autour du token sélectionné */
/* -------------------------------------------- */

/**
 * Quand un seul token est sélectionné, des boutons l'entourent :
 * à gauche, ajouter ou retirer une blessure ; à droite, dépenser un cube gris et attaquer.
 * Les boutons vivent dans le calque #hud, qui suit déjà le zoom et le défilement de la scène.
 */
export class ActionsRapides {
  /** @type {HTMLElement|null} */
  element = null;

  /** @type {Token|null} */
  token = null;

  get actif() {
    return game.settings.get("arcana", "actionsRapides");
  }

  /** Le token concerné : un seul token contrôlé, dont on possède l'acteur. */
  choisir() {
    const controles = canvas.ready ? canvas.tokens.controlled : [];
    const token = controles.length === 1 ? controles[0] : null;
    const actor = token?.actor;
    if ( !actor?.isOwner || !["personnage", "monstre"].includes(actor.type) ) return null;
    return token;
  }

  rafraichir() {
    this.token = this.actif ? this.choisir() : null;
    if ( !this.token ) return this.fermer();
    this.construire();
    this.placer();
  }

  fermer() {
    this.element?.remove();
    this.element = null;
  }

  /** Les boutons, selon le type d'acteur. */
  construire() {
    const actor = this.token.actor;
    const s = actor.system;
    const t = cle => game.i18n.localize(cle);
    const bouton = ({ action, icone, titre, img, texte, classe = "", id = "", desactive = false }) => `
      <button type="button" class="action-rapide ${classe}" data-action="${action}" ${id ? `data-item-id="${id}"` : ""}
              data-tooltip="${foundry.utils.escapeHTML(titre)}" aria-label="${foundry.utils.escapeHTML(titre)}" ${desactive ? "disabled" : ""}>
        ${img ? `<img src="${img}" alt="">` : `<i class="${icone}" inert></i>`}
        ${texte !== undefined ? `<span class="compte">${texte}</span>` : ""}
      </button>`;

    const gauche = [
      bouton({ action: "blessurePlus", icone: "fa-solid fa-droplet", titre: t("ARCANA.Rapide.blessurePlus"), classe: "rouge", texte: s.blessures.value }),
      bouton({ action: "blessureMoins", icone: "fa-solid fa-hand-holding-medical", titre: t("ARCANA.Rapide.blessureMoins"), desactive: s.blessures.value <= 0 })
    ];
    const droite = [];
    if ( actor.type === "personnage" ) {
      // À gauche, avec les blessures : un cube gris s'utilise à la place d'une blessure.
      if ( s.armure.max ) {
        gauche.push(bouton({ action: "cubeGris", icone: "fa-solid fa-shield-halved", titre: t("ARCANA.UtiliserCubeGris"),
          classe: "gris", texte: s.armure.value, desactive: s.armure.value <= 0 }));
      }
      for ( const arme of actor.items.filter(i => (i.type === "arme") && i.system.emplacement) ) {
        droite.push(bouton({ action: "attaque", img: arme.img, id: arme.id, classe: "attaque de",
          titre: `${arme.name} · ${s.reserve(arme.system.competence)} ${t("ARCANA.Des")}`, texte: s.reserve(arme.system.competence),
          desactive: !arme.system.utilisable }));
      }
      if ( s.arcaniste ) {
        droite.push(bouton({ action: "arcanes", icone: "fa-solid fa-wand-sparkles", classe: "arcane de",
          titre: `${t("ARCANA.ReserveArcanes")} · ${s.reserve("arcanes")} ${t("ARCANA.Des")}`, texte: s.reserve("arcanes") }));
      }
    } else {
      droite.push(bouton({ action: "attaqueMonstre", icone: "fa-solid fa-dice-d6", classe: "attaque de",
        titre: `${t("ARCANA.Attaque")} · ${s.attaque} ${t("ARCANA.Des")}`, texte: s.attaque }));
    }

    if ( !this.element ) {
      this.element = document.createElement("div");
      this.element.id = "arcana-actions-rapides";
      this.element.classList.add("arcana");
      this.element.addEventListener("click", this.#onClick.bind(this));
      document.getElementById("hud")?.append(this.element);
    }
    this.element.innerHTML = `<div class="colonne gauche">${gauche.join("")}</div><div class="colonne droite">${droite.join("")}</div>`;
  }

  /** Aligne les boutons sur le token, en coordonnées de scène (le calque #hud est déjà transformé). */
  placer() {
    if ( !this.element || !this.token ) return;
    const { x, y, w, h } = this.token;
    Object.assign(this.element.style, {
      left: `${x}px`,
      top: `${y}px`,
      width: `${w}px`,
      height: `${h}px`,
      "--taille-bouton": `${Math.max(28, Math.round(canvas.grid.size * 0.36))}px`
    });
  }

  async #onClick(event) {
    const bouton = event.target.closest("button[data-action]");
    if ( !bouton || !this.token ) return;
    event.preventDefault();
    event.stopPropagation();
    const actor = this.token.actor;
    const s = actor.system;
    switch ( bouton.dataset.action ) {
      case "blessurePlus":
        return changerBlessures(actor, 1);
      case "blessureMoins":
        return changerBlessures(actor, -1);
      case "cubeGris":
        return depenserCubeGris(actor);
      case "attaque": {
        const arme = actor.items.get(bouton.dataset.itemId);
        if ( !arme ) return;
        return lancerReserve({ actor, titre: arme.name, des: s.reserve(arme.system.competence),
          competence: arme.system.competence, arme });
      }
      case "arcanes":
        return lancerReserve({ actor, titre: game.i18n.localize("ARCANA.ReserveArcanes"),
          des: s.reserve("arcanes"), competence: "arcanes" });
      case "attaqueMonstre":
        return lancerReserve({ actor, titre: actor.name, des: s.attaque, critique: false });
    }
  }

  static activer() {
    const actions = new this();
    game.arcana.actionsRapides = actions;
    const rafraichir = foundry.utils.debounce(() => actions.rafraichir(), 50);
    Hooks.on("controlToken", rafraichir);
    Hooks.on("canvasReady", () => { actions.fermer(); rafraichir(); });
    Hooks.on("refreshToken", (token, flags) => {
      if ( (token === actions.token) && (flags.refreshPosition || flags.refreshSize) ) actions.placer();
    });
    Hooks.on("deleteToken", rafraichir);
    const concerne = actor => actor && (actor === actions.token?.actor);
    Hooks.on("updateActor", actor => { if ( concerne(actor) ) rafraichir(); });
    for ( const hook of ["createItem", "updateItem", "deleteItem"] ) {
      Hooks.on(hook, item => { if ( concerne(item.parent) ) rafraichir(); });
    }
  }
}
