// =============================================================
//  FRÅGOR – redigera den här filen för att göra ett eget quiz
// =============================================================
//  POÄNG (anpassas automatiskt efter hur många som tävlar)
//    Relativt – kartnål, datum, "gissa siffran" (ett tal), ordjakt:
//      800 p fördelas efter placering: bäst 800, sist 0, övriga jämnt däremellan
//      (3 deltagare: 800 / 400 / 0). Lika svar delar placering.
//      + upp till 200 p för närhet (kartnål: inom maxKm, datum: inom maxDiff, ordjakt: andel av bästa).
//    Flerval: rätt svar ger 1000 p de första 5 sekunderna, sedan sjunkande till 500 p vid tidens slut.
//    Rätt/fel – whiteboard och talföljder (flera tal): 1000 p per fråga, lika delat på delfrågorna.
//    weight: 2 på en relativ fråga dubblar dess poäng. Ändra reglerna med scoring nedan.
//
//  Sju frågetyper:
//
//  { type: 'choice', text, options: [...], answer: <index, 0 = första>, time }
//      Flerval. Rätt svar ger 1000 p de första 5 s, sedan ner till 500 p.
//
//  { type: 'text', text, answer: 'Rätt svar', accept: ['andra', 'godkända'], time }
//      Fritext. Små stavfel godkänns automatiskt. På TV:n kan du klicka på
//      ett svar för att ändra rätt/fel. Rätt svar ger 1000 p.
//
//  { type: 'map', text, target: { lat, lng, name }, center: [lat, lng], zoom, maxKm, time }
//      Kartnål. 1000 p för pricksäkert, sedan linjärt ner till 0 p vid maxKm.
//      center/zoom styr hur kartan startar på mobilen.
//
//  { type: 'date', text, answer: '2026-01-03', precision: 'day', maxDiff: 60, time }
//      Dag-frågor visar snurror för dag och månad (och år om min/max spänner
//      över flera år). picker: 'native' ger telefonens vanliga datumväljare.
//      Datum. Närmast vinner: 1000 p vid exakt rätt, linjärt ner till 0 p vid maxDiff.
//      precision: 'day'   → answer 'ÅÅÅÅ-MM-DD', datumhjul på mobilen, maxDiff i dagar (standard 365)
//                 'month' → answer 'ÅÅÅÅ-MM', välj månad + skriv år, maxDiff i månader (standard 24)
//                 'year'  → answer 1938 eller '500 f.Kr.', skriv årtal, maxDiff i år (standard 50)
//      Valfritt: min/max (t.ex. '2026-01-01'), start (där väljaren börjar),
//      bc: true (visar knappen f.Kr. vid årtal).
//
//  { type: 'number', text, answer: 42, unit: 'meter', maxDiff: '50%', time }
//      Gissa siffran. Närmast vinner: 1000 p vid exakt rätt, ner till 0 p vid maxDiff.
//      maxDiff: ett tal i samma enhet (t.ex. 100) eller procent av rätt svar ('50%', standard).
//      Flera siffror, t.ex. ett matchresultat:
//        answer: [5, 1], labels: ['Sverige', 'Tunisien'], maxDiff: 3
//        (poängen blir medel av fälten). Valfritt: min, max, step (för +/-), start.
//
//  { type: 'order', text, items: ['först', 'sedan', 'sist'], ends: ['Tidigast', 'Senast'], time }
//      Rätt ordning. Skriv items i RÄTT ordning – appen blandar dem.
//      Gästerna drar dem i ordning på mobilen. 1000 p för helt rätt, annars
//      1000 × andelen som hamnat på rätt plats. ends (valfritt) = etiketter för toppen och botten.
//      Ett item kan också vara { text: 'VM-finalen', info: '19 juli' } – info visas vid svaret.
//
//  { type: 'words', text, letters: 'HORMUZSUNDET', words: ['storm', 'hund', …], time }
//      banned: ['sund'] – ord som inte räknas (mobilen säger till)
//      Ordjakt. Gästerna bildar så många ord som möjligt av bokstäverna och skickar
//      dem ett i taget (mobilen säger direkt om ordet godkändes). Varje bokstav får
//      användas så många gånger som den finns. words = alla godkända ord – ordna gärna
//      vanligaste först (de vanliga visas under "Ingen hittade"). Ord som saknas i listan
//      kan du godkänna på TV:n vid svaret. Claude kan ta fram ordlistan åt dig.
//      Poäng: 100 p för ett ord med minLength bokstäver (standard 3), +100 per extra bokstav,
//      dubbelt om bara en spelare hittade ordet (unique: false stänger av),
//      +500 om alla bokstäver används (fullBonus). Ordpoängen avgör placeringen (se POÄNG).
//      scramble: true blandar bokstäverna i stället för att visa ordet. Ge gott om tid (60–120 s).
//      mode: 'longest' = bara varje spelares längsta ord räknas; längst vinner.
//
//  Kartnål kan också ha  mapStyle  (kartan på mobilen) och  revealStyle  (kartan på TV:n vid svaret):
//      'borders'   ljusgrå karta med landsgränser, inga namn
//      'dark'      mörkgrå karta med landsgränser, inga namn
//      'carto' / 'carto-dark'  färgkarta (standard på mobilen) / mörk karta utan namn från CARTO – kräver
//                  en gratis nyckel från carto.com/basemaps/apikey i cartoKey nedan
//      'relief'    terräng utan gränser och namn (svårast)
//      'satellite' satellitbild utan gränser och namn
//      'labels'    vanlig karta med namn (standard på TV:n vid svaret)
//      Sätt mapStyle/revealStyle i window.QUIZ för att ändra för alla frågor.
//      Testa stilarna på karta.html.
//
//  Flerval med bilder: ange  images  i stället för (eller utöver) options.
//      { type: 'choice', text: 'Vilken är Venezuelas flagga?',
//        images: ['bilder/flagga-a.png', 'bilder/flagga-b.png', 'bilder/flagga-c.png', 'bilder/flagga-d.png'],
//        answer: 2, time: 20 }
//      TV:n visar bilderna märkta A–D, mobilen bara knapparna A–D.
//      Med options får bilderna även namn (visas på TV:n och mobilen) – utelämna det om namnen avslöjar svaret.
//
//  { type: 'board', text, parts: [{ q: 'fråga', a: 'svar' }, …], time }
//      Whiteboard: gästerna skriver på egna whiteboards, mobilen visar bara frågorna.
//      Vid svaret visas alla namn på TV:n med ✓ och ✗ – värden rättar för hand.
//      Flera delfrågor visas och rättas samtidigt. Poäng: 1000 per fråga, lika delat på delarna
//      (3 delar = 333 p per rätt del). Ändra med pointsEach eller points.
//      En del med  n: 4  (t.ex. "vilka fyra artister?") rättas med knapparna 0–4 och räknas som
//      fyra svar: VM-låtarna har 2 + 1 + 4 = 7 svar à 143 p. En enda fråga: { type: 'board', text: '…', answer: '…' }.
//
//  Alla typer kan ha  showMap: { lat, lng, zoom, center, style }  – en karta (utan namn) med en nål
//      visas på TV:n under frågan, t.ex. som följdfråga till en kartfråga. center/style är valfria.
//
//  Alla typer kan ha  image: 'bilder/nagot.jpg'  som visas på TV:n.
//  Alla typer kan ha YouTube-klipp som spelas på TV:n (videon dold, bara ljud):
//    clip:  { youtube: 'https://youtu.be/…', start: '0:45', end: '1:05' }
//    clips: [ { youtube: '…', start: 6, length: 20, label: 'Låt 1' }, … ]
//  start/end i sekunder eller m:ss. Utan end spelar klippet tills du klickar igen.
//  show: true visar videon. Värden klickar på knappen under frågan för att spela.
//  sequence: { label: 'Spela medleyt', crossfade: 0.6 } ger en knapp som spelar alla klipp
//    i följd; nästa låt laddas i förväg och tonas in över den förra (crossfade i sekunder).
//    gap: 1 ger i stället en sekunds tystnad mellan. Små knappar 1, 2, 3… spelar ett i taget.
//  music: false stänger av bakgrundsmusiken för en fråga (frågor med klipp har aldrig musik).
//  alt: [ 'https://youtu.be/…', { youtube: '…', start: '1:25' } ] – reservuppladdningar som
//    provas automatiskt om YouTube vägrar spela huvudvideon (samma längd, egen start om angiven).
//  time = sekunder att svara.
//  showTop: 3  (för hela quizet eller per fråga) visar bara de 3 bästa på TV:n
//      för kartnål, datum, siffror, ordning och ordjakt. Alla ser sin placering på mobilen.
// =============================================================

