import { onScopeDispose } from "vue";
import { texture } from "three/tsl";
import { Color, DataTexture } from "three/webgpu";
import { P } from "@propagande/utils";

export type GradientStop = { value: string; position: number };

export const GRADIENT_THEMES = {
    themeblue: [
        { value: "#ffffff", position: 0 },
        { value: "#788980", position: 0.217 },
        { value: "#3e686f", position: 0.4782608695652174 },
        { value: "#0d3039", position: 0.7282608695652174 },
        { value: "#050901", position: 1 },
    ],
    "victor-rose": [
        { value: "#050901", position: 0.125 },
        { value: "#3e4041", position: 0.265 },
        { value: "#f9ccff", position: 0.385 },
        { value: "#353d41", position: 0.464 },
        { value: "#050901", position: 0.998 },
    ],
    "victor-bleu1": [
        { value: "#f2f2f2", position: 0 },
        { value: "#7f89a5", position: 0.211 },
        { value: "#0f6f9f", position: 0.307 },
        { value: "#3e4f6f", position: 0.395 },
        { value: "#051e24", position: 0.844 },
        { value: "#050901", position: 0.998 },
    ],
    "victor-bleu2": [
        { value: "#f2f2f2", position: 0 },
        { value: "#949494", position: 0.20652173913043478 },
        { value: "#6f85ae", position: 0.389 },
        { value: "#262626", position: 0.622 },
        { value: "#050901", position: 1 },
    ],
} satisfies Record<string, GradientStop[]>;

export type GradientThemeName = keyof typeof GRADIENT_THEMES;

const RESOLUTION = 2000;

function sample(stops: { color: Color; position: number }[], position: number) {
    const next = stops.findIndex((stop) => position <= stop.position);
    if (next === -1) return stops[stops.length - 1]!.color;
    if (next === 0) return stops[0]!.color;

    const from = stops[next - 1]!;
    const to = stops[next]!;
    // Two stops at the same position: the later one.
    const t = to.position > from.position ? P.iLerp(position, from.position, to.position, { clamp: true }) : 1;
    return from.color.clone().lerp(to.color, t);
}

function fill(data: Uint8Array, stops: GradientStop[]) {
    const sorted = [...stops].sort((a, b) => a.position - b.position).map((stop) => ({ position: stop.position, color: new Color(stop.value) }));
    for (let i = 0; i < RESOLUTION; i++) {
        const { r, g, b } = sample(sorted, i / RESOLUTION);
        data.set([r * 255, g * 255, b * 255, 255], i * 4);
    }
}

/** Read `node` with `node.sample(vec2(ink, 0.5))`; `set` swaps the stops without rebuilding the shader. */
export function createGradientTexture(stops: GradientStop[]) {
    const data = new Uint8Array(RESOLUTION * 4);
    fill(data, stops);

    const map = new DataTexture(data, RESOLUTION, 1);
    map.needsUpdate = true;
    onScopeDispose(() => map.dispose());
    return {
        node: texture(map),
        set(next: GradientStop[]) {
            fill(data, next);
            map.needsUpdate = true;
        },
    };
}
