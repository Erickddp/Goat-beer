import "server-only";
/**
 * Alertas de inventario: compara lo disponible de cada pieza (existencias − apartado) con su umbral
 * y guarda el nivel. Devuelve solo las piezas que empeoraron desde el último aviso, para avisar una vez.
 * Imports relativos con extensión .ts para poder probarse con `node --test --conditions=react-server`.
 */
import { db } from "../db/index.ts";
import { config } from "../config.ts";
import { isWorse } from "./levels.ts";

export interface StockAlert {
  id: string;
  name: string;
  unit: string;
  free: number;
  threshold: number;
  level: "low" | "out";
  previous: "low" | "out" | null;
  /** Productos a la venta que usan la pieza (los que se agotan con ella). */
  products: string[];
}

/**
 * Recalcula el nivel de todas las piezas con control de stock. Seguro con llamadas simultáneas: la condición
 * `alert_level is distinct from` se vuelve a evaluar con el renglón bloqueado, así que un cambio se reporta una vez.
 */
export async function syncStockAlerts(): Promise<StockAlert[]> {
  const sql = db();
  const d = config.lowStockDefault();
  const rows = await sql<(Omit<StockAlert, "level"> & { level: "low" | "out" | null })[]>`
    with lv as (
      select i.id, i.name, i.unit, i.stock - i.reserved as free,
        coalesce(i.low_stock_at, ${d}) as threshold, i.alert_level as previous,
        case when i.stock is null then null
             when i.stock - i.reserved <= 0 then 'out'
             when i.stock - i.reserved <= coalesce(i.low_stock_at, ${d}) then 'low'
        end as level
      from inventory_items i
    )
    update inventory_items i
       set alert_level = lv.level, alert_at = case when lv.level is null then null else now() end
      from lv
     where i.id = lv.id and i.alert_level is distinct from lv.level
    returning i.id, lv.name, lv.unit, coalesce(lv.free, 0)::int as free, lv.threshold::int as threshold, lv.level, lv.previous,
      coalesce((select array_agg(p.name order by p.units_per_pack, p.name)
                from product_components c join products p on p.id = c.product_id
                where c.item_id = i.id and p.status = 'available'), '{}') as products`;
  return rows.filter((r): r is StockAlert => r.level !== null && isWorse(r.previous, r.level));
}
