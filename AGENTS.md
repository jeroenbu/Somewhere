# Werken aan Somewhere

Somewhere draait om het herkennen van plaats en tijd. De speler kijkt rond of bekijkt een historisch beeld en doet een gok. Houd die route kort en de interface rustig.

## Spelervaring

- Laat de speler een plek herkennen aan het landschap, de bebouwing en andere aanwijzingen in beeld. Geef de locatie pas na de gok prijs.
- Schrijf de interface en documentatie in het Nederlands. Gebruik Engelse namen in de code.
- Zorg dat een speler zelfstandig kan beginnen, zonder account, lobby of uitnodiging.
- Houd de kaart en de bevestigingsknop bereikbaar boven Street View, ook op een klein scherm. Laat de bronvermeldingen zichtbaar.
- Bereken de afstand vanaf de startplek, ook als de speler verder loopt. Het optionele opnamejaar hoort bij het startbeeld.
- Houd de geïllustreerde oefenronde, het tijdspel en groepsspel speelbaar zonder Google-sleutel. Houd persoonlijke notities en de atlas op het eigen apparaat.

## Code en controles

- Houd spelregels in `game.ts` onafhankelijk van Google Maps en de DOM. Bewaar de startgebieden in `locations.ts`. Test wijzigingen in `game.test.mjs`.
- Laat geautomatiseerde tests zonder echte Google-verzoeken draaien, tenzij de opdrachtgever daar uitdrukkelijk om vraagt.
- Reserveer vóór elke Street View-ronde een plek in de dagteller. Start geen panorama als de teller onbereikbaar of vol is. De limiet staat in `quota.mjs`, de tests in `quota.test.mjs`.
- Draai na codewijzigingen `npm test` en `npm run build`. Test bij wijzigingen aan de bediening ook de oefenronde met `node smoke.mjs` op desktop- en telefoonformaat. Gebruik `npm run smoke` voor de volledige reeks browserproeven.

Zie de [README](./README.md) voor de lokale installatie, de Google-sleutel en het uitvoeren van de tests.
