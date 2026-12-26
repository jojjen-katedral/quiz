// =============================================================
//  FRÅGOR – redigera den här filen för att göra ett eget quiz
// =============================================================
//  Sju frågetyper:
//
//  { type: 'choice', text, options: [...], answer: <index, 0 = första>, time }
//      Flerval. Rätt svar ger 500–1000 p beroende på hur snabbt man svarar.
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
//      Ordjakt. Gästerna bildar så många ord som möjligt av bokstäverna och skickar
//      dem ett i taget (mobilen säger direkt om ordet godkändes). Varje bokstav får
//      användas så många gånger som den finns. words = alla godkända ord – ordna gärna
//      vanligaste först (de vanliga visas under "Ingen hittade"). Ord som saknas i listan
//      kan du godkänna på TV:n vid svaret. Claude kan ta fram ordlistan åt dig.
//      Poäng: 100 p för ett ord med minLength bokstäver (standard 3), +100 per extra bokstav,
//      dubbelt om bara en spelare hittade ordet (unique: false stänger av),
//      +500 om alla bokstäver används (fullBonus). Det blir ordpoäng: den som har flest
//      får maxPoints (standard 1500) och övriga i proportion, så en ordjakt väger som 1–2 frågor.
//      scramble: true blandar bokstäverna i stället för att visa ordet. Ge gott om tid (60–120 s).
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
//  Alla typer kan ha  image: 'bilder/nagot.jpg'  som visas på TV:n.
//  time = sekunder att svara.
//  showTop: 3  (för hela quizet eller per fråga) visar bara de 3 bästa på TV:n
//      för kartnål, datum, siffror, ordning och ordjakt. Alla ser sin placering på mobilen.
// =============================================================

