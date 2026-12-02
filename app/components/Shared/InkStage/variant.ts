import { Color } from "three/webgpu";
import { P } from "@propagande/utils";
import { MAX_POINTS, PARKED } from "./points";
import type { EaseCurve } from "./EaseCurve";
import { BLEND_MODES, COMBINE_MODES, type MaskParams, type ModeParams, type StrokeParams } from "./InkStroke";
import type { GradientStop } from "./GradientTexture";
import type { VoronoiPointProps } from "./VoronoiPoint";

export type Variant = { points: VoronoiPointProps[]; gradient: GradientStop[]; stroke: StrokeParams; masks: MaskParams; modes: ModeParams; seed: number };

// The seeds are drawn in the screen (uv 0..1) and a margin around it, so the cells run off the edges.
const MIN_POINTS = 4;
const MARGIN = 0.25;
const CANDIDATES = 24;
const ANIMATED_COUNT = 2;
// The darkest stop of every gradient, as in the themes.
const BLACK = "#050901";

/** Best-candidate sampling: each seed is the candidate the farthest from the ones already placed, so they spread out. */
function layoutPoints(): VoronoiPointProps[] {
    const count = P.Rand.int(MIN_POINTS, MAX_POINTS + 1);
    const placed: { x: number; y: number }[] = [];
    for (let i = 0; i < count; i++) {
        let best = { x: 0, y: 0 };
        let bestDistance = -1;
        for (let c = 0; c < CANDIDATES; c++) {
            const candidate = { x: P.Rand.range(-MARGIN, 1 + MARGIN), y: P.Rand.range(-MARGIN, 1 + MARGIN) };
            const distance = Math.min(...placed.map((point) => Math.hypot(point.x - candidate.x, point.y - candidate.y)), Infinity);
            if (distance > bestDistance) {
                best = candidate;
                bestDistance = distance;
            }
        }
        placed.push(best);
    }

    const animated = new Set(P.Arr.shuffle(placed.map((_, i) => i)).slice(0, ANIMATED_COUNT));
    const points = placed.map((point, i) =>
        animated.has(i)
            ? {
                  ...point,
                  animated: true,
                  xAmplitude: P.Rand.range(0.1, 0.3),
                  yAmplitude: P.Rand.range(0.03, 0.15),
                  xF: P.Rand.range(0.05, 0.25),
                  yF: P.Rand.range(0.05, 0.2),
              }
            : point,
    );
    // The shader has a fixed number of seeds: the missing ones are parked (see `MAX_POINTS`).
    return [...points, ...Array.from({ length: MAX_POINTS - points.length }, () => PARKED)];
}

const hex = (h: number, s: number, l: number) => `#${new Color().setHSL(h, s, l).getHexString()}`;

// Hue offsets (in turns) around the base hue, one of them drawn per stop; `null` is any hue.
const HUE_SCHEMES: (number[] | null)[] = [[0], [0, 0.06, -0.06], [0, 0.5], [0, 1 / 3, 2 / 3], [0, 0.25, 0.5, 0.75], null];
const MIN_STOPS = 3;
const MAX_STOPS = 9;
// Chance that a stop is a hard step (at the position of the previous one) instead of a blend.
const HARD_STEP = 0.25;
// Below this gap between the lightest and the darkest stop, the ends are forced apart: the ink must stay readable.
const MIN_CONTRAST = 0.6;

/** A random gradient: any number of stops, any hues, free lightness, sometimes hard steps. Only the ends lean light and dark. */
function randomGradient(): GradientStop[] {
    const base = Math.random();
    const scheme = P.Arr.rand(HUE_SCHEMES);
    const count = P.Rand.int(MIN_STOPS, MAX_STOPS + 1);

    const positions = [0, ...Array.from({ length: count - 2 }, () => Math.random()), 1].sort((a, b) => a - b);
    const lightness = positions.map((_, i) => (i === 0 ? P.Rand.range(0.75, 1) : i === count - 1 ? P.Rand.range(0, 0.12) : Math.random()));
    if (Math.max(...lightness) - Math.min(...lightness) < MIN_CONTRAST) {
        lightness[0] = 0.95;
        lightness[count - 1] = 0.03;
    }

    return positions.map((position, i) => {
        const hue = scheme ? (base + P.Arr.rand(scheme)! + 1) % 1 : Math.random();
        // Squared: most stops are muted, a few are vivid.
        const saturation = i === count - 1 && Math.random() < 0.6 ? 0.8 : Math.random() ** 1.5;
        const isBlack = i === count - 1 && Math.random() < 0.6;
        const hard = i > 0 && i < count - 1 && Math.random() < HARD_STEP;
        return {
            value: isBlack ? BLACK : hex(hue, saturation, lightness[i]!),
            position: hard ? positions[i - 1]! : position,
        };
    });
}

// Chance that a variant gets a high-contrast gradient (see `highContrastGradient`) instead of a random one.
export const HIGH_CONTRAST_CHANCE = 0.75;

type Swatch = { value: string; hue: number | null; luminance: number };

const swatch = (value: string, hue: number | null): Swatch => {
    const { r, g, b } = new Color(value);
    return { value, hue, luminance: 0.2126 * r + 0.7152 * g + 0.0722 * b };
};

