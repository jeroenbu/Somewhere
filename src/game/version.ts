// Append a release when World IDs change. Older browsers retain their own history.
const releases = {
  v1: "a615893eebe7294c98b877a5af8562cc129970c2bf702be09a0915036a46a97d",
};
export const catalogueVersion = Object.keys(releases).at(-1)!;
export const catalogueFingerprint = Object.values(releases).at(-1)!;
export const curatedKey = "somewhere.curated.recent." + catalogueVersion;
