// =============================================================
//  FRÅGOR – redigera den här filen för att göra ett eget quiz
// =============================================================
//  POÄNG (anpassas automatiskt efter hur många som tävlar)
//    Relativt – kartnål, datum, "gissa siffran" (ett tal), ordjakt:
//      500 p fördelas efter placering: bäst 500, sist 0, övriga jämnt däremellan
//      (3 deltagare: 500 / 250 / 0). Lika svar delar placering.
//      + upp till 500 p för närhet (kartnål: inom maxKm, datum: inom maxDiff, ordjakt: andel av bästa).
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
  // Poängregler – se POÄNG ovan. Ta bort raden för standardvärdena.
  scoring: { rankPoints: 500, closePoints: 500, choiceGrace: 5, choiceMin: 500 },   // relativa frågor: hälften placering, hälften hur nära
  title: 'Nyårsquiz 2026',
  // Inga lag i appen: varje ansluten mobil är en deltagare – en person, eller ett lag
  // som delar skärm och whiteboard.
  showTop: 0,                             // 0 = visa alla svar på TV:n, 3 = bara topp 3
  mapStyle: 'carto',                      // kartnål på mobilen: 'carto', 'carto-dark', 'borders', 'dark', 'relief', 'satellite' eller 'labels'
  revealStyle: 'labels',                  // kartan på TV:n vid svaret
  cartoKey: 'cb1_5vk6_1_446233c8ab8c6a5fa739bf1c',                           // bara för 'carto'/'carto-dark'

  questions: [
    // ===== 1. Maduro grips i Caracas =====
    {
      tema: 'Maduro grips i Caracas',
      type: 'map', text: 'Var är bilden tagen?', image: 'bilder/caracas.jpg',
      target: { lat: 10.4415, lng: -66.9059, name: 'Caracas, Venezuela (Fuerte Tiuna)' },
      center: [20, 0], zoom: 2, maxKm: 1500,
      time: 40
    },
    {
      tema: 'Maduro grips i Caracas',
      type: 'choice', text: 'Vilken av flaggorna är Venezuelas?',
      images: ['bilder/flagga-a.svg', 'bilder/flagga-b.svg', 'bilder/flagga-c.svg', 'bilder/flagga-d.svg'],
      answer: 2,            // A Colombia, B Ecuador, C Venezuela, D Bolivia
      time: 20
    },
    {
      tema: 'Maduro grips i Caracas',
      type: 'choice', text: 'Vad heter vicepresidenten som tog över efter Nicolás Maduro?',
      options: ['María Corina Machado', 'Delcy Rodríguez', 'Cilia Flores', 'Navi Pillay'],
      answer: 1, time: 20
    },
    // ===== 2. OS: syskonen Wranå tar guld i curling =====
    {
      tema: 'OS: syskonen Wranå tar guld i curling',
      type: 'map', text: 'Var är bilden tagen?', image: 'bilder/wrana.jpg',
      target: { lat: 46.5444, lng: 12.1331, name: 'Curlingstadion i Cortina d\'Ampezzo' },
      center: [20, 0], zoom: 2, maxKm: 500,
      time: 30
    },
    {
      tema: 'OS: syskonen Wranå tar guld i curling',
      type: 'choice', text: 'Vilken av dessa är de riktiga olympiska ringarna?',
      images: ['bilder/ringar-a.png', 'bilder/ringar-b.png', 'bilder/ringar-c.png', 'bilder/ringar-d.png'],
      answer: 1,            // A orange och fel ordning, B rätt, C lila i stället för grön, D fel ordning
      time: 20
    },
    {
      tema: 'OS: syskonen Wranå tar guld i curling',
      type: 'board', text: 'Vad handlar samtalet om?',
      clip: { youtube: 'https://youtu.be/MUSGEArIp00', start: 6, end: 37 },   // ljudet spelas, videon är dold
      answer: 'Fusk: kanadensarna petar på stenen efter hog-line',
      time: 60
    },
    {
      tema: 'OS: syskonen Wranå tar guld i curling',
      type: 'board',
      text: 'Medaljligan i vinter-OS 2026: vilket land kom trea?',
      table: {
        head: ['#', 'Land', 'Guld', 'Silver', 'Brons', 'Totalt'],
        rows: [
          [1, 'Norge', 18, 12, 11, 41],
          [2, 'USA', 12, 12, 9, 33],
          [3, { hide: 'Nederländerna' }, 10, 7, 3, 20],
          [4, 'Italien', 10, 6, 14, 30],
          [5, 'Tyskland', 8, 10, 8, 26],
          [6, 'Frankrike', 8, 9, 6, 23],
          [7, 'Sverige', 8, 6, 4, 18]
        ]
      },
      parts: [
        { q: 'Landet på tredjeplats', a: 'Nederländerna (alla 20 medaljerna kom i skridsko)' }
      ],
      time: 60
    },
    // ===== 3. Hormuzsundet =====
    {
      tema: 'Hormuzsundet',
      type: 'map', text: 'Var är bilden tagen?', image: 'bilder/2164f5c_ftp-1-iypayt9f8ynm-2026-04-22t102740z-371511109-rc2aukarz0lt-rtrmadp-3-iran-crisis-oman-hormuz.avif',
      target: { lat: 26.2, lng: 56.25, name: 'Hormuzsundet' },
      center: [20, 0], zoom: 2, maxKm: 1000,
      revealStyle: 'carto',   // utan namn – nästa fråga gäller vilket land nålen sitter i
      time: 30
    },
    {
      tema: 'Hormuzsundet',
      type: 'choice', text: 'I vilket land sitter nålen?',
      showMap: { lat: 26.2, lng: 56.25, center: [24.8, 54.8], zoom: 6, bounds: [[21.8, 50.2], [27.6, 59.6]] },   // utzoomad karta med gränser och nål, utan namn – Qatar, Bahrain, Förenade Arabemiraten och Oman syns
      options: ['Förenade Arabemiraten', 'Oman', 'Qatar', 'Bahrain'],
      answer: 1, time: 20
    },
    {
      tema: 'Hormuzsundet',
      type: 'words',
      text: 'Bilda det längsta ordet du kan av de 12 bokstäverna i HORMUZSUNDET – SUND och SUNDET räknas inte!',
      letters: 'HORMUZSUNDET',
      banned: ['sund', 'sundet'],   // avvisas med besked på mobilen
      mode: 'longest',       // bara längsta ordet räknas
      minLength: 3, time: 60,
      // godkända ord (svensk rättstavningsordlista, granskad), vanligast först – längst: husmodern, husnumret
      words: [
        'det', 'som', 'med', 'den', 'men', 'hur', 'mer', 'hon', 'under', 'mot', 'ser', 'dem', 'sen', 'dom', 'ner',
        'ens', 'hem', 'runt', 'stor', 'tre', 'mest', 'hos', 'ute', 'emot', 'ord', 'tro', 'tur', 'hus', 'rum', 'ont',
        'son', 'stod', 'ned', 'huset', 'sent', 'rent', 'hot', 'stund', 'dum', 'ordet', 'redo', 'hund', 'ren', 'tusen',
        'mord', 'tom', 'dumt', 'utom', 'hen', 'mor', 'sten', 'modern', 'desto', 'red', 'ert', 'sur', 'ton', 'orden',
        'not', 'enormt', 'humor', 'enorm', 'rom', 'ost', 'morse', 'hustru', 'mun', 'mod', 'het', 'ort', 'store',
        'tron', 'metod', 'monster', 'otur', 'utomhus', 'don', 'dos', 'numret', 'orten', 'mordet', 'nord', 'euro',
        'storm', 'ond', 'sort', 'hud', 'trend', 'domen', 'mode', 'rest', 'set', 'torde', 'husen', 'sno', 'sunt',
        'modernt', 'metro', 'surt', 'turen', 'snor', 'stunder', 'stormen', 'hets', 'huden', 'res', 'mens',
        'rot', 'horn', 'zon', 'moder', 'muren', 'moster', 'runtom', 'term', 'must', 'ros', 'torn', 'osten', 'modet',
        'mur', 'demo', 'mentor', 'mus', 'numer', 'hustrun', 'morden', 'utmed', 'mors', 'smet', 'ron', 'rund', 'zoner',
        'roten', 'norm', 'sorten', 'stred', 'ter', 'tros', 'mutor', 'nuet', 'tes', 'orm', 'dumhet', 'undre', 'toner',
        'utse', 'mos', 'tum', 'utser', 'demon', 'rosen', 'musen', 'monter', 'sure', 'euron', 'hens', 'est', 'duo',
        'humorn', 'noter', 'rush', 'shot', 'doser', 'duon', 'mes', 'hut', 'mods', 'sed', 'hoten', 'utreds', 'ormen',
        'uns', 'oturen', 'roms', 'dur', 'hum', 'oden', 'ordets', 'rond', 'onde', 'rus', 'emo', 'sto', 'nos',
        'emu', 'dosen', 'sned', 'hemort', 'moset', 'zen', 'husrum', 'eds', 'stum', 'moderns', 'hes', 'rost', 'ers',
        'sot', 'unt', 'dust', 'reds', 'hornet', 'serum', 'stundom', 'eon', 'termos', 'dun', 'smed', 'ortens', 'rem',
        'ruset', 'hor', 'oren', 'hertz', 'husmor', 'ordens', 'tums', 'nestor', 'reson', 'omen', 'senor', 'snut',
        'musten', 'ston', 'trons', 'hed', 'ords', 'modus', 'nod', 'eros', 'demos', 'munter', 'osund', 'hord', 'uthus',
        'hunds', 'duns', 'medurs', 'tons', 'odens', 'ehuru', 'huru', 'metron', 'modest', 'noder', 'moders', 'tenor',
        'smort', 'sond', 'rums', 'horden', 'huse', 'uret', 'osunt', 'underst', 'orent', 'trends', 'ormens', 'murens',
        'urdu', 'utred', 'sonder', 'stenmur', 'moturs', 'ohm', 'terms', 'torns', 'hest', 'snoret', 'neutrum', 'urs',
        'tordes', 'domens', 'enduro', 'metros', 'doms', 'ode', 'smorde', 'undret', 'modes', 'horns', 'rosten', 'dons',
        'duster', 'hudens', 'hems', 'nords', 'hors', 'ment', 'unders', 'demons', 'romen', 'modets', 'euros', 'rens',
        'enrum', 'hudton', 'modehus', 'utur', 'mostern', 'duons', 'meds', 'utrum', 'oset', 'hornets', 'dunst',
        'dunster', 'ondes', 'sundhet', 'smord', 'neuros', 'nedom', 'tehus', 'dront', 'moren', 'uthusen', 'rushen',
        'norms', 'shunt', 'moden', 'urdumt', 'husmodern', 'sedum', 'shoten', 'orts', 'hons', 'huds', 'duos', 'uterum',
        'emos', 'murs', 'oturs', 'rons', 'humorns', 'uren', 'etos', 'tensor', 'eurons', 'nuets', 'muns', 'mursten',
        'zest', 'rems', 'numerus', 'runde', 'numrets', 'uterus', 'hudtoner', 'mordets', 'sutur', 'orms', 'tonus',
        'surhet', 'turens', 'heds', 'somt', 'ters', 'mentors', 'rotens', 'eons', 'muser', 'hots', 'mensur', 'odet',
        'mordens', 'hordens', 'donets', 'meson', 'urets', 'stoder', 'rundhet', 'dunet', 'dusten', 'husnumret',
        'morens', 'urhem', 'underhus', 'emus', 'emon', 'husmoder', 'muntre', 'tenors', 'odes', 'rots', 'orsten',
        'remont', 'toners', 'turs', 'enrums', 'stendum', 'dumsnut', 'humors', 'rumt', 'nots', 'tornhus', 'hurusom',
        'domer', 'odets', 'demor', 'demors', 'domers', 'donet', 'dronts', 'dumhets', 'dunets', 'duor', 'duors',
        'emons', 'emun', 'emuns', 'enduros', 'hemorts', 'hords', 'horet', 'horets', 'hotens', 'hudtoners', 'hudtons',
        'husorden', 'medusor', 'metods', 'metrons', 'modens', 'modusen', 'moduset', 'monters', 'mords', 'mutors',
        'nedsmort', 'neutrums', 'noders', 'nods', 'noters', 'orundhet', 'orundhets', 'osunde', 'osundhet', 'oturens',
        'remonts', 'romens', 'ronds', 'rundhets', 'rusen', 'stoden', 'suturen', 'tonsur', 'undrets', 'urdum', 'urens',
        'urhems', 'uterums', 'utrums', 'zoners', 'zons'
      ]
    },
    // ===== 4. Eurovision i Wien =====
    {
      tema: 'Eurovision i Wien',
      type: 'map', text: 'Var är bilden tagen?', image: 'bilder/982299561_1628328699340555_4909057636591546457_n.jpg',
      target: { lat: 48.2025, lng: 16.3332, name: 'Wiener Stadthalle, Wien' },
      center: [20, 0], zoom: 2, maxKm: 600,
      time: 30
    },
    {
      tema: 'Eurovision i Wien',
      type: 'board', text: 'Den här låten var årets mest spelade på Spotify i världen',
      clip: { youtube: 'https://youtu.be/HNfpew7qhms', start: 0, end: '1:00' },   // Djo – End of Beginning
      parts: [
        { q: 'Vad heter artisten?', a: 'Djo' },
        { q: 'Från vilken TV-serie är artisten känd?', a: 'Stranger Things' }
      ],
      time: 60
    },
    {
      tema: 'Eurovision i Wien',
      type: 'board', text: 'Medley! Gamla låtar som fick nytt liv på topplistorna – skriv låt och artist',
      // Ett tryck på "Spela medleyt" kör alla fem i följd. Justera start/length (sekunder eller m:ss).
      sequence: { label: 'Spela medleyt', crossfade: 0.6 },   // låtarna tonas in i varandra
      clips: [
        { youtube: 'https://youtu.be/tD4HCZe-tew', start: '0:49', end: '1:10',    // Lush Life
          alt: ['https://youtu.be/RG-D4bcg54s', 'https://youtu.be/_r9zpLoQ3Zc'] },
        { youtube: 'https://youtu.be/Ys7-6_t7OEQ', start: '2:35', end: '3:12',    // Beauty And A Beat
          alt: ['https://youtu.be/Lf9OgcXV5cE'] },
        { youtube: 'https://youtu.be/Ahha3Cqe_fk', start: '0:20', end: '1:01',    // The One That Got Away
          alt: ['https://youtu.be/5ZsotZ-IqZs'] },
        { youtube: 'https://youtu.be/Zi_XLOBDo_Y', start: '0:00', end: '0:15',    // Billie Jean
          alt: ['https://youtu.be/Kr4EQDVETuA', 'https://youtu.be/P_7q2RJtVQA'] },
        { youtube: 'https://youtu.be/NdYWuo9OFAw', start: '0:30', end: '1:09',    // Iris
          alt: ['https://youtu.be/zDOILKOOUCo', 'https://youtu.be/Wjg5A9VtnIE'] }
      ],
      parts: [
        { q: 'Låt 1', a: 'Lush Life – Zara Larsson' },
        { q: 'Låt 2', a: 'Beauty and a Beat – Justin Bieber och Nicki Minaj' },
        { q: 'Låt 3', a: 'The One That Got Away – Katy Perry' },
        { q: 'Låt 4', a: 'Billie Jean – Michael Jackson' },
        { q: 'Låt 5', a: 'Iris – The Goo Goo Dolls' }
      ],
      time: 240   // gott om tid medan låtarna spelas
    },
    // ===== 5. Sverige–Tunisien i fotbolls-VM =====
    {
      tema: 'Sverige–Tunisien i fotbolls-VM',
      type: 'map', text: 'Var är bilden tagen?', image: 'bilder/sweden-1-0-tunisia-world-cup-2026-2048x1365.jpg',
      target: { lat: 25.669, lng: -100.2445, name: 'Estadio BBVA, Monterrey (Mexiko)' },
      center: [20, 0], zoom: 2, maxKm: 1500,
      time: 30
    },
    {
      tema: 'Sverige–Tunisien i fotbolls-VM',
      type: 'choice', text: 'Vem är VM-historiens främste målskytt?',
      options: ['Lionel Messi', 'Kylian Mbappé', 'Cristiano Ronaldo', 'Harry Kane'],
      answer: 1, time: 20   // Mbappé, 22 mål efter VM 2026
    },
    {
      tema: 'Sverige–Tunisien i fotbolls-VM',
      type: 'board', text: 'VM-låtarna – lyssna och skriv på whiteboarden',
      clips: [
        // knapparna får inte avslöja titlarna
        { youtube: 'https://youtu.be/fcnDmrtj6Sk', start: '0:50', end: '1:42', label: 'Låt 1' },              // Dai Dai
        { youtube: 'https://youtu.be/7Mr3B6thNrQ', start: 0, label: 'Låt 2 – VM-hymnen' }   // DNA, hela låten – klicka igen för att stoppa
      ],
      parts: [
        { q: 'Låt 1: Vad heter låten?', a: 'Dai Dai' },
        { q: 'Låt 1: Vilka två artister gjorde låten?', a: 'Shakira och Burna Boy', n: 2 },   // n = antal rätta artister att räkna
        { q: 'Låt 2: Nämn två av artisterna bakom VM-hymnen', a: 'Två av: Andrea Bocelli, David Guetta, Megan Thee Stallion, EJAE (låten heter DNA)', n: 2 }
      ],
      time: 120
    },
    // ===== 6. Det nya kattdjuret från Bolivia =====
    {
      tema: 'Det nya kattdjuret från Bolivia',
      type: 'map', text: 'Var är bilden tagen?', image: 'bilder/Leopardus_tilcayo_(5x3_cropped).jpg',
      target: { lat: -16.212, lng: -67.745, name: 'Senda Verde, Yungas (Bolivia)' },
      center: [20, 0], zoom: 2, maxKm: 1500,
      time: 30
    },
    {
      tema: 'Det nya kattdjuret från Bolivia',
      type: 'choice', text: 'Vilken av dessa är en ozelot?',
      images: ['bilder/serval.png', 'bilder/karakal.jpg', 'bilder/panterlo.jpg', 'bilder/ozelot.jpg'],
      answer: 3,            // A serval, B karakal, C panterlo (iberiskt lodjur), D ozelot
      time: 20
    },
    {
      tema: 'Det nya kattdjuret från Bolivia',
      type: 'choice',
      text: 'Den 20 november 2026 hävdade en matematiker på Anthropic att han tillsammans med Claude bevisat ett 167 år gammalt matematiskt problem. Vilket?',
      options: ['Goldbachs förmodan', 'Riemannhypotesen', 'P mot NP-problemet', 'Collatz förmodan'],
      answer: 1, time: 20
    },
    {
      tema: 'Det nya kattdjuret från Bolivia',
      type: 'number', text: 'Vilket tal kommer härnäst i varje följd?',
      labels: ['1, 1, 2, 3, 5, 8, 13, ?', '2, 3, 5, 7, 11, 13, ?', '2, 6, 12, 20, 30, ?'],
      answer: [21, 17, 42], start: ['', '', ''],
      explain: ['Fibonacci – summan av de två föregående talen', 'Primtal', 'Skillnaden ökar med 2 (4, 6, 8, 10, 12) – n·(n+1)'],
      time: 90   // alla tre visas och rättas samtidigt; varje följd rätt eller fel (333 p styck)
    },
    // ===== 7. GTA VI och årets filmer (19 november) =====
    {
      tema: 'GTA VI och årets filmer',
      type: 'map', text: 'Var ligger förebilden till den fiktiva stad som GTA VI utspelar sig i?',
      image: 'bilder/gta.jpg',   // ligger i bildmappen på datorn (publiceras inte)
      target: { lat: 25.7743, lng: -80.1937, name: 'Miami, Florida (USA)' },
      maxKm: 1500, time: 30
    },
    {
      tema: 'GTA VI och årets filmer',
      type: 'choice', text: 'Vad heter den fiktiva staden som GTA VI utspelar sig i?',
      options: ['Liberty City', 'Vice City', 'Los Santos', 'San Fierro'],
      answer: 1, time: 20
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
    },
    // ===== 8. Sveriges nya regering =====
    {
      tema: 'Sveriges nya regering',
      type: 'map', text: 'Var är bilden tagen?', image: 'bilder/Regeringen_Kristersson_II.jpg',
      target: { lat: 59.3274, lng: 18.0716, name: 'Lejonbacken vid Stockholms slott' },
      maxKm: 2,
      time: 30
    },
    {
      tema: 'Sveriges nya regering',
      type: 'number', text: 'Hur många dagar tog det mellan valet och att Ulf Kristersson valdes till statsminister igen?',
      answer: 78, unit: 'dagar', min: 0, maxDiff: 30, time: 30
    },
    {
      tema: 'Sveriges nya regering',
      type: 'choice', text: 'Vilken av skjortorna skänkte Elisabeth Thand Ringqvist till Musikhjälpen?',
      images: ['bilder/watermarked_img_3223316961201288599.jpg', 'bilder/watermarked_img_5007154745111393339.jpg', 'bilder/skjorta_rand.jpeg', 'bilder/skjorta_enfargad.jpeg'],
      answer: 1,            // A röd, B grön (rätt), C randig blå/beige, D enfärgad olivgrön
      time: 20
    },
    // ===== 9. USA:s bombning av Havanna =====
    {
      tema: 'USA:s bombning av Havanna',
      type: 'map', text: 'Var är bilden tagen?', image: 'bilder/AttackCuba.webp',
      target: { lat: 23.1458, lng: -82.3333, name: 'Örlogsvarvet i Casablanca, Havannas hamn (Kuba)' },
      maxKm: 1500,
      time: 30
    },
    {
      tema: 'USA:s bombning av Havanna',
      type: 'board', text: 'Vad är den röda tråden i varje låtgrupp?',
      // En medley-knapp per grupp – låtarna i gruppen tonas in i varandra. Tider: start/end.
      groupOptions: { crossfade: 0.6 },
      groups: [
        { label: 'Grupp 1', clips: [   // Röd
          { youtube: 'https://youtu.be/mzJj5-lubeM', start: '0:00', end: '0:12', alt: ['https://youtu.be/U7k2qv8KTDI'] },   // Red Hot Chili Peppers – Scar Tissue
          { youtube: 'https://youtu.be/Fpu5a0Bl8eY', start: '0:30', end: '0:45', alt: ['https://youtu.be/AT_0zXw2rRo'] },   // Nena – 99 Luftballons
          { youtube: 'https://youtu.be/NCOtREEomxg', start: '0:33', end: '0:49', alt: ['https://youtu.be/KmnLGmWblhU'] },   // Kapten Röd – In kommer ting
          { youtube: 'https://youtu.be/T9Jcs45GhxU', start: '0:30', end: '0:56', alt: ['https://youtu.be/9HMDUtirtJM'] },   // Chris de Burgh – The Lady in Red
        ] },
        { label: 'Grupp 2', clips: [   // Säldjur
          { youtube: 'https://youtu.be/0BU4PMtMakA', start: '0:00', end: '0:23', alt: ['https://youtu.be/sXNAP89rplM'] },   // Stevie Wonder – Signed, Sealed, Delivered I’m Yours
          { youtube: 'https://youtu.be/HdoYM8MaD78', start: '0:47', end: '1:04' },   // The Beatles – I Am the Walrus
          { youtube: 'https://youtu.be/hDd2G_V1rzc', start: '0:37', end: '1:10', alt: ['https://youtu.be/Kwdweif1YI0'] },   // Seal – Kiss from a Rose
        ] },
        { label: 'Grupp 3', clips: [   // Bär
          { youtube: 'https://youtu.be/u9l0YBKcGnY', start: '0:00', end: '0:26', alt: ['https://youtu.be/55_9o8LoWiw'] },   // Chuck Berry – You Never Can Tell
          { youtube: 'https://youtu.be/6Ejga4kJUts', start: '0:44', end: '1:01', alt: ['https://youtu.be/_TsLpeAlCyI'] },   // The Cranberries – Zombie
          { youtube: 'https://youtu.be/HtUH9z_Oey8', start: '0:00', end: '0:25', alt: ['https://youtu.be/44GB53rnI3c'] },   // The Beatles – Strawberry Fields Forever
        ] },
        { label: 'Grupp 4', clips: [   // 27-klubben
          { youtube: 'https://youtu.be/WGoDaYjdfSg', start: '0:41', end: '0:52', alt: ['https://youtu.be/cbG7HEEPE1o'] },   // Jimi Hendrix – Purple Haze
          { youtube: 'https://youtu.be/pkcJEvMcnEg', start: '0:00', end: '0:16', alt: ['https://youtu.be/ZpiEunhVs9o'] },   // Nirvana – Lithium
          { youtube: 'https://youtu.be/TJAfLE39ZZ8', start: '0:30', end: '0:46', alt: ['https://youtu.be/0WuqXvfLNj0'] },   // Amy Winehouse – Back to Black
          { youtube: 'https://youtu.be/SCngPse1iiI', start: '0:59', end: '1:18', alt: ['https://youtu.be/ms1oXOtvfNY'] },   // Janis Joplin – Piece of My Heart
        ] }
      ],
      parts: [
        { q: 'Grupp 1', a: 'Röd (99 röda ballonger, Kapten Röd, Red Hot Chili Peppers, Lady in Red)' },
        { q: 'Grupp 2', a: 'Säldjur (valross, Seal, Sealed)' },
        { q: 'Grupp 3', a: 'Bär (Berry, Cranberries, Strawberry)' },
        { q: 'Grupp 4', a: '27-klubben – artisterna dog när de var 27 år' }
      ],
      points: 1600, double: true,   // dubbla poäng: 400 p per rätt tråd (visas som "Dubbla poäng!" på TV:n)
      time: 360
    }
  ]


};