// Pure hues (red, orange, yellow, green, cyan, blue, magenta) at full saturation, black and white.
const PURE = [...[0, 1 / 12, 1 / 6, 1 / 3, 1 / 2, 2 / 3, 5 / 6].map((hue) => swatch(hex(hue, 1, 0.5), hue)), swatch("#000000", null), swatch("#ffffff", null)];
// Two hues at least this far apart on the wheel (in turns): red and blue, not red and orange.
const MIN_HUE_DISTANCE = 1 / 3 - 0.001;
// Against black or white, a hue needs this contrast ratio: not blue on black, nor yellow on white.
const MIN_CONTRAST_RATIO = 3;
// The ink sits mostly at both ends of the gradient: the paper and the ink colours fill them, flat.
const PAPER_END: [number, number] = [0.25, 0.4];
const INK_START: [number, number] = [0.55, 0.7];
const MAX_ACCENTS = 2;
const HIGH_CONTRAST_HARD_STEP = 0.5;

function contrasted(a: Swatch, b: Swatch) {
    if (a.hue !== null && b.hue !== null) {
        const distance = Math.abs(a.hue - b.hue);
        return Math.min(distance, 1 - distance) >= MIN_HUE_DISTANCE;
    }
    const [light, dark] = a.luminance > b.luminance ? [a, b] : [b, a];
    return (light.luminance + 0.05) / (dark.luminance + 0.05) >= MIN_CONTRAST_RATIO;
}

/**
 * Pure colours, black and white: two contrasted colours fill the paper and the ink ends, flat, and up to two accents in
 * between, which the ink only crosses at the edges of the shapes, draw outlines. Steps are often hard.
 */
function highContrastGradient(): GradientStop[] {
    let paper: Swatch, ink: Swatch;
    do {
        paper = P.Arr.rand(PURE)!;
        ink = P.Arr.rand(PURE)!;
    } while (!contrasted(paper, ink));

    const colors = [paper];
    for (let i = P.Rand.int(MAX_ACCENTS + 1); i > 0; i--) colors.push(P.Arr.rand(PURE.filter((s) => s !== colors.at(-1) && s !== ink))!);
    colors.push(ink);

    // Each colour is flat from its start to its end, the gaps between them are blends, closed by a hard step.
    const paperEnd = P.Rand.range(...PAPER_END);
    const inkStart = P.Rand.range(...INK_START);
    const inner = Array.from({ length: 2 * (colors.length - 2) }, () => P.Rand.range(paperEnd, inkStart)).sort((a, b) => a - b);
    const bounds = [0, paperEnd, ...inner, inkStart, 1];
    // A blend between two hues goes through grey (yellow to blue is olive): only black and white blend.
    for (let i = 1; i < colors.length; i++) {
        const hues = colors[i - 1]!.hue !== null && colors[i]!.hue !== null;
        if (hues || Math.random() < HIGH_CONTRAST_HARD_STEP) bounds[2 * i] = bounds[2 * i - 1]!;
    }

    return colors.flatMap((color, i) => [
        { value: color.value, position: bounds[2 * i]! },
        { value: color.value, position: bounds[2 * i + 1]! },
    ]);
}

/** A random cubic bezier: `x` of the handles in 0..1 (so it stays a function), `y` free to overshoot a little. */
const randomEase = (): EaseCurve => [P.Rand.range(0, 1), P.Rand.range(-0.25, 1.25), P.Rand.range(0, 1), P.Rand.range(-0.25, 1.25)];

/** Ranges kept close to the defaults (8, 0.1, 0.9, 1.2, 1, 0.5, 0.4, ease in-out 5 twice), so the hatching stays readable. */
function randomStroke(): StrokeParams {
    return {
        strokeWidth: P.Rand.range(5, 11),
        slant: P.Rand.range(-1, 1),
        curveCenter: P.Rand.range(0.5, 1.3),
        curve: P.Rand.range(0.3, 4),
        cross: P.Rand.range(0, 1),
        noiseAmp: P.Rand.range(0.15, 0.9),
        edge: P.Rand.range(0.15, 0.7),
        easeA: randomEase(),
        easeB: randomEase(),
    };
}

/** Defaults: 1.8 / 0.06 / 1.1 for the ink mask, 0.8 / 0.1 / 0.32 for the grain mask. */
function randomMasks(): MaskParams {
    return {
        inkFreq: P.Rand.range(0.8, 3.5),
        inkSpeed: P.Rand.range(0.02, 0.25),
        inkGain: P.Rand.range(0.6, 1.5),
        grainFreq: P.Rand.range(0.4, 2),
        grainSpeed: P.Rand.range(0.02, 0.3),
        grainGain: P.Rand.range(0.1, 0.6),
    };
}

/** Which operator mixes the hatchings, which one mixes the ink and the grain (see `ModeParams`). */
function randomModes(): ModeParams {
    return { combine: P.Rand.int(COMBINE_MODES), blend: P.Rand.int(BLEND_MODES), threshold: P.Rand.range(0.25, 0.75) };
}

/**
 * A new arrangement of the seeds, a new gradient map, new hatching, new masks, new mixing operators and a new seed for the grain (the per-pixel noises). Everything else (the ink parameters) is left as is.
 * The random gradient is always drawn and the high-contrast one drawn last, so a seeded variant keeps everything else whatever `highContrastChance`.
 */
export function generateVariant(highContrastChance = HIGH_CONTRAST_CHANCE): Variant {
    const variant = {
        points: layoutPoints(),
        gradient: randomGradient(),
        stroke: randomStroke(),
        masks: randomMasks(),
        modes: randomModes(),
        seed: P.Rand.int(10000),
    };
    if (Math.random() < highContrastChance) variant.gradient = highContrastGradient();
    return variant;
}
