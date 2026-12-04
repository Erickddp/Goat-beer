-- Alertas de inventario y control de la tienda para el dueño.

-- Umbral por pieza: avisar cuando lo disponible (existencias − apartado) llegue a este número.
-- null = el umbral general (LOW_STOCK_DEFAULT, 12).
alter table inventory_items add column low_stock_at integer check (low_stock_at >= 0 and low_stock_at <= 100000);
-- Último nivel avisado ('low' | 'out' | null): se avisa una vez por cambio de nivel, no en cada venta.
alter table inventory_items add column alert_level text check (alert_level in ('low', 'out'));
alter table inventory_items add column alert_at timestamptz;

-- Ajustes de la tienda que el dueño cambia desde el panel (p. ej. pausar ventas).
create table settings (
  key        text primary key check (key ~ '^[a-z][a-z0-9_.-]{1,40}$'),
  value      jsonb not null,
  updated_at timestamptz not null default now()
);
alter table settings enable row level security;

alter table admin_audit drop constraint admin_audit_entity_check;
alter table admin_audit add constraint admin_audit_entity_check
  check (entity in ('product', 'inventory', 'zone', 'coupon', 'component', 'beer', 'settings'));
