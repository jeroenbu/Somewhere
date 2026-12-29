# Werken aan Somewhere

Somewhere is een geografisch solospel. De speler kiest een kaart, kijkt rond en wijst een plek aan. Houd die route kort en de interface rustig.

## Spelervaring

- Zorg dat een speler zelfstandig kan beginnen, zonder account, lobby of uitnodiging.
- Houd de kaart en de bevestigingsknop bereikbaar boven Street View, ook op een klein scherm. Laat de bronvermeldingen zichtbaar.
- Bereken de afstand vanaf de startplek, ook als de speler verder loopt. Het optionele opnamejaar hoort bij het startbeeld.
- Houd de geïllustreerde oefenronde speelbaar zonder Google-sleutel.

## Code en controles

- Houd de afstandsberekening en locatietrekking in `game.ts` onafhankelijk van de kaartweergave. Test wijzigingen in `game.test.mjs`.
- Reserveer vóór elke Street View-ronde een plek in de dagteller. Start geen panorama als de teller onbereikbaar of vol is. De limiet staat in `quota.mjs`, de tests in `quota.test.mjs`.
- Draai na codewijzigingen `npm test` en `npm run build`. Test bij wijzigingen aan de bediening ook de oefenronde met `node smoke.mjs` op desktop- en telefoonformaat.

Zie de [README](./README.md) voor de lokale installatie, de Google-sleutel en het uitvoeren van de tests.
