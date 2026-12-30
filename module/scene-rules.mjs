// The rules for where a Situational Condition or Truth applies (Core Rules §5.2, §8.2). This file doesn't use Foundry, so the tests can check it on its own.
// An entry saves its places as a list, such as [{ scene: "id" }]. Each place is an object, so a later version can add an area of the map to it.
// An entry with no list applies everywhere. That includes every entry saved before version 0.17.0.

/** The menu choice that shows every entry. A scene's id can't be this short. */
export const ALL = "all";

/** Truths of these scales start as everywhere. */
const WIDE_SCALES = ["region", "campaign"];

export const isEverywhere = ({ places }) => !Array.isArray(places);

/** The places for a new entry: one scene, or everywhere if there isn't one. */
export const placesFor = sceneId => (sceneId ? [{ scene: sceneId }] : null);

/** Check whether an entry applies in this scene. Without a scene, only the everywhere entries apply. */
export const appliesIn = (entry, sceneId) => isEverywhere(entry) || Boolean(sceneId && entry.places.some(({ scene }) => scene === sceneId));

/** The scenes an entry is linked to, leaving out any that were deleted. */
export const linkedScenes = (entry, scenes) => (isEverywhere(entry) ? [] : scenes.filter(({ id }) => appliesIn(entry, id)));

/** An entry whose scenes were all deleted applies nowhere until the GM links it again. */
export const hasNoScene = (entry, scenes) => !isEverywhere(entry) && !linkedScenes(entry, scenes).length;

/** The entries on one scene's list, or all of them. */
export const entriesFor = (entries, view) => (view === ALL ? entries : entries.filter(entry => appliesIn(entry, view)));

/** Work out which list to show. Without a choice, or if its scene was deleted, it's the active scene's, or every entry if there isn't one. */
export function viewFor(chosen, scenes, activeId) {
  if (chosen === ALL || scenes.some(({ id }) => id === chosen)) return chosen;
  return activeId ?? ALL;
}

/** Check whether a new entry starts as everywhere. */
export const startsEverywhere = (scale, sceneId) => !sceneId || WIDE_SCALES.includes(scale);

/**
 * Read where an entry applies from the window's answers.
 * @param {object} answers     "everywhere", and "place-" with a scene's id for each scene.
 * @param {object[]} scenes    Every scene there is now.
 * @param {object[]|null} old  The places to keep if nothing is ticked.
 */
export function readPlaces(answers, scenes, old) {
  if (answers.everywhere) return null;
  const ticked = scenes.filter(({ id }) => answers[`place-${id}`]);
  // A place that is still ticked is kept as it was saved.
  return ticked.length ? ticked.flatMap(({ id }) => {
    const kept = (old ?? []).filter(({ scene }) => scene === id);
    return kept.length ? kept : placesFor(id);
  }) : old;
}
