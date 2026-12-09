import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanCaption, mapMedia } from "../lib/instagram/map.ts";

test("cleanCaption: primera línea, sin hashtags ni espacios dobles", () => {
  assert.equal(cleanCaption("\nNuevo lote  de Mezquite Stout #craftbeer #juarez\nsegunda línea"), "Nuevo lote de Mezquite Stout");
  assert.equal(cleanCaption(undefined), "");
});

test("mapMedia: video usa la miniatura, descarta posts sin imagen y pone alt por defecto", () => {
  const posts = mapMedia(
    [
      { id: "1", media_type: "IMAGE", media_url: "https://x.cdninstagram.com/a.jpg", permalink: "https://instagram.com/p/1", caption: "Salud 🍺" },
      { id: "2", media_type: "VIDEO", media_url: "https://x/v.mp4", thumbnail_url: "https://x.cdninstagram.com/t.jpg", permalink: "https://instagram.com/p/2" },
      { id: "3", media_type: "VIDEO", permalink: "https://instagram.com/p/3" },
    ],
    "cabra",
  );
  assert.equal(posts.length, 2);
  assert.equal(posts[0].alt, "Salud 🍺");
  assert.equal(posts[1].image, "https://x.cdninstagram.com/t.jpg");
  assert.equal(posts[1].alt, "Publicación de @cabra en Instagram");
});
