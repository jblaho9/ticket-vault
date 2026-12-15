# Ticket Manager – návod

## Vyskúšanie na počítači (demo režim)

V priečinku projektu spusti:

```
npm install
npm run dev
```

Otvor http://localhost:5173. Bez Supabase beží aplikácia v **demo režime**: dáta sú uložené len v tom prehliadači.

## Prechod zo starého programu (TicketVault na Netlify + Supabase)

Nový program používa **tú istú Supabase** ako starý, takže prihlásenie ostáva rovnaké.

1. Supabase → **SQL Editor** → New query → vlož `supabase/schema.sql` → **Run**.
   Vytvorí nové tabuľky; staré (`tickets`, `pulls`, `accounts`, `financial_transactions`) nechá tak.
2. Znova New query → vlož `supabase/migrate_old.sql` → **Run**. Skopíruje staré dáta do nových tabuliek
   a na konci ukáže počty (starý vs. nový). Dá sa spustiť opakovane, nič nezdvojí.
3. Authentication → vypni **Allow new users to sign up**.
4. Nasaď priečinok `dist` na Netlify (Deploys → pretiahni priečinok, alebo cez token a `netlify deploy`).
   Starú verziu vrátiš v Netlify → Deploys → staré nasadenie → *Publish deploy*.

## Spustenie online (mobil + počítač)

Potrebuješ dva bezplatné účty: **Supabase** (databáza a prihlásenie) a **Vercel** (hosting webu).

### 1. Supabase – databáza

1. Zaregistruj sa na https://supabase.com a vytvor nový projekt (región napr. *Frankfurt*). Heslo k databáze si ulož.
2. V projekte otvor **SQL Editor → New query**, vlož celý obsah súboru `supabase/schema.sql` a klikni **Run**.
3. **Authentication → Users → Add user → Create new user**: zadaj svoj e-mail a heslo a zaškrtni *Auto Confirm User*.
   Týmto sa budeš prihlasovať do aplikácie.
4. **Authentication → Sign In / Providers** (alebo *Settings*): vypni **Allow new users to sign up**, aby si nikto iný nevytvoril účet.
5. **Project Settings → API** (alebo *Data API* / *API Keys*): skopíruj **Project URL** a **anon public** kľúč.

### 2. Lokálne prepojenie (voliteľné)

Skopíruj `.env.example` ako `.env.local` a vlož tam URL a kľúč. Potom `npm run dev`. Aplikácia bude pýtať prihlásenie.

### 3. Vercel – zverejnenie webu

```
npx vercel login
npx vercel
```

Na otázky odpovedaj predvolenými hodnotami (Framework: *Vite*). Potom pridaj premenné prostredia:

```
npx vercel env add VITE_SUPABASE_URL production
npx vercel env add VITE_SUPABASE_ANON_KEY production
npx vercel --prod
```

Dostaneš adresu typu `https://ticketmanager-xxx.vercel.app`.

> *anon* kľúč je verejný a patrí do webu. Dáta chráni prihlásenie a pravidlá v databáze (Row Level Security): každý vidí iba svoje záznamy.

### 4. Na mobile ako aplikácia

Otvor adresu v prehliadači:
- **iPhone (Safari):** Zdieľať → *Pridať na plochu*.
- **Android (Chrome):** menu ⋮ → *Pridať na plochu* / *Inštalovať aplikáciu*.

## Prenesenie dát

- **Zo starého programu:** Nastavenia → *Import zo starého programu (CSV)*. Duplicitné riadky sa preskočia.
- **Z demo režimu do online verzie:** v demo režime urob *Stiahnuť zálohu (JSON)* a v online verzii *Obnoviť zo zálohy*.
- **Záloha:** Nastavenia → *Stiahnuť zálohu* občas spusti. Supabase free tier nerobí automatické zálohy.
  Free projekt sa po 7 dňoch bez používania uspí; prebudíš ho v Supabase jedným klikom.

## Ako sa ráta zisk

- **Predaj:** čistá výplata − nákupná cena predaných lístkov − poplatok pullerovi − podiel pullera zo zisku. Ráta sa v mesiaci predaja.
- **Pull pre iných:** koľko som dostal − koľko som zaplatil. Ráta sa v mesiaci nákupu.
- **Strata:** nepredané lístky po dátume podujatia a zrušené nákupy (mínus vrátené peniaze). Ráta sa v mesiaci podujatia.
- **Ostatné príjmy a výdavky:** v mesiaci zadaného dátumu.
- **Cudzia mena:** pri zadaní sa načíta kurz ECB k dátumu (dá sa prepísať) a všetko sa prepočíta na EUR.

## Vývoj

- `npm test` spustí testy výpočtov.
- `npm run build` vytvorí produkčnú verziu v `dist/`.
