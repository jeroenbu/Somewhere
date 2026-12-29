# Somewhere

Kijk rond in een straat of bekijk een historische foto. Waar ben je? Wanneer is dit beeld gemaakt? Somewhere draait lokaal in je browser. Je kunt alleen beginnen of op afstand met vrienden spelen.

## Probeer het zonder Google-account

Installeer [Node.js](https://nodejs.org/) 24 of 26 en Git. Voer in een terminal uit:

```sh
git clone https://github.com/jeroenbu/Somewhere.git
cd Somewhere
npm ci
npm run dev
```

Open [Somewhere op je computer](http://127.0.0.1:5173/). Kies **Oefenronde** om meteen een plek aan te wijzen. Voor het fotoarchief, de atlas en het groepsspel heb je ook geen Google-sleutel nodig.

## Spelen

- **Waar ben ik?** Kies met Street View een gebied of themareis en speel één, drie of vijf rondes zonder herhaling. Loop vrij rond, draai en zoom vanaf de startplek of bekijk één vast beeld.
- **Wanneer ben ik?** Raad het jaar van een historische foto, leg vijf foto's op volgorde of vergelijk twee beelden van dezelfde plek.
- **Waar én wanneer?** Wijs een plek aan en vul een jaar in. Na bevestiging zie je afzonderlijk hoeveel kilometer en hoeveel jaar je ernaast zat.
- **De plek van vandaag** geeft iedereen met dezelfde versie dezelfde foto. De keuze wisselt om middernacht UTC en herhaalt zich na één keer door het archief.
- **Samen spelen** verbindt lokale installaties via WebRTC. Speel de oefenronde of wijs op de kaart aan waar een historische foto is gemaakt. Lees [hoe je elkaar uitnodigt](./docs/groep.md).
- **Mijn atlas** bewaart je eigen rondes en notities in deze browser, per webadres en poort. Markeer favorieten en plekken die je wilt bezoeken, exporteer je gegevens als JSON of wis de atlas.

## Een plek raden

Klik op de kaart en kies **Bevestig mijn gok**. Onder **Hoe zeker ben je?** kun je in de oefenronde en Street View een straal kiezen en opschrijven wat je opviel. Bij Street View kun je ook het land raden, of op de kaart Nederland de provincie. Na afloop lees je welke kenmerken bij de omgeving horen. Die hoeven niet allemaal in het gekozen panorama te staan.

De afstand in vogelvlucht wordt gemeten vanaf het eerste panorama, ook als je verder loopt. Bij meerdere rondes zie je na afloop de som van de afstanden. Het optionele opnamejaar van het startbeeld telt niet mee. De atlas markeert voor Street View het gekozen startgebied. Dat kan iets afwijken van de plek van het panorama.

## Street View instellen

Volg de [installatiehandleiding voor Google](./docs/google-setup.md). Street View vereist een beperkte browsersleutel en actieve facturering. De [lokale daglimiet](./docs/google-setup.md#daglimiet) geldt voor alle spelers op dezelfde server. Ook een mislukte start telt mee. De teller garandeert geen maximale factuur.

## Technische opzet

- [main.ts](./main.ts) verbindt de bediening met Street View en de oefenkaart.
- [locations.ts](./locations.ts) bevat de startgebieden per kaart. [game.ts](./game.ts) trekt locaties en berekent afstanden.
- [vite.config.mjs](./vite.config.mjs) biedt lokaal de dagteller van [quota.mjs](./quota.mjs) aan. De statische build bevat alle onderdelen behalve Street View.

## Ontwikkelen en testen

- `npm run demo` start het spel zonder Street View, ook met een lokale sleutel. Vite probeert eerst poort 5174 en kiest bij bezetting de volgende vrije poort. Open het adres achter **Local** in de terminal. Elke poort heeft een eigen atlas.
- `npm test` controleert afstanden, locaties, trekking, jaartallen, dagopgave en daglimiet.
- `npm run build` controleert TypeScript en bouwt de site.
- `node smoke.mjs` start zelf een tijdelijke server en test de bediening op desktop- en telefoonformaat in Microsoft Edge. De Google-interface en de antwoorden van de dagteller worden bij de starttests gesimuleerd.
- `npm run smoke` draait alle browserproeven, inclusief tijdspel, atlas en drie lokale spelers via WebRTC.

## Bronnen

Bij de onthulling van een historische foto zie je de maker, bron en gebruiksrechten. Lees meer over [het beeldarchief](./docs/tijd.md) of bekijk de [catalogus](./history/archive.ts) per beeld.

De oefenkaart gebruikt de landsgrenzen van [Natural Earth](https://www.naturalearthdata.com/about/terms-of-use/) (publiek domein, schaal 1:110 miljoen), geleverd via [world-atlas](https://github.com/topojson/world-atlas) onder de [ISC-licentie](https://github.com/topojson/world-atlas/blob/master/LICENSE).

De kustillustratie [coast.svg](./coast.svg) zit sinds de eerste spelversie in deze repository. Er is geen afzonderlijke bron of licentie voor de illustratie vastgelegd. Controleer de rechten vóór hergebruik buiten dit project.
