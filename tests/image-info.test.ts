import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { imageInfo } from "../lib/media/image-info.ts";

const file = (p: string) => new Uint8Array(readFileSync(new URL(`../${p}`, import.meta.url)));

test("tipo y tamaño reales de fotos del repo", () => {
  assert.deepEqual(imageInfo(file("public/media/kf-01-closed.jpg")), { type: "jpeg", mime: "image/jpeg", width: 2752, height: 1536 });
  assert.deepEqual(imageInfo(file("public/media/glass-foam.png")), { type: "png", mime: "image/png", width: 1792, height: 2400 });
  assert.deepEqual(imageInfo(file("public/frames/pour/desktop/0001.webp")), { type: "webp", mime: "image/webp", width: 1280, height: 720 });
});

test("WebP sin pérdida (VP8L) y extendido (VP8X)", () => {
  // VP8L 320×200: ancho-1 y alto-1 en 14 bits cada uno tras la firma 0x2f.
  const l = new Uint8Array(30);
  l.set([..."RIFF"].map((c) => c.charCodeAt(0)), 0);
  l.set([..."WEBPVP8L"].map((c) => c.charCodeAt(0)), 8);
  l[20] = 0x2f;
  const bits = (320 - 1) | ((200 - 1) << 14);
  l.set([bits & 255, (bits >> 8) & 255, (bits >> 16) & 255, (bits >> 24) & 255], 21);
  assert.deepEqual(imageInfo(l), { type: "webp", mime: "image/webp", width: 320, height: 200 });

  const x = new Uint8Array(30);
  x.set([..."RIFF"].map((c) => c.charCodeAt(0)), 0);
  x.set([..."WEBPVP8X"].map((c) => c.charCodeAt(0)), 8);
  x.set([0xff, 0x01, 0x00], 24); // 511 + 1 = 512
  x.set([0x7f, 0x00, 0x00], 27); // 127 + 1 = 128
  assert.deepEqual(imageInfo(x), { type: "webp", mime: "image/webp", width: 512, height: 128 });
});

test("rechaza lo que no es imagen aunque diga serlo", () => {
  const enc = (s: string) => new TextEncoder().encode(s);
  assert.equal(imageInfo(enc('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>')), null);
  assert.equal(imageInfo(enc("GIF89a............")), null);
  assert.equal(imageInfo(enc("<?php echo 1; ?>")), null);
  assert.equal(imageInfo(new Uint8Array([0xff, 0xd8, 0xff])), null, "JPEG cortado");
  assert.equal(imageInfo(new Uint8Array(0)), null);
  // PNG con tamaño 0
  const png = file("public/media/glass-foam.png").slice(0, 24);
  png.set([0, 0, 0, 0], 16);
  assert.equal(imageInfo(png), null);
});
