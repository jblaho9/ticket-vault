-- Ticket Manager – databázová schéma pre Supabase
-- Spusti celý tento súbor v Supabase: SQL Editor -> New query -> vlož -> Run.
-- Každá tabuľka má Row Level Security: každý používateľ vidí iba svoje dáta.

-- Poistka: ak už existuje cudzia tabuľka s rovnakým názvom, skript skončí a nič nezmení.
do $$
declare r record;
begin
  for r in select * from (values
    ('tm_contacts','contact'), ('tm_events','category'), ('tm_lots','puller_id'), ('tm_sales','lot_id'),
    ('tm_pulls','client_id'), ('tm_transactions','kind'), ('tm_attachments','parent_type')) as v(tbl, col)
  loop
    if to_regclass('public.' || r.tbl) is not null and not exists (
      select 1 from information_schema.columns
      where table_schema = 'public' and table_name = r.tbl and column_name = r.col
    ) then
      raise exception 'Tabuľka % už existuje a nepatrí Ticket Managerovi – nič som nezmenil.', r.tbl;
    end if;
  end loop;
end $$;

-- Kontakty: pulleri (kupujú pre teba) a klienti (kupuješ pre nich)
create table if not exists tm_contacts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null,
  contact text,
  notes text,
  created_at timestamptz not null default now()
);

-- Podujatia
create table if not exists tm_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null,
  artist text,
  venue text,
  city text,
  event_date date,
  category text,
  notes text,
  created_at timestamptz not null default now()
);

-- Nákupy vstupeniek (jedna položka = jedna objednávka / balík lístkov)
create table if not exists tm_lots (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  event_id uuid references tm_events(id) on delete set null,
  quantity integer not null default 1,
  section text,
  row text,
  seats text,
  face_value numeric,            -- nominálna cena za 1 lístok
  purchase_price numeric not null default 0, -- celková nákupná cena vrátane poplatkov
  currency text not null default 'EUR',
  fx_rate numeric not null default 1,         -- 1 jednotka meny = x EUR
  source text,                   -- kde kúpené (Ticketmaster, Eventim...)
  order_number text,
  purchase_date date,
  account text,                  -- e-mail / účet, na ktorý je kúpené
  ticket_type text,              -- pdf | mobile | paper | other
  status text not null default 'in_stock', -- in_stock | listed | cancelled
  list_price numeric,            -- ponuková cena za 1 lístok
  list_platforms text,
  refunded numeric not null default 0,       -- vrátená suma pri zrušení (EUR)
  -- Pull pre mňa (niekto iný kúpil pre teba)
  puller_id uuid references tm_contacts(id) on delete set null,
  pull_fee numeric not null default 0,       -- poplatok pullerovi (EUR)
  pull_share_pct numeric not null default 0, -- podiel pullera zo zisku v %
  pull_paid numeric not null default 0,      -- koľko si pullerovi už zaplatil (EUR)
  pull_received boolean not null default false, -- poslal ti už lístky?
  pull_settled boolean not null default false,  -- vyrovnané s pullerom
  notes text,
  created_at timestamptz not null default now()
);

-- Predaje (k jednému nákupu môže byť viac predajov)
create table if not exists tm_sales (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  lot_id uuid not null references tm_lots(id) on delete cascade,
  quantity integer not null default 1,
  sale_date date,
  platform text,
  order_number text,
  buyer text,
  sale_price numeric not null default 0, -- predajná cena spolu
  fee numeric not null default 0,        -- poplatok platformy
  payout numeric not null default 0,     -- čistá výplata
  currency text not null default 'EUR',
  fx_rate numeric not null default 1,
  delivery_deadline date,
  delivered boolean not null default false,
  delivered_date date,
  payout_expected date,
  paid boolean not null default false,
  paid_date date,
  notes text,
  created_at timestamptz not null default now()
);

-- Pully pre iných (kupuješ na svoj účet pre niekoho iného).
-- Všetky tabuľky majú predponu tm_, aby sa nezrazili s inými tabuľkami v projekte.
create table if not exists tm_pulls (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  client_id uuid references tm_contacts(id) on delete set null,
  event_id uuid references tm_events(id) on delete set null,
  quantity integer not null default 1,
  details text,
  account text,                -- tvoj účet / e-mail, na ktorý si kúpil
  purchase_date date,
  cost numeric not null default 0,     -- koľko si zaplatil ty
  agreed numeric not null default 0,   -- dohodnutá suma, ktorú máš dostať spolu
  received numeric not null default 0, -- koľko si dostal od klienta spolu
  currency text not null default 'EUR',
  fx_rate numeric not null default 1,
  deal text,                   -- fee | split | other
  deal_note text,
  transferred boolean not null default false, -- lístky odoslané klientovi
  settled boolean not null default false,     -- všetko vyrovnané
  notes text,
  created_at timestamptz not null default now()
);

-- Ostatné príjmy a výdavky
create table if not exists tm_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  date date not null default current_date,
  kind text not null,          -- income | expense
  category text,
  amount numeric not null default 0,
  currency text not null default 'EUR',
  fx_rate numeric not null default 1,
  note text,
  created_at timestamptz not null default now()
);

-- Prílohy (PDF lístky, potvrdenia)
create table if not exists tm_attachments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  parent_type text not null,   -- lot | sale | pull
  parent_id uuid not null,
  name text not null,
  path text not null,
  created_at timestamptz not null default now()
);

-- Row Level Security
do $$
declare t text;
begin
  foreach t in array array['tm_contacts','tm_events','tm_lots','tm_sales','tm_pulls','tm_transactions','tm_attachments'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists "own rows" on %I', t);
    execute format('create policy "own rows" on %I for all using (user_id = auth.uid()) with check (user_id = auth.uid())', t);
  end loop;
end $$;

-- Prepojenie na záznamy zo starého programu (TicketVault), aby migrácia nič nezdvojila
alter table tm_lots add column if not exists legacy_id text;
alter table tm_pulls add column if not exists legacy_id text;
alter table tm_transactions add column if not exists legacy_id text;

-- Úložisko súborov (súkromné)
insert into storage.buckets (id, name, public)
values ('tm-attachments', 'tm-attachments', false)
on conflict (id) do nothing;

drop policy if exists "tm own files read" on storage.objects;
drop policy if exists "tm own files insert" on storage.objects;
drop policy if exists "tm own files delete" on storage.objects;
create policy "tm own files read" on storage.objects for select
  using (bucket_id = 'tm-attachments' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "tm own files insert" on storage.objects for insert
  with check (bucket_id = 'tm-attachments' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "tm own files delete" on storage.objects for delete
  using (bucket_id = 'tm-attachments' and (storage.foldername(name))[1] = auth.uid()::text);
