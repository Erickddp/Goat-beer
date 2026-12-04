-- Bitácora de cambios hechos desde el panel (precios, inventario, zonas).
-- Para saber quién movió qué y cuándo, y poder deshacer a mano si hace falta.

create table admin_audit (
  id          bigint generated always as identity primary key,
  entity      text not null check (entity in ('product', 'inventory', 'zone')),
  entity_id   text not null,
  changes     jsonb not null,           -- { campo: { from, to } }
  note        text,
  created_at  timestamptz not null default now()
);
create index admin_audit_entity_idx on admin_audit (entity, entity_id, created_at desc);

alter table admin_audit enable row level security;
