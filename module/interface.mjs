/**
 * Interface épurée pour les joueurs : on retire de l'écran tout ce dont un joueur n'a pas besoin en partie.
 * Le MJ garde l'interface complète. Réglage du monde, choisi par le MJ.
 *
 * - Outils de scène : seulement les tokens (sélectionner, cibler, mesurer).
 * - Barre latérale : chat, combat, journaux et réglages.
 * - Masqués : liste des joueurs, navigation entre les scènes.
 */

/** Groupes d'outils de scène gardés pour les joueurs. */
const OUTILS_GARDES = ["tokens"];

export function epuree() {
  return !game.user.isGM && game.settings.get("arcana", "interfaceEpuree");
}

export function activerInterface() {
  game.settings.register("arcana", "interfaceEpuree", {
    name: "ARCANA.Reglage.interfaceEpuree",
    hint: "ARCANA.Reglage.interfaceEpureeAide",
    scope: "world",
    config: true,
    type: Boolean,
    default: true,
    requiresReload: true
  });

  Hooks.on("getSceneControlButtons", controls => {
    if ( !epuree() ) return;
    for ( const nom of Object.keys(controls) ) {
      if ( !OUTILS_GARDES.includes(nom) ) delete controls[nom];
    }
  });

  Hooks.once("ready", () => document.body.classList.toggle("arcana-epuree", epuree()));
}
