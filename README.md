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

## Göra egna frågor – quiz-editorn

Öppna **editor.html** (https://jojjen-katedral.github.io/quiz/editor.html). Där kan du

- öppna nyårsquizet som startpunkt, eller börja på ett nytt quiz,
- lägga till frågor av alla typer: flerval (text eller bilder), fritext, kartnål, datum,
  siffror/talföljder, rätt ordning, ordjakt, "välj de största" och whiteboard med delfrågor a, b, c,
- välja för fritext om svaret skrivs **📱 på mobilen** (rättas automatiskt, du kan ändra vid facit)
  eller **🖊️ på whiteboard** (du rättar med ✓/✗),
- dra frågorna i ny ordning, kopiera och ta bort dem,
- förhandsvisa med ▶ (öppnar TV-sidan i granskningsläget),
- spara med 💾 till `quizzes/<namn>.json` i repot.

Sparade quiz spelas med `host.html?quiz=<namn>` eller väljs i lobbyn under "Quiz".
Fält som saknar egna rutor (YouTube-klipp, tabeller, extra kartor) ändras under "Avancerat (JSON)".

**GitHub-nyckel:** första gången du sparar ber editorn om en nyckel. Skapa den på
github.com → Settings → Developer settings → Fine-grained tokens → Generate new token,
med *Only select repositories: quiz* och *Repository permissions → Contents: Read and write*.
Nyckeln sparas bara i webbläsaren (aldrig i repot). Ta bort den under ⋯ → GitHub-nyckel.

**Bilder** läggs inte i repot (det är publikt). Skriv filnamnet, t.ex. `bilder/fyrverkeri.jpg`,
och välj bildmappen på datorn i lobbyn när quizet ska spelas.

Nyårsquizet ligger kvar i `questions.js` (instruktioner överst i filen) och laddas när ingen `?quiz=` anges.
Koordinater till kartfrågor hittar du genom att klicka på kartan i editorn eller söka på platsen.

## Poäng

Poängen anpassas efter hur många som tävlar. Varje fråga kan skilja högst ~1000 p mellan bästa och sämsta deltagare, så alla frågetyper väger lika.

| Typ | Poäng |
|---|---|
| Kartnål, datum, gissa siffran (ett tal), ordjakt | **Relativt:** 500 p efter placering (bäst 500, sist 0, övriga jämnt emellan – med 3 deltagare 500/250/0) + upp till 500 p för närhet. Lika svar delar placering. Inget svar = 0 |
| Flerval | 1000 p för rätt svar de första 5 sekunderna, sedan sjunkande till 500 p vid tidens slut. Fel = 0 |
| Whiteboard | Rätt/fel som värden rättar: 1000 p per fråga, lika delat på delfrågorna (t.ex. 5 låtar = 200 p per rätt) |
| Talföljder (flera tal) | Rätt/fel per följd: 1000 p delat på antalet följder |
| Fritext | 1000 vid rätt svar (små stavfel godkänns) |

Reglerna kan ändras med `scoring: { rankPoints, closePoints, choiceGrace, choiceMin }` i `questions.js`, och en enskild relativ fråga kan få `weight: 2`.

Poängen räknas per deltagare (mobil). Vill ni tävla i lag delar laget en mobil.

## Bra att veta

- Alla enheter behöver internet, men de behöver inte vara på samma wifi.
  Det fungerar säkrast om alla sitter på samma wifi.
- Testa i förväg med länken **”öppna testspelare”** i lobbyn. Den öppnar en spelare i en ny flik,
  och du kan öppna flera.
- PeerJS gratisserver används bara för att mobilen och TV:n ska hitta varandra. Svaren går sedan direkt mellan enheterna.
- Kartan kommer från OpenStreetMap, vars kartbilder är fria att använda i liten skala som den här.

## Spellista med quizets låtar och klipp

[Öppna spellistan på YouTube](https://www.youtube.com/watch_videos?video_ids=MUSGEArIp00,HNfpew7qhms,tD4HCZe-tew,Ys7-6_t7OEQ,Ahha3Cqe_fk,Zi_XLOBDo_Y,NdYWuo9OFAw,fcnDmrtj6Sk,7Mr3B6thNrQ) – i quizordning:

1. Curlingbråket (fråga 6) – MUSGEArIp00
2. Djo – End of Beginning (fråga 12) – HNfpew7qhms
3. Zara Larsson – Lush Life (fråga 13, medley) – tD4HCZe-tew
4. Justin Bieber ft. Nicki Minaj – Beauty And A Beat (13) – Ys7-6_t7OEQ
5. Katy Perry – The One That Got Away (13) – Ahha3Cqe_fk
6. Michael Jackson – Billie Jean (13) – Zi_XLOBDo_Y
7. Goo Goo Dolls – Iris (13) – NdYWuo9OFAw
8. Shakira & Burna Boy – Dai Dai (fråga 16) – fcnDmrtj6Sk
9. Bocelli, Guetta, Megan Thee Stallion & EJAE – DNA (16) – 7Mr3B6thNrQ

Länken skapar en tillfällig spellista. Vill du behålla den: öppna den inloggad och välj Spara.

### Spellista: Röda tråden (fråga 29)

[Öppna spellistan på YouTube](https://www.youtube.com/watch_videos?video_ids=mzJj5-lubeM,Fpu5a0Bl8eY,NCOtREEomxg,T9Jcs45GhxU,0BU4PMtMakA,HdoYM8MaD78,hDd2G_V1rzc,u9l0YBKcGnY,6Ejga4kJUts,HtUH9z_Oey8,WGoDaYjdfSg,pkcJEvMcnEg,TJAfLE39ZZ8,SCngPse1iiI) – grupp 1 (röd), 2 (säldjur), 3 (bär), 4 (27-klubben) i ordning.

### Poängjustering
På ställningssidan finns knappen **✏️ Justera poäng** som ger −100/−10/+10/+100 per deltagare (t.ex. om något rättats fel eller för bonus). Justeringen syns under poängen.

### Bibliotek
PeerJS, Leaflet och qrcode-generator ligger i `lib/` (licenser bredvid), så sidorna hämtar inga skript från andra webbplatser. Kartbilderna (CARTO), YouTube och PeerJS anslutningsserver kräver fortfarande internet.

### Numrering och ordning
Frågorna ligger i kronologisk ordning efter händelse och numreras 1, 2, 3 … Delfrågor som visas samtidigt i en fråga (talföljder, delar på whiteboardfrågor) heter a, b, c. Varje fråga har `tema:`; ställningen visas när ett tema är slut (före nästa kartfråga), och efter sista frågan går quizet direkt till vinnaren.

### Utkast
`host.html?quiz=utkast` laddar `utkast.js` i stället för `questions.js` (eget sparutrymme, så det riktiga quizet påverkas inte). Granska: `host.html?quiz=utkast&granska`.

### Frågetypen "Välj de största" (`pick`)
`items: [{ text, value }]`, `pick: 3`, `unit`. Listan visas i bokstavsordning; varje lag väljer `pick` st på mobilen och den största summan vinner (relativ poäng). Facit visar listan sorterad med staplar och vilka lag som valde vad.

### Under quizet
- **Facit får alltid plats:** innehållet skalas automatiskt så att inget behöver rullas (och växer när det finns tomt utrymme).
- **🖼️ Visa frågan** på facit-sidan visar frågan igen (bild, karta, tabell, alternativ och klippknappar); **◀ Tillbaka till facit** återgår.
- **◀ (eller ←-tangenten):** facit → nålar/dölj facit, ställning/vinnare → senaste facit, och från en nystartad fråga (innan någon svarat) tillbaka till förra facit. Rättningen kan ändras där tills nästa fråga startar.
- Sidan varnar om den lämnas mitt i ett quiz, och svep-bakåt på pekplattan är avstängt.
