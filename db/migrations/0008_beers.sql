-- Cervezas como datos (antes solo en content/beers.ts).
--
-- Modelo: cerveza (lo que va en el vaso: estilo, números, notas) → presentaciones (`products`: botella,
-- six, caja, lata…), cada una con su precio y su receta de inventario. Los sabores de una misma línea
-- ("Mezquite Stout" y "Mezquite Stout Café de olla") son cervezas distintas con el mismo `line`:
-- así cada sabor tiene su ficha, su página y su inventario, y la tienda puede agruparlos.
create table beers (
  id           text primary key check (id ~ '^[a-z0-9][a-z0-9-]{1,59}$'),
  slug         text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{1,79}$'),
  name         text not null,
  style        text not null default '',
  -- Agrupa sabores o variantes de la misma familia (null = cerveza suelta).
  line         text,
  -- Nombre corto del sabor dentro de su línea ("Original", "Café de olla").
  flavor       text,
  tagline      text not null default '',
  description  text not null default '',
  specs        jsonb,               -- { abv, ibu, srm, volumeMl }
  notes        jsonb not null default '[]'::jsonb,        -- [{ id, title, body }]
  ingredients  jsonb not null default '[]'::jsonb,
  pairings     jsonb not null default '[]'::jsonb,
  serving      text not null default '',
  image        jsonb,               -- { src, alt, width, height }
  status       text not null default 'coming-soon' check (status in ('available', 'coming-soon', 'hidden')),
  sort_order   integer not null default 0,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index beers_line_idx on beers (line) where line is not null;

-- Las cervezas que ya referencian los productos (0006) nacen con lo mínimo; `npm run db:seed` llena el resto.
insert into beers (id, slug, name, style, status)
  select distinct on (p.beer_id) p.beer_id, p.beer_id, split_part(p.name, ' · ', 1), p.style, 'available'
  from products p where p.beer_id is not null
  order by p.beer_id, p.units_per_pack
  on conflict (id) do nothing;

alter table products
  add constraint products_beer_fk foreign key (beer_id) references beers (id) on update cascade on delete set null;

-- Etiqueta corta de la presentación para el selector ("Botella", "Six", "Caja de 12", "Lata 473 ml").
-- null = se deduce de units_per_pack.
alter table products add column presentation text;

alter table admin_audit drop constraint admin_audit_entity_check;
alter table admin_audit add constraint admin_audit_entity_check
  check (entity in ('product', 'inventory', 'zone', 'coupon', 'component', 'beer'));

alter table beers enable row level security;
