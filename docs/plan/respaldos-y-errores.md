# Respaldos y avisos de errores

## Respaldos de la base

**Qué se respalda:** todas las tablas (pedidos, clientes, inventario, catálogo, cupones, reseñas, bitácora, ajustes),
menos contadores temporales (`rate_limits`) y el registro de errores. Es un respaldo **lógico** (JSON que genera
Postgres), independiente del proveedor: sirve igual en Supabase, Railway o Neon, y para mudarse de uno a otro.

**Cuándo:** diario a las 2:37 a. m. de Ciudad Juárez (`/api/cron/backup` en `vercel.json`), antes del resumen
de las 8 a. m. También con el botón **Respaldar ahora** del panel (Resumen → Respaldos de la base).

**Dónde:** en Vercel Blob, carpeta `respaldos/`, con nombre aleatorio. Sin Blob (desarrollo o servidor propio):
en `BACKUP_DIR` o `./backups`. Se guardan `BACKUP_KEEP_DAYS` días (30); los 3 más nuevos nunca se borran.

**Cifrado:** AES-256-GCM con una llave sacada de `BACKUP_ENCRYPTION_KEY` (scrypt). Aunque alguien consiga el
archivo, sin la frase no ve nombres, teléfonos ni direcciones. **Si se pierde la frase, los respaldos no se
pueden abrir**: guárdala en el gestor de contraseñas del dueño, no solo en Vercel.

**Si falla:** aviso inmediato por Telegram/n8n (`backup.failed`), el panel lo marca en rojo y el resumen diario
lo repite. El resumen también avisa si el último respaldo bueno tiene más de 36 h.

> Además, activa los respaldos propios del proveedor (Supabase: *Point in time recovery* en el plan Pro;
> Railway: *Backups* del volumen). Son la primera línea; los nuestros son la copia fuera del proveedor.

### Configurar (una vez)
1. Generar la frase: `openssl rand -base64 33` (o cualquier frase de 24+ caracteres).
2. En Vercel → Settings → Environment Variables: `BACKUP_ENCRYPTION_KEY` (Production). Guardarla también en el
   gestor de contraseñas.
3. Conectar el Blob store (el mismo de las fotos ya sirve) y `CRON_SECRET` (el cron lo manda solo).
4. Probar: panel → Respaldar ahora → Descargar, y hacer el ensayo de restauración de abajo.

### Restaurar
```bash
# 1) Ver qué trae (no toca ninguna base)
BACKUP_ENCRYPTION_KEY="la frase" npm run db:restore -- goat-2026-12-05T0937Z-xxxx.goatbk

# 2) Restaurar en una base NUEVA (recomendado), revisarla y luego apuntar DATABASE_URL del sitio a ella
DATABASE_URL=postgres://…nueva… npm run db:migrate
DATABASE_URL=postgres://…nueva… BACKUP_ENCRYPTION_KEY="la frase" npm run db:restore -- archivo.goatbk --yes
```
- Todo o nada (una transacción): si algo falla, la base queda como estaba.
- **Borra los datos actuales** de la base destino y pone los del respaldo.
- La base destino necesita todas las migraciones del respaldo; si tiene más nuevas, esas columnas toman su valor
  por defecto. Los ids siguen después del último restaurado.
- Acepta un archivo o la URL de Blob. Respaldo manual a archivo: `npm run db:backup -- --out ruta.goatbk`.
- Tras restaurar con el sitio en marcha, guarda cualquier cambio en el panel (o redepliega) para refrescar el caché.

**Ensayo:** hacer una restauración de prueba al lanzar y luego cada 3 meses. Las pruebas automáticas
(`tests/backup-errors-db.test.ts`) ya restauran en una base temporal y comparan tabla por tabla.

## Avisos de errores

**Qué se captura:**
- Errores del servidor que Next.js atrapa (páginas, API, acciones): `instrumentation.ts` → `onRequestError`.
- Errores que el código atrapa y antes solo iban a consola: crear pedido, Mercado Pago, webhook, confirmar pago,
  cotizar, catálogo, fotos, avisos de pedido, alertas de inventario, cron.
- Errores de JavaScript en el navegador de los clientes (`/api/errors`, solo de nuestro propio código).

**Cómo se avisa:** cada problema distinto (huella = origen + lugar + ruta + mensaje sin números) es una fila en
`error_events` con contador. Telegram/n8n (`error.alert`) avisan **la primera vez** y, si sigue pasando,
un recordatorio cada `ERROR_ALERT_QUIET_MINUTES` (60). Los del navegador avisan desde la 3.ª repetición
(`ERROR_ALERT_CLIENT_THRESHOLD`). Si la base es lo que falla, igual se avisa (contador en memoria).
`ERROR_ALERTS=0` apaga los avisos (se siguen registrando).

**Privacidad:** antes de guardar o avisar se quitan teléfonos (quedan los 2 últimos dígitos), correos,
contraseñas en cadenas de conexión, tokens de API y el token de `/pedido/…`. El navegador solo manda mensaje y ruta.

**En el panel:** Resumen → Errores del sitio: lugar, ruta, cuántas veces, primera y última. **Revisado** lo quita;
si vuelve a pasar, reaparece y avisa otra vez. Los revisados se borran solos a los 90 días.
El resumen diario incluye cuántos errores sin revisar hubo en 24 h.

**Logs:** cada error también sale en Vercel → Logs como una línea JSON con `"evt":"goat.error"` (filtrable).

### Monitoreo externo (recomendado, gratis)
Si se cae todo Vercel, el sitio no puede avisar de sí mismo. Dar de alta `https://<dominio>/api/health` en
UptimeRobot o Better Stack (cada 5 min, alerta por correo/Telegram). Responde 503 si la base no contesta.
Con `Authorization: Bearer <CRON_SECRET>` además dice si el respaldo está configurado, el último bueno y
cuántos errores sin revisar hay.
