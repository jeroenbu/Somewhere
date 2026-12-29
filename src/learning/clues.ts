// Country clues that hold up as general guidance. Each entry is phrased as "often" or "may", never as proof:
// one clue rarely identifies a country, and borders, regions and exceptions all exist.

export type Side = "left" | "right";
export type Note =
  | "yellowCentre" | "irish" | "welsh" | "frisian" | "belgium" | "swiss" | "spain" | "finland" | "quebec" | "india" | "serbia";

export type Facts = {
  side: Side;
  // BCP 47 language codes of languages commonly written on signs.
  languages: string[];
  // Letters beyond a-z that appear on signs and place names.
  letters?: string;
  // ISO 15924 codes of scripts other than Latin that may appear on signs.
  scripts?: string[];
  // Direction of the midday sun for a place outside the tropics, in the part of the country where this holds.
  sun?: "north" | "south";
  notes?: Note[];
};

const left = (languages: string[], extra: Partial<Facts> = {}): Facts => ({ side: "left", languages, ...extra });
const right = (languages: string[], extra: Partial<Facts> = {}): Facts => ({ side: "right", languages, ...extra });
const spanish = "ñ á é í ó ú";

export const facts: Record<string, Facts> = {
  AR: right(["es"], { letters: spanish, sun: "north" }),
  AT: right(["de"], { letters: "ä ö ü ß", sun: "south" }),
  AU: left(["en"], { sun: "north" }),
  BE: right(["nl", "fr", "de"], { letters: "é è ë ï", sun: "south", notes: ["belgium"] }),
  BG: right(["bg"], { scripts: ["Cyrl"], sun: "south" }),
  BR: right(["pt"], { letters: "ã õ ç á é ê" }),
  BW: left(["en", "tn"]),
  CA: right(["en", "fr"], { sun: "south", notes: ["yellowCentre", "quebec"] }),
  CH: right(["de", "fr", "it"], { letters: "ä ö ü é è à", sun: "south", notes: ["swiss"] }),
  CL: right(["es"], { letters: spanish, sun: "north" }),
  CO: right(["es"], { letters: spanish }),
  CZ: right(["cs"], { letters: "ř ě ů č š ž", sun: "south" }),
  DE: right(["de"], { letters: "ä ö ü ß", sun: "south" }),
  DK: right(["da"], { letters: "æ ø å", sun: "south" }),
  EE: right(["et"], { letters: "õ ä ö ü", sun: "south" }),
  ES: right(["es"], { letters: spanish, sun: "south", notes: ["spain"] }),
  FI: right(["fi", "sv"], { letters: "ä ö å", sun: "south", notes: ["finland"] }),
  FR: right(["fr"], { letters: "é è ê ç à ù ô", sun: "south" }),
  GB: left(["en"], { sun: "south", notes: ["welsh"] }),
  GH: right(["en"]),
  GR: right(["el"], { scripts: ["Grek"], sun: "south" }),
  GT: right(["es"], { letters: spanish }),
  HR: right(["hr"], { letters: "č ć đ š ž", sun: "south" }),
  HU: right(["hu"], { letters: "ő ű á é í ó ö ú ü", sun: "south" }),
  ID: left(["id"]),
  IE: left(["en", "ga"], { letters: "á é í ó ú", sun: "south", notes: ["irish"] }),
  IN: left(["hi", "en"], { scripts: ["Deva"], notes: ["india"] }),
  IS: right(["is"], { letters: "ð þ æ ö", sun: "south" }),
  IT: right(["it"], { letters: "à è é ì ò ù", sun: "south" }),
  JP: left(["ja"], { scripts: ["Jpan"], sun: "south" }),
  KE: left(["en", "sw"]),
  LS: left(["st", "en"], { sun: "north" }),
  LT: right(["lt"], { letters: "ą č ę ė į š ų ū ž", sun: "south" }),
  LV: right(["lv"], { letters: "ā č ē ģ ī ķ ļ ņ š ū ž", sun: "south" }),
  MX: right(["es"], { letters: spanish, notes: ["yellowCentre"] }),
  MY: left(["ms", "en"]),
  NG: right(["en"]),
  NL: right(["nl"], { sun: "south", notes: ["frisian"] }),
  NO: right(["no"], { letters: "æ ø å", sun: "south" }),
  NZ: left(["en", "mi"], { sun: "north" }),
  PA: right(["es"], { letters: spanish }),
  PE: right(["es"], { letters: spanish }),
  PH: right(["fil", "en"], { letters: "ñ" }),
  PL: right(["pl"], { letters: "ą ć ę ł ń ó ś ź ż", sun: "south" }),
  PT: right(["pt"], { letters: "ã õ ç á é ê ó", sun: "south" }),
  RO: right(["ro"], { letters: "ă â î ș ț", sun: "south" }),
  RS: right(["sr"], { letters: "č ć đ š ž", scripts: ["Cyrl", "Latn"], sun: "south", notes: ["serbia"] }),
  SE: right(["sv"], { letters: "å ä ö", sun: "south" }),
  SG: left(["en", "zh", "ms", "ta"]),
  SI: right(["sl"], { letters: "č š ž", sun: "south" }),
  SK: right(["sk"], { letters: "á ä č ď é í ĺ ľ ň ó ô ŕ š ť ú ý ž", sun: "south" }),
  SN: right(["fr"], { letters: "é è ç" }),
  SZ: left(["en", "ss"], { sun: "north" }),
  TH: left(["th"], { scripts: ["Thai"] }),
  TW: right(["zh-Hant"], { scripts: ["Hant"] }),
  US: right(["en"], { sun: "south", notes: ["yellowCentre"] }),
  UY: right(["es"], { letters: spanish, sun: "north" }),
  ZA: left(["en", "af"], { sun: "north" }),
};

export type Dimension = "side" | "languages" | "letters" | "scripts" | "sun";
export const dimensions: Dimension[] = ["side", "languages", "letters", "scripts", "sun"];

export const hasClues = (country: string) => Object.hasOwn(facts, country);

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const normal = (value: Facts[Dimension], dimension: Dimension) => {
  if (dimension !== "languages" && dimension !== "scripts") return value ?? null;
  return (value as string[] | undefined)?.length ? [...value as string[]].sort() : null;
};

// Which clue dimensions separate two countries, and which do not. Dimensions where neither has data are skipped.
export function compare(a: string, b: string) {
  const first = facts[a], second = facts[b];
  const differ: Dimension[] = [], alike: Dimension[] = [];
  if (!first || !second) return { differ, alike, known: false };
  for (const dimension of dimensions) {
    const x = normal(first[dimension], dimension), y = normal(second[dimension], dimension);
    if (same(x, null) && same(y, null)) continue;
    (same(x, y) ? alike : differ).push(dimension);
  }
  return { differ, alike, known: true };
}
