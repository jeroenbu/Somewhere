# Samen spelen

Iedereen draait dezelfde versie van Somewhere op de eigen computer. Gebruik bijvoorbeeld `npm run demo`, open het adres achter **Local** in de terminal en kies **Samen spelen**. De poorten mogen per computer verschillen. Je hoeft geen webserver via internet bereikbaar te maken.

## Verbinding maken

1. Kies een organisator. Open op elke computer **Samen spelen**. De standaardinstellingen zijn bedoeld voor spelen via internet.
2. De organisator kiest **Een spel organiseren** en deelt de volledige code privé met één gast.
3. De gast kiest **Meedoen met een spel**, plakt de code en kiest **Verbinden**. Stuur de antwoordcode privé terug.
4. De organisator plakt het antwoord in het openstaande veld en kiest **Verbinden**. Wacht tot de verbinding is bevestigd. Herhaal voor elke extra gast met een nieuwe uitnodiging.
5. Kies **Eerst oefenen** voor de illustratie of **Start de fotoreis** om direct met historische foto's te beginnen. Iedereen wijst zelf een plek aan en bevestigt de gok. Zodra alle spelers hebben geantwoord, toont de kaart de genummerde gokken en de werkelijke plek in oranje. De organisator kiest de volgende foto.

Houd het tabblad open. Gaat een verbinding verloren, dan kan de organisator met de overige spelers verder. Na vertrek van de organisator of de laatste gast eindigt het spel. Maak voor een nieuwe groep nieuwe codes. Tussentijds opnieuw aansluiten kan nog niet.

## Gegevens en bereikbaarheid

De codes bevatten tijdelijke verbindingsgegevens en kunnen IP-adressen bevatten. Deel ze uitsluitend met vertrouwde medespelers via een privékanaal. De organisator maakt met elke gast een eigen WebRTC-datakanaal. Deelnemers laden foto's lokaal en sturen hun gok naar de organisator. Die stuurt de fotokeuze en na de laatste gok alle antwoorden door. Alleen je eigen resultaat komt in je lokale atlas. Deze spelvorm gebruikt geen Street View, Google-sleutel of dagteller.

Bij het maken van een uitnodiging of antwoord gebruikt Somewhere standaard de [STUN-server van Cloudflare](https://developers.cloudflare.com/realtime/turn/faq/). Die ziet je IP-adres en helpt een direct bereikbaar adres te vinden. Het spelverkeer gaat rechtstreeks tussen de spelers. Onder **Geavanceerd** kun je vóór het verbinden een andere vertrouwde server invullen of het veld leegmaken. Wil je volledig lokaal spelen, maak het veld dan op elke computer leeg. Bij herladen geldt weer de standaardinstelling.

Sommige routers en firewalls laten geen rechtstreekse verbinding toe. Er is geen terugval op een TURN-server die het spelverkeer doorstuurt. Lukt het niet, kies dan **Annuleren**, controleer de netwerkinstellingen en wissel nieuwe codes uit.

## Controle

`node group.smoke.mjs` start drie afzonderlijke lokale demoservers en drie browsercontexten in Edge. De test controleert een ongeldige code, WebRTC-koppeling, rondes, onthulling, vertrek van een gast en lokale opslag op desktop- en telefoonformaat. Voor een controle over internet zijn twee computers op verschillende netwerken nodig. Controleer daarop ook de fotokeuze en de gezamenlijke onthulling.
