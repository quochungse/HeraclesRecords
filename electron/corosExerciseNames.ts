/**
 * A COROS movement's name as COROS's own app shows it: the words its locale
 * table holds for the movement's key (`T1173` → "Decline Weighted Crunch").
 * The catalogue row's `sid_` overview is an internal key, not a name, and some
 * name another movement outright ("lower_oblique_load_roll" for that crunch).
 *
 * Node-free and import-free: main names the catalogue with it
 * (`nameFromCorosLocale`) and `scripts/build-exercise-names.mjs` the renderer's
 * dictionary (`src/training/exerciseNames.json`), so both say the same.
 */

/** Where COROS's own name is cut off or names two movements alike. */
const NAME_FIXES: Readonly<Record<string, string>> = {
  T1071: "Neck Flexion With Positive Pressure", // "… Positive Pressure Of"
  T1179: "One Arm Kettlebell Military Press To The Side", // "… Press To Th"
  T1259: "Plank Jump-Ins", // "Plank Jacks", as T1077; its description is the jump-in
};

const CODE = /^[TS]\d+$/i;

/** The name for `key`, given the locale table's words for it; nothing when the table has none. */
export function corosExerciseName(key: string, localeWords: string | undefined): string | undefined {
  const fixed = NAME_FIXES[key];
  if (fixed) return fixed;
  const words = localeWords?.replace(/\s+/g, " ").trim();
  return words && !CODE.test(words) ? words : undefined;
}
