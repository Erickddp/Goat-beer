-- Recoger en la cervecería, envío gratis desde un monto y cupones de descuento.

-- ------------------------------------------------------------- zonas / formas de entrega

alter table delivery_zones
  -- 'delivery' = a domicilio (pide dirección) · 'pickup' = recoger en un punto (sin envío ni dirección)
  add column kind text not null default 'delivery' check (kind in ('delivery', 'pickup')),
  -- Envío gratis cuando el subtotal (después de descuento) llega a este monto. null = nunca.
  add column free_shipping_from_cents integer check (free_shipping_from_cents >= 0),
  -- Texto para el comprador: dirección y horario del punto de recogida, o tiempos de entrega de la zona.
  add column details text;

-- ------------------------------------------------------------- cupones

create table coupons (
  code                text primary key check (code ~ '^[A-Z0-9][A-Z0-9_-]{2,29}$'), -- siempre en mayúsculas
  description         text,
  kind                text not null check (kind in ('percent', 'fixed', 'free_shipping')),
  -- percent: 1–100 · fixed: centavos · free_shipping: se ignora
  value               integer not null default 0 check (value >= 0),
  min_subtotal_cents  integer not null default 0 check (min_subtotal_cents >= 0),
  max_uses            integer check (max_uses > 0),        -- null = sin límite
  uses                integer not null default 0 check (uses >= 0),
  once_per_customer   boolean not null default true,       -- por teléfono
  starts_at           timestamptz,
  ends_at             timestamptz,
  active              boolean not null default true,
  created_at          timestamptz not null default now(),
  check (kind <> 'percent' or value between 1 and 100)
);
alter table coupons enable row level security;

-- ------------------------------------------------------------- pedidos

alter table orders
  add column fulfillment     text not null default 'delivery' check (fulfillment in ('delivery', 'pickup')),
  add column discount_cents  integer not null default 0 check (discount_cents >= 0),
  add column coupon_code     text references coupons (code) on update cascade,
  -- El uso del cupón se cuenta al crear el pedido y se devuelve si vence o se cancela sin pagar.
  add column coupon_released boolean not null default false;

alter table orders drop constraint orders_check;
alter table orders add constraint orders_total_check
  check (total_cents = subtotal_cents - discount_cents + shipping_cents and discount_cents <= subtotal_cents);

create index orders_coupon_idx on orders (coupon_code, customer_phone) where coupon_code is not null;

-- ------------------------------------------------------------- bitácora: también cupones

alter table admin_audit drop constraint admin_audit_entity_check;
alter table admin_audit add constraint admin_audit_entity_check
  check (entity in ('product', 'inventory', 'zone', 'coupon'));
