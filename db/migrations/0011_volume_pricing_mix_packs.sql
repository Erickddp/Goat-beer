-- Precios por volumen y paquetes armables ("arma tu six").

-- Escalones por presentación: [{ "minQty": 2, "priceCents": 33000 }, …], ordenados, cada uno más barato.
alter table products add column price_tiers jsonb not null default '[]'
  check (jsonb_typeof(price_tiers) = 'array' and jsonb_array_length(price_tiers) <= 6);

-- Paquete armable: botellas por paquete. null = presentación normal (receta fija en product_components).
alter table products add column mix_size integer check (mix_size between 2 and 48);

-- Opciones que se pueden elegir en un paquete armable: cada una es una pieza de inventario.
create table product_mix_options (
  product_id text not null references products (id) on delete cascade,
  item_id    text not null references inventory_items (id),
  label      text not null check (length(label) between 1 and 80),
  beer_id    text references beers (id) on delete set null,
  sort_order integer not null default 0,
  primary key (product_id, item_id)
);
create index product_mix_options_item_idx on product_mix_options (item_id);
alter table product_mix_options enable row level security;

-- Un pedido puede llevar el mismo producto dos veces con distinta mezcla: la llave pasa a ser el número de línea.
alter table order_items add column line_no integer;
update order_items oi set line_no = x.n
  from (select order_id, product_id, row_number() over (partition by order_id order by product_name) as n from order_items) x
 where x.order_id = oi.order_id and x.product_id = oi.product_id;
alter table order_items alter column line_no set not null;
alter table order_items drop constraint order_items_pkey;
alter table order_items add primary key (order_id, line_no);
create index order_items_product_idx on order_items (product_id);
-- Mezcla elegida (opción → botellas por paquete) y precio de lista, para ver el ahorro por volumen.
alter table order_items add column mix jsonb;
alter table order_items add column list_price_cents integer check (list_price_cents >= 0);
