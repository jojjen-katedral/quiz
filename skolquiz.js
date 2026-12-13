// =============================================================
//  SKOLQUIZ – "Var är bilden tagen?"
//  Öppna skol.html på TV-datorn. Mobilerna går med som vanligt.
// =============================================================
//  Fotona ligger INTE i repot. I lobbyn väljer du mappen med bilderna
//  på din dator; de visas bara på TV:n. Filnamnet (utan .jpg) ska vara
//  samma som  bild  i listan nedan, t.ex.  aulan.jpg  ->  bild: 'aulan'.
//
//  Platserna: pricka ut dem i verktyget Skolkartor och tryck på
//  "Kopiera listan". Klistra sedan in raderna i  questions  nedan
//  (ersätt de gamla). Varje rad är en fråga:
//
//    { bild: 'aulan', plan: 300, x: 241.2, y: 100.8 },
//
//  Frivilligt per rad:  time: 60  (sekunder),  text: 'Egen fråga?'
//  Raderna visas i den ordning de står.
//
//  UTFLYKTSBILDER visas på en karta över Östergötland. En sådan rad har
//  lat och lng (GPS-positionen) i stället för plan, x och y, plus  plats
//  (namnet som visas vid svaret). Före varje utflyktsbild visar TV:n
//  "Utflyktsbild!" så att alla är beredda. Flytta raden för att ändra
//  var i quizet den kommer:
//
//    { bild: '20240903_121705', lat: 58.42081, lng: 15.63092, plats: 'Stångån, Linköping' },
// =============================================================

window.QUIZ = {
  id: 'skol',                               // egen lagring, så att nyårsquizet inte påverkas
  title: 'Var är bilden tagen?',
  teams: ['Lag 1', 'Lag 2', 'Lag 3', 'Lag 4'],   // 2–4 lag
  teamScoring: 'average',                   // 'sum' eller 'average' (bra om lagen är olika stora)

  planSettings: {
    start: 300,          // planet som visas på mobilen vid första bilden
    time: 45,            // sekunder per bild (om raden inte har egen time)
    fullM: 1.5,          // full poäng (1000) inom så här många meter
    maxM: 20,            // 0 poäng vid så här många meter
    floorPenaltyM: null  // null = fel plan ger 0 p; ett tal = så många extra meter per plan
  },

  tripSettings: {
    center: [58.35, 15.6], // kartans mitt (Östergötland)
    zoom: 8,               // hur inzoomad kartan är från början
    time: 45,              // sekunder per utflyktsbild
    fullKm: 0.2,           // full poäng (1000) inom 200 m
    maxKm: 20              // 0 poäng vid 20 km
  },

  questions: [
    { bild: 'aulan', plan: 300, x: 241.2, y: 100.8 },
    { bild: 'soren', plan: 200, x: 231.6, y: 160 },
    { bild: 'staty', plan: 400, x: 255.9, y: 116.1 },
    { bild: '437', plan: 400, x: 316.7, y: 138.6 },
    { bild: '20240903_121705', lat: 58.42081, lng: 15.63092, plats: 'Stångån, Linköping' },
    { bild: '438-arbetsrum-skylt', plan: 400, x: 356.5, y: 138.2 },
    { bild: 'akvareller', plan: 500, x: 343.3, y: 135.7 },
    { bild: 'bank-tradaffisch', plan: 500, x: 367.7, y: 129.5 },
    { bild: 'klotter', plan: 400, x: 422.8, y: 91.3 },
    { bild: '20240823_153434', lat: 58.39609, lng: 15.57807, plats: 'Campus Valla, Linköpings universitet' },
    { bild: 'mindwarp', plan: 400, x: 285.8, y: 139.5 },
    { bild: 'olivian', plan: 400, x: 260.7, y: 98.8 },
    { bild: 'personalrum-200', plan: 200, x: 231.3, y: 102.6 },
    { bild: 'runt-fonster', plan: 500, x: 205.7, y: 138.2 },
    { bild: '20250507_104128', lat: 58.32983, lng: 14.81491, plats: 'Tåkern, Glänås' },
  ]
};
