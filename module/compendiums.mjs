import { ARCANA } from "./config.mjs";
import { ECHELLE_JETON } from "./tokens.mjs";

/**
 * Reconstruit les compendiums du système à partir des fichiers `donnees/<nom>.json`.
 * Les fichiers font foi : on corrige le JSON, puis on relance cette fonction (MJ uniquement).
 * Les identifiants (_id) sont fixes, donc les liens vers les entrées restent valides.
 * @param {string[]} [noms]   Les compendiums à reconstruire (tous par défaut)
 */
export async function construireCompendiums(noms = ARCANA.compendiums) {
  if ( !game.user.isGM ) {
    ui.notifications.error("ARCANA.Notification.mjSeulement", { localize: true });
    return;
  }

  for ( const nom of noms ) {
    const pack = game.packs.get(`arcana.${nom}`);
    if ( !pack ) {
      ui.notifications.error(game.i18n.format("ARCANA.Notification.compendiumIntrouvable", { nom }));
      continue;
    }

    const reponse = await fetch(`systems/arcana/donnees/${nom}.json`, { cache: "no-store" });
    if ( !reponse.ok ) {
      ui.notifications.error(game.i18n.format("ARCANA.Notification.donneesIntrouvables", { nom }));
      continue;
    }
    let entrees = await reponse.json();
    const classe = pack.documentClass;

    // Monstres : token hostile, non lié, à l'image du monstre, qui ne pivote pas.
    if ( pack.documentName === "Actor" ) {
      entrees = entrees.map(e => foundry.utils.mergeObject({
        prototypeToken: {
          name: e.name,
          texture: { src: e.img, scaleX: ECHELLE_JETON, scaleY: ECHELLE_JETON },
          disposition: CONST.TOKEN_DISPOSITIONS.HOSTILE,
          actorLink: false,
          lockRotation: true,
          ring: { enabled: true, subject: { scale: 1 } },
          displayBars: CONST.TOKEN_DISPLAY_MODES.OWNER_HOVER,
          bar1: { attribute: "blessures" }
        }
      }, e));
    }

    const verrouille = pack.locked;
    if ( verrouille ) await pack.configure({ locked: false });
    const existants = await pack.getIndex();
    await classe.deleteDocuments(existants.map(e => e._id), { pack: pack.collection });
    await classe.createDocuments(entrees, { pack: pack.collection, keepId: true });
    if ( verrouille ) await pack.configure({ locked: true });

    console.log(`Arcana | Compendium ${nom} : ${entrees.length} entrées`);
  }
  ui.notifications.info("ARCANA.Notification.compendiumsConstruits", { localize: true });
}
