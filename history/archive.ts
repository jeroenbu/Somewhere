export const archive = [
  {
    id: 1, title: "Parijs", year: 1888,
    actual: { lat: 48.8584, lng: 2.2945 },
    credit: "Onbekend · BnF", rights: "Publiek domein",
    source: "https://commons.wikimedia.org/wiki/File:Tour_Eiffel,_July_1888.jpg",
    alt: "IJzeren pijlers komen boven een brede boog samen.",
    note: "De Eiffeltoren in juli, nog in aanbouw. De open ruimte boven de eerste verdieping verraadt het bouwstadium.",
  },
  {
    id: 2, title: "San Francisco", year: 1906,
    actual: { lat: 37.795, lng: -122.394 },
    credit: "George R. Lawrence", rights: "Publiek domein in de VS",
    source: "https://commons.wikimedia.org/wiki/File:San_Francisco_in_ruins,_1906.jpg",
    alt: "Luchtfoto van een baai met een stad vol beschadigde bouwblokken.",
    note: "Na de aardbeving en de branden fotografeerde Lawrence de stad vanuit de lucht. Langs de waterkant zijn de pieren nog goed te zien.",
  },
  {
    id: 3, title: "New York", year: 1943,
    actual: { lat: 40.758, lng: -73.9855 },
    credit: "John Vachon · FSA/OWI", rights: "Publiek domein in de VS",
    source: "https://commons.wikimedia.org/wiki/File:Times_Square_on_a_Rainy_Day_1943_John_Vachon.jpg",
    alt: "Mensen met paraplu’s steken een druk kruispunt vol lichtreclame over.",
    note: "Times Square in de regen. De vormen van de auto’s en de reclames op de gevels geven aanwijzingen over het tijdperk.",
  },
  {
    id: 4, title: "Amsterdam", year: 1961,
    actual: { lat: 52.373, lng: 4.893 },
    credit: "Wim van Rossem · Anefo", rights: "CC0 1.0",
    source: "https://commons.wikimedia.org/wiki/File:Greyhoundbus_op_Dam,_Bestanddeelnr_913-0450.jpg",
    alt: "Een grote Amerikaanse touringcar staat voor een bakstenen gebouw met spitsboogramen.",
    note: "Een Greyhoundbus op de Dam. De bus kan je op het verkeerde continent zetten. Let ook op de gebouwen erachter.",
  },
  {
    id: 5, title: "Kennedy Space Center", year: 1969,
    actual: { lat: 28.6084, lng: -80.6043 },
    credit: "NASA", rights: "Publiek domein in de VS",
    source: "https://commons.wikimedia.org/wiki/File:Apollo_11_launch.jpg",
    alt: "Een raket stijgt op achter een Amerikaanse vlag.",
    note: "De Saturnus V vertrekt vanaf lanceerplatform 39A in Florida. Aan boord van Apollo 11 reist de bemanning van de eerste bemande maanlanding.",
  },
  {
    id: 6, title: "Berlijn", year: 1989,
    actual: { lat: 52.5163, lng: 13.3777 },
    credit: "F. Lee Corkran · US DoD", rights: "Publiek domein in de VS",
    source: "https://commons.wikimedia.org/wiki/File:Police_on_the_Berlin_Wall.JPEG",
    alt: "Mannen in uniform staan op een muur bij een monumentale poort.",
    note: "Oost-Duitse grenswachten staan bij de Brandenburger Tor, een dag na de officiële heropening van de poort in december.",
  },
  {
    id: 7, title: "Tokio", year: 1923,
    actual: { lat: 35.681, lng: 139.764 },
    credit: "Onbekend", rights: "Publiek domein in Japan en de VS",
    source: "https://commons.wikimedia.org/wiki/File:Marunouchi_after_the_Great_Kanto_Earthquake.JPG",
    alt: "Rook stijgt op boven een straat vol tramrails.",
    note: "De zakenwijk Marunouchi vlak na de grote Kantō-aardbeving van 1 september.",
  },
  {
    id: 8, title: "Sydney", year: 1932,
    actual: { lat: -33.8523, lng: 151.2108 },
    credit: "E.B. Studios · State Library of NSW", rights: "Publiek domein in Australië en de VS",
    source: "https://commons.wikimedia.org/wiki/File:Opening_of_the_Sydney_Harbour_Bridge,_Sydney,_19-3-1932_-_E.B._Studios_(31572648273).jpg",
    alt: "Breed panorama van een haven met een stalen boogbrug.",
    note: "De opening van de Sydney Harbour Bridge. Het panorama van de haven is ooit samengesteld uit zes afzonderlijke afdrukken.",
  },
];

export type Photo = (typeof archive)[number];

// De prent toont de voltooiing van de toren. Ze is geen gedateerde opname.
const tower = archive.find(photo => photo.id === 1)!;
export const thenAndNow: Photo[] = [tower, {
  id: 9, title: tower.title, actual: tower.actual, year: 1889,
  credit: "Louis Rousselet", rights: "Publiek domein",
  source: "https://commons.wikimedia.org/wiki/File:Tour_Eiffel,_31_mars_1889.jpg",
  alt: "Een slanke ijzeren toren aan de oever van een rivier.",
  note: "Op de prent zie je de voltooide Eiffeltoren aan de vooravond van de wereldtentoonstelling.",
}];
