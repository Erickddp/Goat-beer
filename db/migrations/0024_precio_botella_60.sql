-- Precio que dio el cliente el 2026-12-22: botella a $60. Solo se cambia si sigue en los $80 de la demo;
-- si ya lo movieron en el panel, se respeta.
update products set price_cents = 6000, updated_at = now() where id = 'mezquite-stout-1' and price_cents = 8000;

-- El six a $800 era una captura equivocada ($133.33 por botella). Queda "por confirmar" (se pregunta por DM)
-- hasta que el cliente dé el precio y se capture en el panel.
update products set price_cents = null, updated_at = now() where id = 'mezquite-stout-6' and price_cents = 80000;
