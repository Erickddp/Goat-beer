-- Acceso al panel del negocio sin pegar el ADMIN_TOKEN cada vez:
--  · sesiones con cookie (de pestaña o "recordar este dispositivo" 30 días), que se pueden cerrar a distancia;
--  · una clave propia del negocio que se cambia desde Ajustes (el ADMIN_TOKEN sigue como llave maestra);
--  · llaves de acceso (passkeys: Face ID, huella o el PIN del celular).
-- Ninguna tabla guarda secretos en claro: de la sesión, solo el hash del token; de la clave, su hash scrypt;
-- de la llave, la parte pública.

create table admin_sessions (
  id           bigint generated always as identity primary key,
  token_hash   text not null unique,
  label        text not null check (length(label) <= 80),
  method       text not null check (method in ('master', 'password', 'passkey')),
  remember     boolean not null,
  created_at   timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  expires_at   timestamptz not null
);
create index admin_sessions_expires on admin_sessions (expires_at);

-- Una sola fila: la clave propia del negocio.
create table admin_password (
  id         boolean primary key default true check (id),
  hash       text not null check (length(hash) <= 300),
  updated_at timestamptz not null default now()
);

create table admin_passkeys (
  id           text primary key check (length(id) <= 512),   -- id de la credencial (base64url)
  public_key   bytea not null,
  counter      bigint not null default 0,
  transports   text[] not null default '{}',
  name         text not null check (length(name) <= 60),
  created_at   timestamptz not null default now(),
  last_used_at timestamptz
);

-- Retos de un solo uso para registrar o usar una llave (duran 5 minutos).
create table admin_challenges (
  challenge  text primary key check (length(challenge) <= 200),
  kind       text not null check (kind in ('register', 'login')),
  expires_at timestamptz not null
);

alter table admin_sessions enable row level security;
alter table admin_password enable row level security;
alter table admin_passkeys enable row level security;
alter table admin_challenges enable row level security;
