// Natural Earth gives some regions of one country the same name. Names are
// ordered as catalogue name, Dutch, English, German and French. A shorter
// correction keeps the remaining translations.
const corrections = {
  "HRV-1604": ["Požeško-Slavonska"], // Named after its neighbour Brodsko-Posavska.
  "SRB-833": ["Rasinski"], // Named after its neighbour Pomoravski.
  "BEL-3474": ["Brussels", "Brussel", "Brussels", "Brüssel", "Bruxelles"], // Translated as its parent region.
  "ITA-5367": ["Genova", "Genua", "Genoa", "Genua", "Gênes"], // Translated as Liguria, its parent region.
  "GBR-2108": Array(5).fill("Wirral"), // Named Halton, but its ISO code and shape are Wirral.
  "PHL-2593": Array(5).fill("Surigao del Norte"), // Translated as the Dinagat Islands, only a part of it.
  "PHL-2529": Array(5).fill("Iloilo"), // The province, called Iloilo City in German.
};
const cityLabels = [undefined, "stad", "city", "Stadt", "ville"];

// Tell a city from the county or province around it. When translations still
// collide, as for the former Latvian municipalities, use the catalogue names.
export function distinctNames(regions) {
  const result = regions.map(({ code, names }) => {
    const [name, ...translations] = names.map((text, i) => corrections[code]?.[i] ?? text);
    return [name, ...translations.map(text => text || name)];
  });
  for (let language = 1; language < cityLabels.length; language++) {
    const repeated = () => {
      const groups = Map.groupBy(result.keys(), i => regions[i].country + "|" + result[i][language]);
      return [...groups.values()].filter(group => group.length > 1).flat();
    };
    for (const i of repeated())
      if (/city|urban/i.test(regions[i].type ?? "")) result[i][language] += " (" + cityLabels[language] + ")";
    for (const i of repeated()) result[i][language] = result[i][0];
  }
  return result;
}
