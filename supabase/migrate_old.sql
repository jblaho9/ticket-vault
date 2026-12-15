-- Prenos dát zo starého programu (TicketVault) do Ticket Managera.
-- Spusti AŽ PO schema.sql: SQL Editor -> New query -> vlož -> Run.
--
-- Staré tabuľky (tickets, pulls, accounts, financial_transactions) sa iba ČÍTAJÚ,
-- nič sa v nich nemení ani nemaže. Skript sa dá spustiť opakovane: čo už bolo
-- prenesené, sa preskočí.

begin;

-- 1) Podujatia (z lístkov aj pullov, rovnaký názov + dátum = jedno podujatie)
insert into tm_events (user_id, name, artist, venue, event_date, category)
select distinct on (s.user_id, lower(trim(s.event_name)), s.d)
  s.user_id,
  trim(s.event_name),
  case when s.artist like '%@%' or trim(coalesce(s.artist, '')) = '' then null else trim(s.artist) end,
  nullif(trim(coalesce(s.venue, '')), ''),
  s.d,
  case when s.event_name ~* '(cricket|football|futbal|soccer|olymp|nba|nhl|tennis|f1|\m[a-z]{3}-[a-z]{3}\M|\mvs\M)'
       then 'Šport' else 'Koncert' end
from (
  select user_id, event_name, artist, venue, nullif(trim(event_date::text), '')::date as d from tickets
  union all
  select user_id, event_name, null, null, nullif(trim(event_date::text), '')::date from pulls
) s
where coalesce(trim(s.event_name), '') <> ''
  and not exists (
    select 1 from tm_events e
    where e.user_id = s.user_id and lower(e.name) = lower(trim(s.event_name)) and e.event_date is not distinct from s.d
  )
order by s.user_id, lower(trim(s.event_name)), s.d, s.venue nulls last, s.artist nulls last;

-- 2) Kontakty: pre koho si pulloval + kto pulloval pre teba
--    "meno,email,telefón" -> meno = prvá časť, kontakt = zvyšok
insert into tm_contacts (user_id, name, contact)
select distinct on (s.user_id, lower(s.name)) s.user_id, s.name, s.contact
from (
  select user_id,
         trim(split_part(person_pulled_for, ',', 1)) as name,
         nullif(trim(substr(person_pulled_for, length(split_part(person_pulled_for, ',', 1)) + 2)), '') as contact
  from pulls where coalesce(trim(person_pulled_for), '') <> ''
  union all
  select user_id,
         trim(split_part(seller_person, ',', 1)),
         nullif(trim(substr(seller_person, length(split_part(seller_person, ',', 1)) + 2)), '')
  from tickets where ticket_source = 'PULLED_FOR_ME' and coalesce(trim(seller_person), '') <> ''
) s
where s.name <> ''
  and not exists (select 1 from tm_contacts c where c.user_id = s.user_id and lower(c.name) = lower(s.name))
order by s.user_id, lower(s.name), s.contact nulls last;

-- 3) Nákupy lístkov (BOUGHT = kúpil som ja, PULLED_FOR_ME = pull pre mňa)
insert into tm_lots (
  user_id, event_id, quantity, section, "row", seats, purchase_price, currency, fx_rate,
  purchase_date, account, status, puller_id, pull_fee, pull_received, pull_settled, notes, legacy_id
)
select
  t.user_id,
  e.id,
  greatest(coalesce(t.quantity, 1), 1),
  nullif(trim(coalesce(t.section, '')), ''),
  nullif(trim(coalesce(t."row", '')), ''),
  nullif(trim(coalesce(t.seat, '')), ''),
  coalesce(t.purchase_price, 0),
  'EUR', 1,
  nullif(trim(t.purchase_date::text), '')::date,
  case when t.artist like '%@%' then trim(t.artist) end,
  'in_stock',
  c.id,
  case when t.ticket_source = 'PULLED_FOR_ME' then coalesce(t.pull_fee, 0) else 0 end,
  t.ticket_source = 'PULLED_FOR_ME' and coalesce(t.sale_price, 0) > 0,
  t.ticket_source = 'PULLED_FOR_ME' and t.payment_status = 'Paid',
  nullif(concat_ws(' · ',
    nullif(trim(coalesce(t.notes, '')), ''),
    case when t.ticket_source <> 'PULLED_FOR_ME' and coalesce(trim(t.seller_person), '') <> '' then 'Od: ' || trim(t.seller_person) end
  ), ''),
  t.id::text
from tickets t
left join tm_events e
  on e.user_id = t.user_id and lower(e.name) = lower(trim(t.event_name)) and e.event_date is not distinct from nullif(trim(t.event_date::text), '')::date
left join tm_contacts c
  on t.ticket_source = 'PULLED_FOR_ME' and c.user_id = t.user_id
 and lower(c.name) = lower(trim(split_part(t.seller_person, ',', 1)))
where not exists (select 1 from tm_lots l where l.legacy_id = t.id::text);

