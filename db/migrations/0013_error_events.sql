-- Avisos de errores: cada problema distinto (huella) es una fila; las repeticiones suben el contador.
-- Así el dueño recibe un aviso por problema (y un recordatorio si sigue pasando), no cien.
create table error_events (
  id            bigint generated always as identity unique,
  fingerprint   text primary key check (length(fingerprint) <= 600),
  source        text not null check (source in ('server', 'client', 'job')),
  scope         text not null check (length(scope) <= 60),
  message       text not null check (length(message) <= 600),
  path          text check (length(path) <= 200),
  digest        text check (length(digest) <= 60),
  count         integer not null default 1,
  first_seen    timestamptz not null default now(),
  last_seen     timestamptz not null default now(),
  last_alert_at timestamptz,
  resolved_at   timestamptz
);
create index error_events_last_seen on error_events (last_seen desc);
alter table error_events enable row level security;
