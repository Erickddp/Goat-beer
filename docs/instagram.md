# Instagram en el sitio

La sección **"La cabra también posa"** (home, antes de Pedidos), el ícono del footer y los datos para Google (`sameAs`) salen de `content/instagram.ts`.

## Tres niveles

| Nivel | Qué se ve | Qué hace falta |
|---|---|---|
| 1. Mosaico (hoy) | 5 fotos propias de la marca; cada una lleva al perfil | Nada |
| 2. Posts elegidos | Los posts que el cliente quiera destacar | Agregarlos a `curatedPosts` con su foto en `public/media/ig/` |
| 3. Feed automático | Los últimos 5 posts, se actualiza solo cada hora | `INSTAGRAM_ACCESS_TOKEN` en Vercel |

El sitio nunca inventa posts ni captions: si la API falla, cae al nivel 2 y luego al 1.

## Feed automático (nivel 3)

Requisitos: la cuenta debe ser **profesional** (Business o Creator). Se cambia en la app: Configuración → Tipo de cuenta y herramientas → Cambiar a cuenta profesional. Es gratis.

1. En [developers.facebook.com](https://developers.facebook.com/apps) crear una app tipo **Business** y agregar el producto **Instagram → API setup with Instagram login**.
2. En "Generate access tokens", agregar la cuenta de Instagram del cliente (él inicia sesión y acepta `instagram_business_basic`).
3. Copiar el token generado (ya es de larga duración, 60 días).
4. En Vercel → goat-beer → Settings → Environment Variables: `INSTAGRAM_ACCESS_TOKEN` (Production) y redeploy.
5. Listo: el cron de los lunes (`/api/cron/instagram`) renueva el token y lo guarda en la tabla `settings` (clave `instagram`), así que no vence.

Para una cuenta propia no hace falta revisión de la app por Meta.

## Posts elegidos a mano (nivel 2)

```ts
curatedPosts: [
  {
    id: "DAbc123",
    permalink: "https://www.instagram.com/p/DAbc123/",
    image: "/media/ig/mezquite-lanzamiento.jpg",
    alt: "Botellas de Mezquite Stout en la barra",
    caption: "Ya salió el nuevo lote de Mezquite Stout",
    mediaType: "IMAGE",
  },
],
```

Solo con fotos que sean del cliente (derechos de uso).
