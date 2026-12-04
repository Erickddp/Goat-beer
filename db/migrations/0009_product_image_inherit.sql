-- Las presentaciones de una cerveza heredan su foto (lib/catalog/server.ts: coalesce(p.image, b.image)).
-- Las semillas anteriores copiaban la botella genérica en cada producto: con eso, una foto nueva de la
-- cerveza subida desde el panel no se vería en sus presentaciones. Se quita solo esa copia genérica.
update products set image = null
where beer_id is not null and image->>'src' = '/media/_derived/bottle-cutout.png';
