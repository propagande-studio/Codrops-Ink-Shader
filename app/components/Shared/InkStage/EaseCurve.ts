import { onScopeDispose } from "vue";
import { texture, vec2 } from "three/tsl";
import { DataTexture, DataUtils, HalfFloatType, LinearFilter, RedFormat, type Node } from "three/webgpu";

/** A CSS-like cubic bezier `[x1, y1, x2, y2]` (`x` between 0 and 1, `y` free: it may overshoot), or `null` for the ease in-out of power 5. */
export type EaseCurve = [number, number, number, number] | null;

// A lookup table: the curve is solved on the CPU, so the shader only reads it.
const RESOLUTION = 256;

const easeInOut5 = (x: number) => (x < 0.5 ? 16 * x ** 5 : 1 - (-2 * x + 2) ** 5 / 2);

/** `y` of the bezier at abscissa `x`: `x(t)` is monotonic (`x1` and `x2` are in 0..1), so bisect on `t`. */
function bezier([x1, y1, x2, y2]: [number, number, number, number], x: number) {
    const at = (a: number, b: number, t: number) => 3 * (1 - t) ** 2 * t * a + 3 * (1 - t) * t ** 2 * b + t ** 3;
    let low = 0;
    let high = 1;
    for (let i = 0; i < 24; i++) {
        const t = (low + high) / 2;
        if (at(x1, x2, t) < x) low = t;
        else high = t;
    }
    return at(y1, y2, (low + high) / 2);
}

function fill(data: Uint16Array, curve: EaseCurve) {
    for (let i = 0; i < RESOLUTION; i++) {
        const x = i / (RESOLUTION - 1);
        data[i] = DataUtils.toHalfFloat(curve ? bezier(curve, x) : easeInOut5(x));
    }
}

/**
 * An ease as a texture. `apply(x)` eases `x` (0..1) in the shader, `set` swaps the curve without rebuilding it.
 * Call it in a `$setup`: the texture is disposed with the scope.
 */
export function createEaseCurve(curve: EaseCurve = null) {
    const data = new Uint16Array(RESOLUTION);
    fill(data, curve);

    const map = new DataTexture(data, RESOLUTION, 1, RedFormat, HalfFloatType);
    // Linear, and half float: always filterable.
    map.minFilter = LinearFilter;
    map.magFilter = LinearFilter;
    map.needsUpdate = true;
    onScopeDispose(() => map.dispose());

    const node = texture(map);
    return {
        // The samples sit at the centers of the texels: `x` 0 and 1 are the first and the last.
        apply: (x: Node<"float">) =>
            node.sample(
                vec2(
                    x
                        .clamp(0, 1)
                        .mul((RESOLUTION - 1) / RESOLUTION)
                        .add(0.5 / RESOLUTION),
                    0.5,
                ),
            ).r as Node<"float">,
        set(next: EaseCurve) {
            fill(data, next);
            map.needsUpdate = true;
        },
    };
}
