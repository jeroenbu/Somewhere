import { catalogueVersion } from "../game/version.ts";

export const atlasPrefix = "somewhere.atlas.v1.";
export const recordKey = "somewhere.streak.best.v1";
export const startsKey = "somewhere.starts.v1";
export const worldKey = "somewhere.world.recent." + catalogueVersion;
export const favouritesKey = "somewhere.favourites.v1";
export const settingsKey = "somewhere.settings.v1";
export const recoveryKey = "somewhere.import.recovery.v1";
// Not personal data: counts lock holders that changed storage. See handover.ts.
export const handoverKey = "somewhere.backup.handover.v1";
export const journalKey = "somewhere.learning.journal.v1";
export const quizKey = "somewhere.learning.quiz.v1";
export const journalLimit = 600;
