-- Reseñas abiertas: quien compró por Instagram, WhatsApp o en un punto de venta no tiene pedido en el sitio.
-- Sin pedido no llevan la marca "compra verificada" (order_id nulo). Todas siguen pasando por aprobación.
alter table reviews alter column order_id drop not null;
alter table reviews add column beer_id text references beers (id) on delete set null;
-- Usuario de Instagram que la persona quiso mostrar, sin @.
alter table reviews add column instagram text check (instagram ~ '^[a-z0-9._]{1,30}$');

-- Fotos ya reducidas por el navegador (JPEG, sin metadatos). Aparte de `reviews` para no leerlas en los listados.
create table review_photos (
  review_id  uuid not null references reviews (id) on delete cascade,
  kind       text not null check (kind in ('photo', 'avatar')),
  data       bytea not null check (octet_length(data) <= 700000),
  width      integer not null check (width > 0),
  height     integer not null check (height > 0),
  primary key (review_id, kind)
);
alter table review_photos enable row level security;
