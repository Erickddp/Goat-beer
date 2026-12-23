-- Fotos de la portada que se manejan desde el panel: la galería y "Así se sirve".
-- Ya reducidas por el navegador (JPEG, sin metadatos). Mientras una sección no tenga fotos aquí,
-- la portada usa las que vienen con el sitio (content/instagram.ts y content/crave.ts).
create table site_photos (
  id         uuid primary key default gen_random_uuid(),
  section    text not null check (section in ('gallery', 'crave')),
  position   integer not null default 0,
  -- Qué se ve en la foto (para lectores de pantalla y el pie del visor).
  alt        text not null default '' check (char_length(alt) <= 200),
  -- Solo "Así se sirve": la frase grande y su renglón.
  title      text check (char_length(title) <= 60),
  body       text check (char_length(body) <= 160),
  hidden     boolean not null default false,
  data       bytea not null check (octet_length(data) <= 900000),
  width      integer not null check (width > 0),
  height     integer not null check (height > 0),
  created_at timestamptz not null default now()
);
create index site_photos_section_idx on site_photos (section, position, created_at);
alter table site_photos enable row level security;

-- Sabores de cada cerveza (las etiquetas de la sección "Sabores") y su tono servida.
alter table beers add column tastes text[] not null default '{}';
alter table beers add column tone text check (tone ~ '^#[0-9a-f]{6}$');

update beers set tastes = array['Café y cacao', 'Madera y humo', 'Dulzor de mezquite', 'Sedosa'], tone = '#6b3a1c' where id = 'mezquite-stout';
update beers set tastes = array['Maracuyá', 'Mango', 'Papaya', 'Cítricos', 'Maltas caramelo'], tone = '#c96a1e' where id = 'goat-ipa';
update beers set tastes = array['Maíz', 'Ligera', 'Final seco'], tone = '#e2ab2f' where id = 'tex-mex-lager';
update beers set tastes = array['Melón honeydew', 'Amargor suave', 'Frutal'], tone = '#edd272' where id = 'blonde-melon';
