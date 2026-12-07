-- Estadísticas propias, sin cookies (al estilo Plausible): un evento por visita/acción.
-- `visitor` = hash de IP + navegador + una sal que cambia cada día y se tira: cuenta personas por día
-- sin poder seguir a nadie de un día a otro ni saber quién es. No se guarda la IP.
create table analytics_events (
  id          bigint generated always as identity primary key,
  created_at  timestamptz not null default now(),
  name        text not null check (name in ('pageview', 'add_to_cart', 'checkout_start', 'whatsapp_click', 'social_click')),
  path        text not null check (length(path) <= 200),
  visitor     text not null check (length(visitor) <= 32),
  source      text check (length(source) <= 40),
  device      text check (device in ('mobile', 'tablet', 'desktop')),
  product_id  text check (length(product_id) <= 80),
  quantity    integer check (quantity between 1 and 999)
);
create index analytics_events_created on analytics_events (created_at);
create index analytics_events_name_created on analytics_events (name, created_at);
alter table analytics_events enable row level security;
