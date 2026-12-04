-- Freno a pedidos de mentira que apartan inventario: cuántos pedidos esperando pago tiene cada cliente.
-- `client_hash` es un hash de la IP (nunca la IP), el mismo que usan los límites de peticiones.
alter table orders add column client_hash text;
create index orders_pending_client_idx on orders (client_hash) where status = 'pending';
create index orders_pending_phone_idx on orders (customer_phone) where status = 'pending';
