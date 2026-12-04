-- A qué cerveza pertenece cada presentación (content/beers.ts). null = no es de una sola cerveza
-- (surtido, mercancía). Sirve para la página /tienda/[slug] y para agrupar la tienda por cerveza.
alter table products add column beer_id text;
create index products_beer_idx on products (beer_id) where beer_id is not null;
