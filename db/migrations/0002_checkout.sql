-- Fase 3: checkout, pagos, notificaciones y operación de pedidos.

-- ------------------------------------------------------------- pedidos

alter table orders
  -- Evita pedidos duplicados por doble clic o reintentos del navegador.
  add column idempotency_key text unique,
  -- 'reserved'  = el pedido aparta inventario (reserved += qty)
  -- 'committed' = el pago se confirmó y se descontó del stock
  -- 'released'  = ya no aparta ni descuenta nada (expiró, se canceló o se devolvió el stock)
  add column inventory_state text not null default 'released'
    check (inventory_state in ('reserved', 'committed', 'released')),
  add column payment_url    text,             -- URL de pago (Mercado Pago) para reintentar sin crear otro pedido
  add column payment_status text,             -- estado crudo de la pasarela (approved, pending, rejected…)
  add column paid_at        timestamptz,
  add column notified_at    timestamptz,      -- aviso al negocio enviado
  add column needs_review   boolean not null default false, -- algo raro (monto distinto, pago tardío sin stock…)
  add column locale         text not null default 'es' check (locale in ('es', 'en'));

-- Para la limpieza de reservas vencidas.
create index orders_reserved_until_idx on orders (reserved_until) where status = 'pending';

-- Historial de cambios de estado (auditoría y soporte).
create table order_events (
  id          bigint generated always as identity primary key,
  order_id    uuid not null references orders (id) on delete cascade,
  from_status text,
  to_status   text not null,
  source      text not null check (source in ('checkout', 'webhook', 'admin', 'cron', 'return')),
  note        text,
  created_at  timestamptz not null default now()
);
create index order_events_order_idx on order_events (order_id, created_at);

-- ------------------------------------------------------------- pagos

-- Notificaciones recibidas de la pasarela. La clave única hace idempotente el webhook.
create table payment_events (
  provider    text not null,
  event_id    text not null,
  payment_id  text,
  order_id    uuid references orders (id) on delete set null,
  status      text,
  payload     jsonb,
  received_at timestamptz not null default now(),
  primary key (provider, event_id)
);

-- ------------------------------------------------------------- límite de peticiones

create table rate_limits (
  key          text primary key,
  window_start timestamptz not null,
  hits         integer not null
);

alter table order_events   enable row level security;
alter table payment_events enable row level security;
alter table rate_limits    enable row level security;