window.QUIZ = {
  storeKey: 'utkast',   // eget sparutrymme, så att utkastet inte krockar med det riktiga quizet
  // Poängregler – se POÄNG ovan. Ta bort raden för standardvärdena.
  scoring: { rankPoints: 800, closePoints: 200, choiceGrace: 5, choiceMin: 500 },
  title: 'Nyårsquiz 2026',
  // Inga lag i appen: varje ansluten mobil är en deltagare – en person, eller ett lag
  // som delar skärm och whiteboard.
  showTop: 0,                             // 0 = visa alla svar på TV:n, 3 = bara topp 3
  mapStyle: 'carto',                      // kartnål på mobilen: 'carto', 'carto-dark', 'borders', 'dark', 'relief', 'satellite' eller 'labels'
  revealStyle: 'labels',                  // kartan på TV:n vid svaret
  cartoKey: 'cb1_5vk6_1_446233c8ab8c6a5fa739bf1c',                           // bara för 'carto'/'carto-dark'

  questions: [
    // ===== UTKAST: GTA VI och årets filmer (testas via host.html?quiz=utkast) =====
    {
      tema: 'GTA VI och årets filmer',
      type: 'map', text: 'Var ligger staden som Vice City i GTA VI bygger på?',
      target: { lat: 25.7743, lng: -80.1937, name: 'Miami, Florida (USA)' },
      maxKm: 1500, time: 40
    },
    {
      tema: 'GTA VI och årets filmer',
      type: 'date', text: 'Vilket datum släpptes GTA VI?',
      answer: '2026-11-19', min: '2026-01-01', max: '2026-12-31', precision: 'day', time: 30
    },
    {
      tema: 'GTA VI och årets filmer',
      // Välj de största: listan visas i bokstavsordning; störst summa på de valda vinner (relativ poäng)
      type: 'pick', text: 'Årets 15 mest inkomstbringande filmer i världen – välj de tre som drog in mest!',
      hint: 'drog in mest', pick: 3, unit: 'mn $',
      items: [   // intäkter i världen, miljoner dollar (The Numbers, 30 dec 2026)
        { text: 'Spider-Man: Brand New Day', value: 2541 },
        { text: 'The Odyssey', value: 1813 },
        { text: 'Avengers: Doomsday', value: 1592 },
        { text: 'Toy Story 5', value: 1150 },
        { text: 'Michael', value: 1021 },
        { text: 'The Super Mario Galaxy Movie', value: 1013 },
        { text: 'Djävulen bär Prada 2', value: 693 },
        { text: 'Project Hail Mary', value: 689 },
        { text: 'Pegasus 3', value: 641 },
        { text: 'Hungerspelen: Sunrise on the Reaping', value: 586 },
        { text: 'Minions & Monsters', value: 531 },
        { text: 'Obsession', value: 521 },
        { text: 'Resident Evil', value: 427 },
        { text: 'Backrooms', value: 400 },
        { text: 'Hoppers', value: 390 }
      ],
      time: 60
    }
  ]


};
