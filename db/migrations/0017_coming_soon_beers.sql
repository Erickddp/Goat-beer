-- La tarjeta genérica "Próximamente" se cambia por cervezas próximas con nombre propio (content/beers.ts;
-- la semilla las agrega). La genérica se oculta, no se borra: puede estar en pedidos o reseñas viejas.
update products set status = 'hidden', updated_at = now() where id = 'proximamente' and status = 'coming-soon';
