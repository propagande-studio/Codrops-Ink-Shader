import { Fn, Loop, fract, float, max, min, oneMinus, select, smoothstep, step, uv, vec2, viewportSize, type uniformArray } from "three/tsl";
import type { Node } from "three/webgpu";

// How much of the uv space is shown, in uv units across the tile. The screen (uv 0..1) is at its center: the seeds that are
// too far from it are cut.
const WIDTH = 2.2;
// The uv space is stretched over the screen, so the frame has the proportions of a screen: one uv unit is wider than tall.
const SCREEN_ASPECT = 16 / 9;
const RADIUS = 5;
const DASH = 4;

/** The seeds as dots, with a dashed frame for the screen (uv 0..1) at the center. */
export function pointsDots(seeds: ReturnType<typeof uniformArray>, count: number) {
    return Fn(() => {
        const pixel = uv().mul(viewportSize);
        const perU = viewportSize.x.div(WIDTH);
        const scale = vec2(perU, perU.div(SCREEN_ASPECT));
        const toPixel = (point: Node<"vec2">) => point.sub(0.5).mul(scale).add(viewportSize.mul(0.5));

        const dots = float(0).toVar();
        Loop(count, ({ i }) => {
            const seed = toPixel(seeds.element(i) as unknown as Node<"vec2">);
            dots.assign(max(dots, oneMinus(smoothstep(RADIUS - 1, RADIUS + 1, pixel.distance(seed)))));
        });

        // Distance to the border of the screen's rect, then dashes along it.
        const q = pixel
            .sub(toPixel(vec2(0.5, 0.5)))
            .abs()
            .sub(scale.mul(0.5));
        const border = max(q, 0)
            .length()
            .add(min(max(q.x, q.y), 0))
            .abs();
        const along = select(q.y.abs().lessThan(q.x.abs()), pixel.x, pixel.y);
        const frame = oneMinus(smoothstep(0.5, 1.5, border)).mul(step(fract(along.div(DASH * 2)), 0.5));

        return max(dots, frame.mul(0.6));
    })();
}
