# GoalZone – kodgranskning och lanseringsberedskap (2026-12-31)

Granskad bas: `29271c455d5f63b78fbbf6d29d401cc144775a3e` på `main`.

## Status

- Aktiv frontend är `src/`: Vite, React, TypeScript och Tailwind. `index.html` laddar `src/main.tsx`; TypeScript inkluderar `src`. Äldre kopior i repots rot kan förvilla framtida ändringar.
- Matchlista, matchdetaljer, lagfilter, favoriter, sökning, tabeller, skytteliga och adminpanel finns i koden.
- GitHub Actions för senaste tidigare PR-huvud (`3f20c5c`) rapporterade godkänt Validate GoalZone. Publiceringsjobbet för granskningsbasen rapporterade success. Detta bekräftar inte aktuella reella API-svar.
- Edge Functions anropas från frontend, men deras implementation finns inte i repot. Deras serverlogik, hemligheter, cache, kvoter och aktuella funktion kan inte granskas här.
- Testerna använder isolerade/simulerade API-svar; en separat riktig testbackend krävs.
- Ingen produktionsdata, livewebbplats, autentisering eller produktionskonfiguration har ändrats under denna granskning.

## Åtgärder och prioritering

| Prioritet | Observation | Rekommendation |
|---|---|---|
| P0 | SQL-schemat ger alla autentiserade användare skrivbehörighet via RLS med ovillkorliga policies. Frontend kontrollerar endast session. Om andra konton kan skapas är detta inte en riktig admin-gräns. | Kontrollera nuvarande projektpolicyer i en isolerad miljö. Inför explicit, serverkontrollerad adminbehörighet och negativa behörighetstester. Provisionera befintliga godkända admin-konton innan ändringen aktiveras; ingen migrationskörning utan särskilt godkännande. |
| P0 | Inga verkliga end-to-end-tester av Supabase och fotbollsdata är bekräftade. | Använd godkänd separat testmiljö och kör read-only kontraktstest; verifiera även tabell, skytteliga och fixture-detaljer manuellt. |
| P1 | Huvudbranchens protection-status var false; befintlig publiceringsworkflow aktiveras vid push på main och manuellt. | Kräv granskning och godkänd CI för main; kontrollera att manuell publicering bara kan köras från main. Ändra inte dessa inställningar utan uttryckligt godkännande. |
| P1 | Felaktiga API-svar för tabeller och skytteliga kunde nå React-renderingen; en matchrespons med success:false och en array kunde tolkas som giltig. | Åtgärdas i denna PR: validera responsen och rendera befintlig fel-/retryvy; matchkällans fel behandlas som partiellt fel. |
| P1 | Backendkod och fullständig migrationshistorik saknas i repot; den incheckade SQL-filen för matches är inte bevis för aktuell produktionsschema. | Lägg till versionshanterade migrationsfiler och Edge Functions utan nycklar eller riktig användardata, efter granskning. |
| P2 | Äldre dubbletter av komponenter i roten och olik Node-version i CI (22) och publicering (20). | Rensa först efter kontroll av importer och bygg; samordna versionerna i en egen PR. |
| P2 | Playwright hämtas utan låst version i CI. | Lås versionen genom devDependency och lockfil i en egen verifierad ändring. |
| P2 | Ingen .gitignore för lokala miljökonfigurationer. | Åtgärdas i denna PR; exkluderar .env-filer, beroenden, bygg och loggar, men behåller .env.example. Redan spårade filer påverkas inte. |

## Inför nästa publicering

- [ ] Verifiera den nya PR:ens automatiska CI, inklusive enhetstester, lint, typecheck, build och webbläsartester.
- [ ] Verifiera verkligt API-kontrakt i separat testmiljö, inklusive saknade eller null-värden i tabeller och skytteliga. De nya valideringarna följer kodens nuvarande fälttyper; faktiska data är ännu inte verifierade.
- [ ] Bekräfta att besökare och vanliga inloggade inte kan skriva, och att avsedda administratörer kan hantera matcher.
- [ ] Kontrollera manuellt mobil och desktop, laddning, felhantering, favoriter och matchdetaljer.
- [ ] Kontrollera datakällornas rättigheter, kvoter, driftsövervakning och återställningsplan.
- [ ] Inhämta uttryckligt godkännande innan merge eller publicering.

