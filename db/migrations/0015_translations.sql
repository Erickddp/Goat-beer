-- Traducciones del catálogo (inglés por ahora). Forma:
--   beers.translations    = {"en": {"name", "style", "tagline", "description", "serving", "notes", "ingredients", "pairings", "imageAlt"}}
--   products.translations = {"en": {"name", "style", "shortDescription", "presentation", "imageAlt"}}
-- Lo que falte se muestra en español (lib/catalog/localize.ts). El español sigue en las columnas de siempre.
alter table beers add column if not exists translations jsonb not null default '{}'::jsonb;
alter table products add column if not exists translations jsonb not null default '{}'::jsonb;
alter table beers add constraint beers_translations_object check (jsonb_typeof(translations) = 'object');
alter table products add constraint products_translations_object check (jsonb_typeof(translations) = 'object');
