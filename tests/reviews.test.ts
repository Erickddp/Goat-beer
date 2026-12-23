import { test } from "node:test";
import assert from "node:assert/strict";
import { parseReviewPhoto, stripJpegMetadata } from "../lib/reviews/photo.ts";
import { parseReviewInput } from "../lib/reviews/validate.ts";

const segment = (marker: number, payload: number[]) => [0xff, marker, (payload.length + 2) >> 8, (payload.length + 2) & 255, ...payload];
const text = (s: string) => [...s].map((c) => c.charCodeAt(0));
/** JPEG mínimo: cabecera, EXIF con una ubicación, tamaño y datos. */
const jpeg = (w: number, h: number) =>
  new Uint8Array([
    0xff, 0xd8,
    ...segment(0xe0, text("JFIF\0")),
    ...segment(0xe1, text("Exif\0\0GPS 31.69,-106.42")),
    ...segment(0xfe, text("comentario")),
    ...segment(0xc0, [8, h >> 8, h & 255, w >> 8, w & 255, 3, 1, 0x11, 0]),
    ...segment(0xda, [1, 2, 3]),
    9, 9, 0xff, 0xd9,
  ]);
const url = (b: Uint8Array, mime = "image/jpeg") => `data:${mime};base64,${Buffer.from(b).toString("base64")}`;
const base = { rating: 5, body: "Muy sabrosa, con cuerpo.", authorName: "Ana R.", consent: true };

test("foto: se le quita la ubicación y conserva la imagen", () => {
  const p = parseReviewPhoto(url(jpeg(800, 600)), "photo");
  assert.ok(p);
  assert.deepEqual([p.width, p.height], [800, 600]);
  const raw = Buffer.from(p.data).toString("latin1");
  assert.ok(!raw.includes("GPS") && !raw.includes("comentario"));
  assert.ok(raw.includes("JFIF"));
  assert.deepEqual([...p.data.slice(-4)], [9, 9, 0xff, 0xd9]);
});

test("foto: rechaza lo que no es JPEG, lo cortado y los tamaños raros", () => {
  assert.equal(parseReviewPhoto(undefined, "photo"), undefined);
  assert.equal(parseReviewPhoto("https://x.com/a.jpg", "photo"), null);
  assert.equal(parseReviewPhoto(url(new Uint8Array(text("<script>alert(1)</script>"))), "photo"), null);
  assert.equal(parseReviewPhoto(url(jpeg(800, 600), "image/svg+xml"), "photo"), null);
  assert.equal(parseReviewPhoto(url(jpeg(50, 50)), "photo"), null);
  assert.equal(parseReviewPhoto(url(jpeg(5000, 600)), "photo"), null);
  assert.equal(stripJpegMetadata(jpeg(800, 600).slice(0, 20)), null);
});

test("reseña: usuario de Instagram con @ o enlace, y nada que no sea usuario", () => {
  const ig = (instagram: string) => parseReviewInput({ ...base, instagram });
  for (const v of ["@Ana.R", "ana.r", "https://www.instagram.com/ana.r/?hl=es"]) {
    const r = ig(v);
    assert.equal(r.ok && r.value.instagram, "ana.r", v);
  }
  const empty = ig("");
  assert.equal(empty.ok && empty.value.instagram, null);
  const bad = ig("ana r <b>");
  assert.ok(!bad.ok && bad.errors.instagram);
  const badPhoto = parseReviewInput({ ...base, photo: "x" });
  assert.ok(!badPhoto.ok && badPhoto.errors.photo);
});
