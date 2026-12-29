# Somewhere

Een rustig geografisch solospel voor de browser. Kijk rond in Street View, klik linksonder op de kaart en kies **Bevestig mijn gok**. Je ziet hoeveel kilometer je naast de startplek zat, ook als je intussen een straat verder bent gelopen.

Kies **Wereld**, **Europa** of **Nederland** en speel één, drie of vijf rondes. De eerste kaarten gebruiken een kleine selectie stadscentra. Als de opnamedatum bekend is, kun je ook het jaar raden. Dat telt niet mee voor je afstand.

## Probeer het zonder Google-account

Installeer [Node.js](https://nodejs.org/) 24 of 26 en Git. Voer in een terminal uit:

```sh
git clone https://github.com/jeroenbu/Somewhere.git
cd Somewhere
npm ci
npm run dev
```

Open [Somewhere op je computer](http://127.0.0.1:5173/). Zonder sleutel speel je één geïllustreerde oefenronde met een wereldkaart van Natural Earth via world-atlas.

## Street View instellen

Voor interactieve panorama’s heb je een eigen Google Cloud-project met actieve facturering nodig. Gebruik een apart project voor Somewhere. Controleer eerst de [tarieven](https://developers.google.com/maps/billing-and-pricing/pricing) en [beschikbare quota](https://developers.google.com/maps/billing-and-pricing/manage-costs). Een budgetmelding waarschuwt je, maar stopt het gebruik niet. Als je geen kostenrisico wilt lopen, gebruik dan de oefenronde.

Maak in de [Google Cloud Console](https://console.cloud.google.com/projectcreate) een project of kies een bestaand project en controleer de [facturering](https://console.cloud.google.com/billing). Kies daarna één van de twee routes hieronder. Heb je al een beperkte sleutel, ga dan direct naar **Sleutel lokaal opslaan**.

### Via de Google Cloud Console

1. Controleer bovenaan of het juiste project is geselecteerd. Open de [Maps JavaScript API](https://console.cloud.google.com/apis/library/maps-backend.googleapis.com) en kies **Enable**.
2. Open [Credentials](https://console.cloud.google.com/apis/credentials) en kies **Create credentials → API key**. Als de introductiewizard al een sleutel heeft gemaakt, bewerk die dan.
3. Kies bij **Application restrictions** voor **Websites**. Voeg uitsluitend `http://127.0.0.1:5173/*` toe.
4. Kies bij **API restrictions** voor **Restrict key**, selecteer alleen **Maps JavaScript API** en klik op **Save**. Controleer de [beveiligingsrichtlijnen van Google](https://developers.google.com/maps/api-security-best-practices).

### Via de Google Cloud CLI, ook voor een AI-assistent

Gebruik PowerShell 7 en de [Google Cloud CLI](https://cloud.google.com/sdk/docs/install). Meld je zelf aan met `gcloud auth login`. Controleer met `gcloud auth list` welk account actief is. Vervang `somewhere-demo` door de **project-ID** van je eigen ontwikkelproject. De eerste opdracht toont het plan zonder Google aan te roepen.

```powershell
pwsh -NoProfile -File ./setup-google.ps1 -ProjectId somewhere-demo
```

Voer de volgende stap alleen uit als je in dat project services mag activeren en een sleutel mag aanmaken:

```powershell
pwsh -NoProfile -File ./setup-google.ps1 -ProjectId somewhere-demo -Apply
```

[Het script](./setup-google.ps1) controleert de actieve aanmelding en bestaande facturering, activeert de Maps JavaScript API en de API Keys API en vraagt [een beperkte browsersleutel](https://docs.cloud.google.com/sdk/gcloud/reference/services/api-keys/create) aan met de vaste ID `somewhere-local`. Het koppelt geen factureringsaccount en haalt de sleutelwaarde niet op. De aanvraag loopt op de achtergrond. Controleer in **Credentials** of de sleutel is aangemaakt en beide beperkingen hierboven kloppen. Een bestaande sleutel blijft intact.

### Sleutel lokaal opslaan

1. Maak naast `package.json` het bestand `.env.local` als het nog ontbreekt. Gebruik [.env.example](./.env.example) als voorbeeld.
2. Vul in je editor de sleutel direct achter het gelijkteken in:

   ```dotenv
   VITE_GOOGLE_MAPS_KEY=
   ```

3. Sla op en herstart zo nodig met `npm run dev`. Open exact [http://127.0.0.1:5173/](http://127.0.0.1:5173/). De websitebeperking geldt niet voor `localhost` of een andere poort.
4. Je ziet nu de kaartkeuze en het resterende aantal rondes. Zie je nog de oefenronde, controleer dan de bestandsnaam en de naam van de variabele. Bij een Google-fout controleer je de projectkeuze, facturering en beide beperkingen.

Git negeert `.env.local`. Deel de sleutel niet via chat, logs of commits. De browser ontvangt de sleutel bij gebruik. Houd de ontwikkelserver daarom lokaal en laat de beperkingen actief.

De [Street View Service](https://developers.google.com/maps/documentation/javascript/reference/street-view-service) zoekt op locatie of panorama-ID. De optionele imageDate hoort bij het startbeeld. Er is geen zoekfilter voor een historische maand.

## Daglimiet

De lokale Vite-server telt per startpanorama één ronde, vóór het eerste Google-verzoek van die ronde. Ook een mislukte of afgebroken start telt mee. Rondkijken en door de straat bewegen tellen niet apart. De grens staat in `dailyLimit` in [quota.mjs](./quota.mjs). Alle browsers op dezelfde server delen de teller in `.somewhere/usage.sqlite`. De dag wisselt om middernacht in Los Angeles.

Bij een volle of onbereikbare teller start geen nieuwe Street View-ronde. Een potje kan daardoor tussentijds stoppen. De teller begrenst alleen dit spel. Gebruik buiten de app en andere installaties vallen erbuiten. De teller garandeert geen maximale Google-factuur. De statische build bevat alleen de oefenronde en gebruikt de lokale sleutel niet.

## Controles

- `npm test` controleert de afstand, trekking en daglimiet.
- `npm run build` controleert TypeScript en bouwt de site.
- `node smoke.mjs` test de oefenronde in Microsoft Edge met de lokale server op poort 5173 zonder ingestelde sleutel.
