-- Inventario por pieza física, no por presentación.
--
-- Antes: cada producto (botella, six, caja) tenía su propio stock, aunque fueran las mismas botellas.
-- Ahora: el inventario vive en `inventory_items` (p. ej. "botella de Mezquite Stout 355 ml") y cada
-- producto dice qué piezas consume (`product_components`): botella = 1, six = 6, caja = 12,
-- un pack surtido = 2 + 2 + 2 de tres cervezas. Sin componentes = sin control de stock.
-- Cada pedido guarda lo que apartó (`order_stock`): si después cambia la receta de un pack,
-- soltar o reponer ese pedido sigue cuadrando.

create table inventory_items (
  id          text primary key check (id ~ '^[a-z0-9][a-z0-9-]{1,59}$'),
  name        text not null,
  unit        text not null default 'botella',
  -- null = sin control (se vende sin límite, pero lo apartado se sigue contando).
  stock       integer check (stock >= 0),
  reserved    integer not null default 0 check (reserved >= 0),
  updated_at  timestamptz not null default now(),
  check (stock is null or reserved <= stock)
);

create table product_components (
  product_id  text not null references products (id) on delete cascade,
  item_id     text not null references inventory_items (id) on update cascade,
  quantity    integer not null check (quantity > 0),
  primary key (product_id, item_id)
);
create index product_components_item_idx on product_components (item_id);

create table order_stock (
  order_id    uuid not null references orders (id) on delete cascade,
  item_id     text not null references inventory_items (id) on update cascade,
  quantity    integer not null check (quantity > 0),
  primary key (order_id, item_id)
);

-- Lo que había: un artículo por producto con inventario, mismo id, 1 a 1. Nada cambia hasta que
-- el negocio agrupe presentaciones bajo una misma pieza desde el panel.
insert into inventory_items (id, name, stock, reserved, updated_at)
  select i.product_id, p.name, i.stock, i.reserved, i.updated_at
  from inventory i join products p on p.id = i.product_id;
insert into product_components (product_id, item_id, quantity)
  select product_id, product_id, 1 from inventory;
-- Pedidos que todavía tienen stock apartado o descontado: su foto de lo que consumieron.
insert into order_stock (order_id, item_id, quantity)
  select oi.order_id, oi.product_id, oi.quantity
  from order_items oi join inventory i on i.product_id = oi.product_id;

drop table inventory;

alter table admin_audit drop constraint admin_audit_entity_check;
alter table admin_audit add constraint admin_audit_entity_check
  check (entity in ('product', 'inventory', 'zone', 'coupon', 'component'));

alter table inventory_items enable row level security;
alter table product_components enable row level security;
alter table order_stock enable row level security;
