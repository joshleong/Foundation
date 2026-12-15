/**
 * A table's column types and a map's places (packages/protocol tablecells.ts): a place in a cell is one stable
 * string (`place::name::lat,lng::address`) that the shared formula engine reads as its name, so formulas, wires and
 * agents keep working on it; a column's type and a map's places are read safely from whatever a card holds.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { Workbook, columnTypeOf, isTicked, parsePlaceRaw, placeRaw, readPlaces } from "@foundation/protocol";

test("a place cell round-trips, and a formula reads it as its name", () => {
  const raw = placeRaw({ name: "Ferry Building", lat: 37.7955, lng: -122.3937, address: "1 Ferry Building, San Francisco" });
  assert.equal(raw, "place::Ferry Building::37.795500,-122.393700::1 Ferry Building, San Francisco");
  assert.deepEqual(parsePlaceRaw(raw), { name: "Ferry Building", lat: 37.7955, lng: -122.3937, address: "1 Ferry Building, San Francisco" });
  // separators in what a lookup found can't break the encoding
  assert.equal(parsePlaceRaw(placeRaw({ name: "A::B", lat: 1, lng: 2, address: "x::y\nz" }))!.name, "A:B");
  assert.equal(parsePlaceRaw("place::Nowhere::91,0::"), null, "not a place on Earth");
  assert.equal(parsePlaceRaw("Ferry Building"), null);

  const wb = new Workbook();
  wb.addTable("t1", "Sites", 2, 3);
  wb.setCell("t1", 0, 0, raw);
  wb.setCell("t1", 0, 1, placeRaw({ name: "Pier 39", lat: 37.8, lng: -122.41, address: "" }));
  wb.setCell("t1", 1, 0, "=A1");
  wb.setCell("t1", 1, 1, '=A2&" (pier)"');
  assert.equal(wb.getCell("t1", 0, 0)?.value, "Ferry Building");
  assert.equal(wb.getCell("t1", 1, 0)?.value, "Ferry Building");
  assert.equal(wb.getCell("t1", 1, 1)?.value, "Pier 39 (pier)");
});

test("a column's type and a map's places are read safely from a card a peer wrote", () => {
  assert.equal(columnTypeOf(undefined, 0), "text");
  assert.equal(columnTypeOf(["number", null, "rocket" as never], 0), "number");
  assert.equal(columnTypeOf(["number", null, "rocket" as never], 1), "text");
  assert.equal(columnTypeOf(["number", null, "rocket" as never], 2), "text");
  assert.ok(isTicked("TRUE") && isTicked("yes") && isTicked("✓"));
  assert.ok(!isTicked("FALSE") && !isTicked("") && !isTicked(undefined));

  const places = readPlaces([
    { id: "p1", name: "Office", query: "1 Main St", address: "1 Main Street", lat: 51.5, lng: -0.12, note: "front door", color: 3, at: 1 },
    { id: "p2", name: "Off the map", lat: 120, lng: 0 },
    { name: "no id", lat: 1, lng: 1 },
    { id: "p3", name: "Plain", lat: "40.7", lng: "-74", color: 12 },
    "junk",
  ]);
  assert.deepEqual(places.map((p) => p.id), ["p1", "p3"]);
  assert.equal(places[0].color, 3);
  assert.equal(places[1].color, undefined, "a colour outside the eight is dropped");
  assert.equal(places[1].lat, 40.7);
  assert.deepEqual(readPlaces(undefined), []);
});
