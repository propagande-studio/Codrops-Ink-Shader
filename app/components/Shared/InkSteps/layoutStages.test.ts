import { describe, expect, test } from "vitest";
import { layoutStages, tileSize, visibleStages } from "./layoutStages";

const options = { tileWidth: 100, tileHeight: 50, gapX: 20, gapY: 10, padding: 0 };

describe("visibleStages", () => {
    test("leaves the details out and links through them, once", () => {
        const stages = [
            { id: "a", inputs: [], detail: false },
            { id: "hash", inputs: [], detail: true },
            { id: "mid", inputs: ["a", "hash"], detail: true },
            { id: "b", inputs: ["mid", "a"], detail: false },
        ];
        expect(visibleStages(stages).map(({ id, inputs }) => [id, inputs])).toEqual([
            ["a", []],
            ["b", ["a"]],
        ]);
    });

    test("throws on an unknown input", () => {
        expect(() => visibleStages([{ id: "a", inputs: ["x"], detail: false }])).toThrow(/unknown input/);
    });
});

describe("layoutStages", () => {
    const stages = [
        { id: "a", inputs: [] },
        { id: "b", inputs: ["a"] },
        { id: "c", inputs: ["a"] },
    ];
    const placements = { a: { column: 0, row: 0 }, b: { column: 1, row: 0 }, c: { column: 2, row: 1 } };

    test("puts each stage at its cell and sizes the graph", () => {
        const layout = layoutStages(stages, placements, options);
        expect(layout.tiles.find((tile) => tile.id === "c")).toMatchObject({ x: 240, y: 60 });
        expect(layout.width).toBe(3 * 100 + 2 * 20);
        expect(layout.height).toBe(2 * 50 + 10);
    });

    test("links join the sides of the tiles: straight on the same row", () => {
        const layout = layoutStages(stages, placements, options);
        expect(layout.links).toContainEqual({ from: "a", to: "b", x1: 100, y1: 25, x2: 120, y2: 25 });
        expect(layout.links).toContainEqual({ from: "a", to: "c", x1: 100, y1: 25, x2: 240, y2: 85 });
    });

    test("vertical: the grid is transposed and the links go down, from the bottom of the tile", () => {
        const layout = layoutStages(stages, placements, { ...options, direction: "vertical", labelSpace: 5 });
        expect(layout.tiles.find((tile) => tile.id === "c")).toMatchObject({ x: 120, y: 120 });
        expect(layout.width).toBe(2 * 100 + 20);
        expect(layout.height).toBe(3 * 50 + 2 * 10);
        expect(layout.labelSpace).toBe(5);
        expect(layout.links).toContainEqual({ from: "a", to: "b", x1: 50, y1: 50, x2: 50, y2: 60 });
    });

    test("throws on a missing, unknown or shared place", () => {
        expect(() => layoutStages(stages, { a: { column: 0, row: 0 } }, options)).toThrow(/no placement/);
        expect(() => layoutStages([{ id: "a", inputs: [] }], { a: { column: 0, row: 0 }, z: { column: 1, row: 0 } }, options)).toThrow(/unknown stage/);
        expect(() => layoutStages(stages, { ...placements, b: { column: 0, row: 0 } }, options)).toThrow(/share the cell/);
    });
});

describe("tileSize", () => {
    test("has the aspect ratio of the view and about the given area", () => {
        expect(tileSize({ width: 1600, height: 900 }, 256 * 144)).toEqual({ width: 256, height: 144 });
        const phone = tileSize({ width: 390, height: 844 }, 256 * 144);
        expect(phone.width / phone.height).toBeCloseTo(390 / 844, 2);
        // Rounded to whole pixels: within 1% of the area.
        expect(Math.abs(phone.width * phone.height - 256 * 144) / (256 * 144)).toBeLessThan(0.01);
    });
});
