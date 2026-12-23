/**
 * Fotos de la portada contra un Postgres real. Se salta si no hay TEST_DATABASE_URL.
 */
import { test, before, after } from "node:test";
import assert from "node:assert/strict";

const url = process.env.TEST_DATABASE_URL;
const skip = !url && "sin TEST_DATABASE_URL";
if (url) process.env.DATABASE_URL = url;

const repo = url ? await import("../lib/site-photos/repo.ts") : null;
const { db } = url ? await import("../lib/db/index.ts") : { db: null };

const photo = (alt: string, section: "gallery" | "crave" = "gallery") => ({
  section,
  data: new Uint8Array([0xff, 0xd8, 1, 2, 3]),
  width: 800,
  height: 600,
  alt,
  title: section === "crave" ? alt : null,
  body: null,
});

before(async () => {
  if (db) await db()`delete from site_photos`;
});
after(async () => {
  if (!db) return;
  await db()`delete from site_photos`;
  await db().end();
});

test("fotos de portada: orden, ocultar, mover y borrar", { skip }, async () => {
  const r = repo!;
  const ids: string[] = [];
  for (const alt of ["uno", "dos", "tres"]) {
    const res = await r.addSitePhoto(photo(alt));
    assert.ok(res.ok);
    ids.push(res.photo.id);
  }
  const alts = async (includeHidden = false) => (await r.listSitePhotos({ section: "gallery", includeHidden })).map((p) => p.alt);
  assert.deepEqual(await alts(), ["uno", "dos", "tres"]);

  assert.ok(await r.updateSitePhoto(ids[2], { move: "up" }));
  assert.deepEqual(await alts(), ["uno", "tres", "dos"]);
  // En la orilla no pasa nada.
  assert.ok(await r.updateSitePhoto(ids[0], { move: "up" }));
  assert.deepEqual(await alts(), ["uno", "tres", "dos"]);

  assert.ok(await r.updateSitePhoto(ids[0], { hidden: true, alt: "uno nuevo" }));
  assert.deepEqual(await alts(), ["tres", "dos"]);
  assert.deepEqual(await alts(true), ["uno nuevo", "tres", "dos"]);
  // La oculta no se sirve al público, sí al panel.
  assert.equal(await r.sitePhotoData(ids[0]), null);
  assert.ok(await r.sitePhotoData(ids[0], true));
  assert.equal(await r.sitePhotoData("no-es-un-id"), null);

  assert.ok(await r.deleteSitePhoto(ids[1]));
  assert.equal(await r.deleteSitePhoto(ids[1]), false);
  assert.equal(await r.updateSitePhoto(ids[1], { hidden: true }), false);
  // Las secciones no se mezclan.
  assert.deepEqual((await r.listSitePhotos({ section: "crave" })).length, 0);
});

test("fotos de portada: tope por sección", { skip }, async () => {
  const r = repo!;
  await db!()`delete from site_photos`;
  for (let i = 0; i < r.SECTION_LIMIT.crave; i++) assert.ok((await r.addSitePhoto(photo(`paso ${i}`, "crave"))).ok);
  assert.deepEqual(await r.addSitePhoto(photo("de más", "crave")), { ok: false, reason: "full" });
  assert.ok((await r.addSitePhoto(photo("galería", "gallery"))).ok);
});
