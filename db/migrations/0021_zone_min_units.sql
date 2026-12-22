-- Pedido mínimo en botellas por zona ("el envío mínimo sería un 12", dicho por el cliente el 2026-12-22).
-- Un six cuenta como 6 y una caja como 12. null = sin mínimo de botellas. Se edita en el panel.
alter table delivery_zones
  add column min_units integer check (min_units between 1 and 999);

update delivery_zones set min_units = 12 where kind = 'delivery';

-- El mínimo de $6.00 era una captura equivocada: lo reemplaza el de botellas.
update delivery_zones set min_order_cents = null where kind = 'delivery' and min_order_cents = 600;
