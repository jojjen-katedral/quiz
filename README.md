# Nyårsquiz 🎆

Ett partyquiz där frågorna visas på TV:n och alla svarar med mobilen.
Ingen server och inget konto behövs: allt ligger på GitHub Pages. Mobilerna
pratar direkt med TV-sidan via [PeerJS](https://peerjs.com) (WebRTC).

## Kom igång (cirka 5 minuter)

1. Skapa ett nytt **publikt** repo på GitHub, till exempel `nyarsquiz`.
2. Ladda upp alla filer: *Add file → Upload files*, dra in allt och tryck *Commit*.
3. Gå till *Settings → Pages*. Under *Branch* väljer du `main` och `/ (root)` och trycker *Save*.
4. Efter någon minut ligger sidan på `https://<ditt-användarnamn>.github.io/nyarsquiz/`.

## På festen

- Öppna **`.../host.html`** i webbläsaren på datorn som är kopplad till TV:n och tryck ⛶ för helskärm.
- Gästerna skannar QR-koden och skriver sitt namn. Varje mobil är en deltagare – en person, eller ett lag som delar skärm och whiteboard.
- **Mellanslag** (eller knappen) tar quizet till nästa steg: fråga → svar → ställning → nästa fråga.
- Kartfrågor och whiteboardfrågor visas i två steg: först nålarna/whiteboardsen, sedan (på nytt tryck) rätt plats eller facit.
- En nål som satts ut men inte låsts räknas som svar när tiden är slut.
- Ljud: mjuk musik i lobbyn, frågemusik (startar efter klippet på frågor med klipp), lågmäld musik vid rättning, trumvirvel och fanfar för vinnaren. 🔊-knappen eller **M** växlar ljudnivå.
- Versionen syns längst ner i lobbyn – kolla den om en ändring inte verkar ha slagit igenom (GitHub Pages kan dröja ~10 min).
- Svaren visas automatiskt när tiden är ute eller när alla har svarat.
- Vid fritextfrågor kan du klicka på ett svar på TV:n för att ändra det mellan rätt och fel.
- Om en mobil låser sig eller sidan laddas om ansluter den igen av sig själv och behåller sina poäng.
  Även TV-sidan kommer ihåg spelet om den laddas om.

## Göra egna frågor

Redigera `questions.js` direkt på GitHub (pennikonen). Instruktionerna står överst i filen.
Det finns sju frågetyper: flerval, fritext, kartnål, datum, gissa siffran, rätt ordning och ordjakt.
Till ordjakten behövs en lista med godkända ord – be Claude ta fram den.
Vill du ha bilder lägger du dem i repot, till exempel `bilder/fyrverkeri.jpg`, och skriver
`image: 'bilder/fyrverkeri.jpg'` i frågan.

Koordinater till kartfrågor hittar du genom att högerklicka på en plats i Google Maps:
den första raden i menyn är `lat, lng`.

## Poäng

| Typ      | Poäng |
|----------|-------|
| Flerval  | 500–1000 vid rätt svar (snabbare svar ger mer) |
| Fritext  | 1000 vid rätt svar (små stavfel godkänns) |
| Kartnål  | 1000 vid träff, sedan linjärt ner till 0 vid `maxKm` |
| Datum    | 1000 vid exakt rätt datum/månad/år, linjärt ner till 0 vid `maxDiff` |
| Gissa siffran | 1000 vid exakt rätt, linjärt ner till 0 vid `maxDiff` (tal eller procent). Flera siffror, t.ex. ett resultat 5–1, ger medel av fälten |
| Rätt ordning | 1000 × andelen alternativ som hamnat på rätt plats |
| Ordjakt  | Ordpoäng per ord (100 för kortaste, +100 per extra bokstav, dubbelt för ord bara du hittade). Flest ordpoäng ger `maxPoints` (1500), övriga i proportion |

Med `showTop: 3` visar TV:n bara de tre bästa vid kartnål, datum, siffror, ordning och ordjakt.
Alla ser ändå sin egen placering på mobilen.

Poängen räknas per deltagare (mobil). Vill ni tävla i lag delar laget en mobil.

## Bra att veta

- Alla enheter behöver internet, men de behöver inte vara på samma wifi.
  Det fungerar säkrast om alla sitter på samma wifi.
- Testa i förväg med länken **”öppna testspelare”** i lobbyn. Den öppnar en spelare i en ny flik,
  och du kan öppna flera.
- PeerJS gratisserver används bara för att mobilen och TV:n ska hitta varandra. Svaren går sedan direkt mellan enheterna.
- Kartan kommer från OpenStreetMap, vars kartbilder är fria att använda i liten skala som den här.

## Spellista med quizets låtar och klipp

[Öppna spellistan på YouTube](https://www.youtube.com/watch_videos?video_ids=MUSGEArIp00,fcnDmrtj6Sk,7Mr3B6thNrQ,sAl9TL6oQ2A,Ys7-6_t7OEQ,tD4HCZe-tew,Ahha3Cqe_fk,Zi_XLOBDo_Y,NdYWuo9OFAw) – i quizordning:

1. Curlingbråket (fråga 6) – MUSGEArIp00
2. Shakira & Burna Boy – Dai Dai – fcnDmrtj6Sk
3. Bocelli, Guetta, Megan Thee Stallion & EJAE – DNA (More Than A Game) – 7Mr3B6thNrQ
4. Djo – End of Beginning – sAl9TL6oQ2A
5. Justin Bieber ft. Nicki Minaj – Beauty And A Beat – Ys7-6_t7OEQ
6. Zara Larsson – Lush Life – tD4HCZe-tew
7. Katy Perry – The One That Got Away – Ahha3Cqe_fk
8. Michael Jackson – Billie Jean – Zi_XLOBDo_Y
9. Goo Goo Dolls – Iris – NdYWuo9OFAw

Länken skapar en tillfällig spellista. Vill du behålla den: öppna den inloggad och välj Spara.
