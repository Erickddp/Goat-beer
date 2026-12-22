import { test } from "node:test";
import assert from "node:assert/strict";
import { endOfDayJuarez, todayJuarez } from "../lib/time.ts";

test("fin del día en Ciudad Juárez: invierno UTC−7, verano UTC−6", () => {
  assert.equal(endOfDayJuarez("2026-12-24"), "2026-12-25T06:59:59.000Z");
  assert.equal(endOfDayJuarez("2026-07-04"), "2026-07-05T05:59:59.000Z");
});

test("hoy en Ciudad Juárez no se adelanta con la hora UTC", () => {
  assert.equal(todayJuarez(new Date("2026-12-25T05:00:00Z")), "2026-12-24");
});