window.QUIZ = {
  title: 'Nyårsquiz 2026',
  teams: ['Raketerna', 'Bubbelgänget'],   // 2–4 lag
  teamScoring: 'sum',                     // 'sum' eller 'average' (bra om lagen är olika stora)
  showTop: 0,                             // 0 = visa alla svar på TV:n, 3 = bara topp 3
  mapStyle: 'carto',                      // kartnål på mobilen: 'carto', 'carto-dark', 'borders', 'dark', 'relief', 'satellite' eller 'labels'
  revealStyle: 'labels',                  // kartan på TV:n vid svaret
  cartoKey: 'cb1_5vk6_1_446233c8ab8c6a5fa739bf1c',                           // bara för 'carto'/'carto-dark'

  questions: [
    {
      type: 'choice',
      text: 'I vilket land firas nyår allra först?',
      options: ['Nya Zeeland', 'Kiribati', 'Japan', 'Australien'],
      answer: 1,
      time: 20
    },
    {
      type: 'map',
      text: 'Var släpps den berömda nyårskulan vid midnatt?',
      target: { lat: 40.7580, lng: -73.9855, name: 'Times Square, New York' },
      center: [35, -20],
      zoom: 2,
      maxKm: 3000,
      time: 40
    },
    {
      type: 'text',
      text: 'Vilken dikt läses traditionellt upp på Skansen vid tolvslaget?',
      answer: 'Nyårsklockan',
      accept: ['ring klocka ring'],
      time: 30
    },
    {
      type: 'choice',
      text: 'Hur många vindruvor äter man i Spanien vid tolvslaget?',
      options: ['7', '10', '12', '15'],
      answer: 2,
      time: 15
    },
    {
      type: 'map',
      text: 'Peka ut Skansen!',
      target: { lat: 59.3262, lng: 18.1036, name: 'Skansen, Stockholm' },
      center: [62, 16],
      zoom: 4,
      maxKm: 400,
      time: 40
    },
    {
      type: 'text',
      text: 'Vad kallas nyårsafton i Skottland?',
      answer: 'Hogmanay',
      time: 30
    },

    // ----- Exempel på de nya frågetyperna -----
    {
      type: 'date',
      text: 'Vilket datum greps Nicolás Maduro i Caracas?',
      answer: '2026-01-03',
      precision: 'day',
      min: '2026-01-01', max: '2026-12-31', start: '2026-06-15',
      maxDiff: 60,          // 60 dagar fel = 0 p
      time: 30
    },
    {
      type: 'number',
      text: 'Vad slutade Sveriges VM-premiär mot Tunisien?',
      answer: [5, 1],
      labels: ['Sverige', 'Tunisien'],
      min: 0,
      maxDiff: 3,           // 3 mål fel i ett fält = 0 p för det fältet
      time: 30
    },
    {
      type: 'order',
      text: 'Sätt händelserna under 2026 i rätt ordning!',
      items: [
        { text: 'Maduro grips i Caracas', info: '3 jan' },
        { text: 'OS i Milano–Cortina invigs', info: '6 feb' },
        { text: 'Eurovisionfinalen i Wien', info: '16 maj' },
        { text: 'Fotbolls-VM-finalen', info: '19 juli' }
      ],
      ends: ['Tidigast', 'Senast'],
      time: 40
    },
    {
      type: 'date',
      text: 'Vilket år tog Sverige sin största VM-seger, 8–0 mot Kuba?',
      answer: 1938,
      precision: 'year',
      maxDiff: 30,
      time: 25
    },
    {
      type: 'number',
      text: 'Ungefär hur många helt nya däggdjursarter beskrivs per år?',
      answer: 40,
      unit: 'arter',
      maxDiff: '75%',
      time: 25
    },
    {
      type: 'words',
      text: 'Ordjakt! Bilda så många ord du kan av bokstäverna i HORMUZSUNDET',
      letters: 'HORMUZSUNDET',
      minLength: 3,
      maxPoints: 1500,
      time: 90,
      // 457 godkända ord (svensk rättstavningsordlista, granskad), vanligast först
      words: [
        'det', 'som', 'med', 'den', 'men', 'hur', 'mer', 'hon', 'under', 'mot', 'ser', 'dem', 'sen', 'dom', 'ner',
        'ens', 'hem', 'runt', 'stor', 'tre', 'mest', 'hos', 'ute', 'emot', 'ord', 'tro', 'tur', 'hus', 'rum', 'ont',
        'son', 'stod', 'ned', 'huset', 'sent', 'rent', 'hot', 'stund', 'dum', 'ordet', 'redo', 'hund', 'ren', 'tusen',
        'mord', 'tom', 'dumt', 'utom', 'hen', 'mor', 'sten', 'modern', 'desto', 'red', 'ert', 'sur', 'ton', 'orden',
        'not', 'enormt', 'humor', 'enorm', 'rom', 'ost', 'morse', 'hustru', 'mun', 'mod', 'het', 'ort', 'store',
        'tron', 'metod', 'monster', 'otur', 'utomhus', 'don', 'dos', 'numret', 'orten', 'mordet', 'nord', 'euro',
        'storm', 'ond', 'sort', 'hud', 'trend', 'domen', 'mode', 'rest', 'set', 'torde', 'husen', 'sno', 'sunt',
        'sund', 'modernt', 'metro', 'surt', 'turen', 'snor', 'stunder', 'stormen', 'hets', 'huden', 'res', 'mens',
        'rot', 'horn', 'zon', 'moder', 'muren', 'moster', 'runtom', 'term', 'must', 'ros', 'torn', 'osten', 'modet',
        'mur', 'demo', 'mentor', 'mus', 'numer', 'hustrun', 'morden', 'utmed', 'mors', 'smet', 'ron', 'rund', 'zoner',
        'roten', 'norm', 'sorten', 'stred', 'ter', 'tros', 'mutor', 'nuet', 'tes', 'orm', 'dumhet', 'undre', 'toner',
        'utse', 'mos', 'tum', 'utser', 'demon', 'rosen', 'musen', 'monter', 'sure', 'euron', 'hens', 'est', 'duo',
        'humorn', 'noter', 'rush', 'shot', 'doser', 'duon', 'mes', 'hut', 'mods', 'sed', 'hoten', 'utreds', 'ormen',
        'sundet', 'uns', 'oturen', 'roms', 'dur', 'hum', 'oden', 'ordets', 'rond', 'onde', 'rus', 'emo', 'sto', 'nos',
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
    }
  ]
};
