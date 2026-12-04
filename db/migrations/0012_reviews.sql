-- Reseñas reales: solo de pedidos entregados, una por pedido, con moderación manual antes de publicar.
create table reviews (
  id            uuid primary key default gen_random_uuid(),
  order_id      uuid not null unique references orders (id) on delete cascade,
  product_id    text references products (id) on delete set null,
  rating        smallint not null check (rating between 1 and 5),
  body          text not null check (length(body) between 10 and 600),
  -- Nombre tal como la persona autorizó que se publique ("Ana R.").
  author_name   text not null check (length(author_name) between 2 and 40),
  city          text check (length(city) <= 40),
  consent       boolean not null check (consent),
  status        text not null default 'pending' check (status in ('pending', 'published', 'rejected')),
  source        text not null default 'web',
  created_at    timestamptz not null default now(),
  moderated_at  timestamptz
);
create index reviews_status_idx on reviews (status, created_at desc);
alter table reviews enable row level security;

alter table admin_audit drop constraint if exists admin_audit_entity_check;
alter table admin_audit add constraint admin_audit_entity_check
  check (entity in ('product', 'inventory', 'zone', 'coupon', 'component', 'beer', 'settings', 'review'));