-- 4) Predaje (lístky s predajnou cenou > 0)
--    Starý program nemal dátum predaja: použije sa dátum podujatia (alebo dnešok, ak ešte nebolo).
insert into tm_sales (
  user_id, lot_id, quantity, sale_date, platform, buyer, sale_price, fee, payout,
  currency, fx_rate, delivered, paid, notes
)
select
  l.user_id, l.id, l.quantity,
  least(coalesce(e.event_date, current_date), current_date),
  nullif(trim(coalesce(t.selling_platform, '')), ''),
  nullif(trim(coalesce(t.buyer, '')), ''),
  t.sale_price,
  coalesce(t.selling_fees, 0),
  t.sale_price - coalesce(t.selling_fees, 0),
  'EUR', 1,
  t.transfer_status = 'Transferred',
  t.payment_status = 'Paid',
  'Importované zo starého programu – dátum predaja je odhad'
from tickets t
join tm_lots l on l.legacy_id = t.id::text
left join tm_events e on e.id = l.event_id
where coalesce(t.sale_price, 0) > 0
  and not exists (select 1 from tm_sales s where s.lot_id = l.id);

-- 5) Pully pre iných
--    zisk v starom programe = pull_earnings − direct_costs
insert into tm_pulls (
  user_id, client_id, event_id, quantity, account, purchase_date, cost, agreed, received,
  currency, fx_rate, deal, transferred, settled, notes, legacy_id
)
select
  p.user_id, c.id, e.id,
  greatest(coalesce(p.quantity, 1), 1),
  case when a.id is not null then concat(a.account_name, ' (', a.platform, ')') end,
  nullif(trim(p.pull_date::text), '')::date,
  coalesce(p.direct_costs, 0),
  coalesce(p.pull_earnings, 0),
  case when p.payment_status = 'Paid' then coalesce(p.pull_earnings, 0) else 0 end,
  'EUR', 1, 'fee',
  p.transfer_status = 'Transferred',
  p.payment_status = 'Paid',
  nullif(trim(coalesce(p.notes, '')), ''),
  p.id::text
from pulls p
left join accounts a on a.id::text = p.account_id::text
left join tm_contacts c
  on c.user_id = p.user_id and lower(c.name) = lower(trim(split_part(p.person_pulled_for, ',', 1)))
left join tm_events e
  on e.user_id = p.user_id and lower(e.name) = lower(trim(p.event_name)) and e.event_date is not distinct from nullif(trim(p.event_date::text), '')::date
where not exists (select 1 from tm_pulls o where o.legacy_id = p.id::text);

-- 6) Ostatné príjmy a výdavky, s kategóriou podľa názvu (namiesto "Subscriptions")
insert into tm_transactions (user_id, date, kind, category, amount, currency, fx_rate, note, legacy_id)
select
  f.user_id,
  coalesce(nullif(trim(f.transaction_date::text), '')::date, current_date),
  case when f.transaction_type = 'INCOME' then 'income' else 'expense' end,
  case
    when f.description ~* '(k[oó]d|code|presale)' then
      case when f.transaction_type = 'INCOME' then 'Predaj kódov' else 'Presale kódy' end
    when f.description ~* 'sign.?up' then 'Signupy'
    when f.description ~* '(rent|pren[aá]j)' then 'Prenájom účtov'
    when f.description ~* '(prox|vpn)' then 'Proxy / VPN'
    when f.description ~* '(sim|[cč][ií]sl)' then 'SIM karty / čísla'
    when f.description ~* '(skupin|group|discord|cook)' then 'Skupiny / cook groups'
    when f.description ~* '(memb|mebre|[cč]lens|\+|klub|club|fan)' then 'Členstvá / fan kluby'
    when f.description ~* '(soft|bot|predplat)' then 'Softvér / predplatné'
    else coalesce(nullif(trim(f.category), 'Subscriptions'),
                  case when f.transaction_type = 'INCOME' then 'Iné príjmy' else 'Iné výdavky' end)
  end,
  abs(coalesce(f.amount, 0)),
  'EUR', 1,
  nullif(concat_ws(' · ', nullif(trim(coalesce(f.description, '')), ''), nullif(trim(coalesce(f.notes, '')), '')), ''),
  f.id::text
from financial_transactions f
where not exists (select 1 from tm_transactions x where x.legacy_id = f.id::text);

commit;

-- Kontrola: koľko je v starých a v nových tabuľkách
select 'lístky (starý)' as co, count(*) from tickets
union all select 'nákupy (nový)', count(*) from tm_lots where legacy_id is not null
union all select 'predaje (nový)', count(*) from tm_sales
union all select 'pully (starý)', count(*) from pulls
union all select 'pully (nový)', count(*) from tm_pulls where legacy_id is not null
union all select 'financie (starý)', count(*) from financial_transactions
union all select 'financie (nový)', count(*) from tm_transactions where legacy_id is not null
union all select 'podujatia', count(*) from tm_events
union all select 'kontakty', count(*) from tm_contacts;
