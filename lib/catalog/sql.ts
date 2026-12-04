/**
 * Fragmentos SQL compartidos por la vitrina, el checkout y el panel (texto fijo, sin valores del usuario).
 * Uso: `from products p left join beers b on b.id = p.beer_id` y `${sql.unsafe(EFFECTIVE_STATUS)} as status`.
 */

/** Estado real de una presentación: una cerveza oculta oculta sus presentaciones; una "próximamente" no se vende. */
export const EFFECTIVE_STATUS = `case
  when b.status = 'hidden' then 'hidden'
  when b.status = 'coming-soon' and p.status = 'available' then 'coming-soon'
  else p.status end`;

/** Unidades vendibles: la pieza más escasa manda (null = sin control de stock). */
// Ojo: `greatest(null, 0)` da 0 en Postgres; sin piezas con control hay que devolver null (sin límite), no "agotado".
export const AVAILABLE_UNITS = `(select case when count(*) = 0 then null
    else greatest(min(floor((i.stock - i.reserved)::numeric / c.quantity)), 0)::int end
  from product_components c join inventory_items i on i.id = c.item_id
  where c.product_id = p.id and i.stock is not null)`;