## Uppföljning 2026-12-31

- Den publicerade startsidan gick att öppna, men kommande matcher visade
  "Could not refresh matches" och listan var tom i granskningswebbläsaren.
  Konsolen rapporterade fel från både databasanropet och Edge Function.
  Backendorsaken kan inte fastställas från klienten; miljön kan också påverka åtkomsten.
- PR #4 stoppades av produktionsauditen för ws 8.23.0. Låsfilen har nu
  ws 8.23.4 och lokal produktionsaudit har rapporterat 0 sårbarheter.
  En fullständig audit av utvecklingsberoenden är fortfarande inte grön;
  en bred automatisk uppdatering gjordes inte till del av denna PR.
- Statusgräns i frontend: en LIVE-flagga med avspark äldre än sex timmar,
  en orimligt framtida LIVE-avspark eller en redan passerad "upcoming"
  visas inte som aktuell LIVE/kommande. Resultat och databasstatus skrivs
  inte om. Långvarigt avbrutna matcher kan behöva särskild status från källan.
- Mobil och desktop skiljer nu på tomt API-svar och utebliven hämtning.
  Footer påstår inte längre att riktig data är exempeldata.
- Backendtest kontrollerar även standings och scorers; en angiven fixture
  måste hittas. Endast publik nyckel accepteras. Inga produktionsanrop körda.
- Manuell SQL-kandidat i security/ har verifierats med syntetiska roller i
  en isolerad PostgreSQL-simulering. Den ingår inte i automatisk deployment,
  och frontendens admin-gate ändras inte före samordnad backendmigrering.
- 34 enhetstester godkända lokalt, TypeScript och produktionsbygge godkända,
  lint utan fel (två sedan tidigare befintliga varningar). Lokalt webbläsartest
  kunde inte starta då Chromium-binären saknades; GitHub Actions får köra det.

## Verifiering efter godkänd Supabase-återaktivering

- Projektet når `ACTIVE_HEALTHY` på befintlig gratisplan. Samtliga fyra public-tabeller har RLS aktiverat. Den manuella matchtabellen saknar rader; externa matcher kommer från fotbollsfunktionen och behöver inte skrivas till matchtabellen.
- Publicerad webbplats: kommande matchlistan laddade 86 poster, Premier League-filtret visade 20, ligatabellen och skytteligan renderade data. Live-vyn visade ingen pågående match. Detta bekräftar hämtning och rendering, inte oberoende riktighet hos leverantörens matchkalender.
- Den tillgängliga loggkontrollen för Edge/Function-loggar visade 0 poster med ERROR-nivå vid kontrollen. Det är ingen garanti för framtida driftsäkerhet.
- Den gamla SQL-filen speglar inte fullt ut det verkliga projektet: nuvarande matchpolicyer begränsar skrivningar till ett specifikt administratörskonto. Befintlig allowlist-kandidat är därför en framtida förbättring, inte ett akut krav för att öppna matchflödet. Granska aktuell behörighetsmodell innan migrering. Ingen riktig användaridentifierare ska sparas i Git.
- Supabase Advisors: inga kritiska fynd rapporterades; varningar för funktionsbehörighet, läckta lösenord och RLS-prestanda återstår. Cachetabellernas RLS utan policy kan vara avsiktlig åtkomst via serverrollen. Rensa inte index baserat på låg användning omedelbart efter paus.
- Föreslagna nästa steg i separat testprojekt: testa minsta nödvändiga funktionsbehörigheter, optimera RLS-uttryck och kontrollera att admin-CRUD, läsning och event triggers fortfarande fungerar. Kontrollera tillgänglighet för läckta lösenordsskydd på nuvarande plan; gör ingen automatisk uppgradering.
- Matchdetaljer har inte anropats i produktion: den driftsatta detaljfunktionen kan skriva cache/kvotdata och faller utanför den godkända read-only-kontrollen. Ingen produktionsmigrering, ompublicering, abonnemangsändring eller merge genomförd.
- Gratisprojekt kan pausas igen vid låg aktivitet. Bevaka projektets status och Supabase varningsmeddelanden; [officiell dokumentation om paus och återställning](https://supabase.com/docs/guides/platform/free-project-pausing). 
