# Adminbehörighet – förberedelse, inte aktiverad

Den gamla SQL-filen förutsätter att alla autentiserade konton är administratörer.
Detta förslag skiljer behörigheten från vanlig inloggning.

1. Använd en separat, godkänd Supabase-testmiljö. Kontrollera befintliga policyer,
   tabellbehörigheter, privilegierade funktioner och aktuella adminroller.
2. Kör 01-prepare-admin-allowlist.sql som behörig databasägare.
3. Lägg till endast verifierade admin-kontons UUID i public.goalzone_admins med
   behörig databasadministration. Spara inte verkliga UUID:n eller nycklar i Git.
4. Kör 02-enforce-admin-matches.sql i testmiljön. Den stoppar om listan är tom.
5. Kontrollera att anonyma och vanliga autentiserade konton kan läsa men inte
   skapa, uppdatera, radera eller ändra adminlistan. Kontrollera att avsedda
   administratörer faktiskt kan skapa, uppdatera och radera syntetiska testmatcher.
   Testa också att borttagning från adminlistan återkallar skrivbehörighet.
6. Frontendens adminpanel behöver senare kontrollera is_goalzone_admin() och visa
   en tydlig nekad-behörighet-vy. Gör inte detta före godkänd backendförberedelse,
   annars riskerar den befintliga administratören att låsas ute.

Detta är en manuell, stegvis migreringskandidat utanför automatisk publicering.
Databasägaren och trusted service-role har fortfarande privilegierad åtkomst.
Inga riktiga databaser eller konton har ändrats. Testa aktuell Supabase-miljö och
planera rollback innan separat godkännande av produktionsmigrering.

## Lokal simulering (ingen nätverksanslutning till Supabase)

Kör `cd security && npm ci && node check.mjs`. Den isolerade PostgreSQL-motorn
använder syntetiska roller och en simulerad auth.uid(). Den verifierar tom
allowlist, anonym läsning, nekade skrivningar för vanliga konton, korrekt admin-CRUD,
skyddad allowlist, återkallad behörighet och en extra permissiv policy.
Detta är inte ett test av produktionsprojektets faktiska RLS eller auth-konfiguration.
