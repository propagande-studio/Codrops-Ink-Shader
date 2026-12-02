import {
    Fn,
    PI,
    clamp,
    dot,
    abs,
    float,
    floor,
    fract,
    max,
    min,
    mix,
    mod,
    mx_cell_noise_float,
    mx_noise_float,
    oneMinus,
    remapClamp,
    select,
    sin,
    smoothstep,
    uniform,
    uv,
    vec2,
    vec3,
    vertexStage,
    viewportCoordinate,
    viewportSize,
} from "three/tsl";
import type { Node } from "three/webgpu";
import { useUniforms } from "~/lib/Three/useUniforms";
import { createEaseCurve, type EaseCurve } from "./EaseCurve";
import { useStages } from "./Stages";

// Ink grain, from a per-pixel noise (`hash`) then read in the gradient: the faster the gradient changes, the more it shows.
const INK_GRAIN = {
    // Ink multiplied by a factor drawn between min and max: their gap makes the grain, their mean shifts the tint.
    minInkGrain: 0.8,
    maxInkGrain: 1.8,
    ampNoise: 0.2,
    // Noise added to the hatching, and grain of its threshold (higher, it crumbles).
    ampStroke: 0.32,
    strokeGrain: 0.5,
    // Grain zones: big patches (low-frequency noise, between -1 and 1) where the ink goes up by `grainGain` (a mask
    // parameter) in the gradient, which strengthens the grain there too. Full under minGrain, absent above maxGrain.
    minGrain: -0.6,
    maxGrain: 0.4,
};

/** The hatching, the part of the shader that a variant changes: see `generateVariant`. */
export type StrokeParams = {
    /** Pitch of both hatchings, in CSS pixels. */
    strokeWidth: number;
    /** Slope of the first hatching: how much `y` shifts the bump along `x`. */
    slant: number;
    /** Where (in page uv `y`) the curved hatching is flat, and how much it bends with `x` (`x + curve`). */
    curveCenter: number;
    curve: number;
    /** How much the second hatching crosses the first: 0 is a single direction, 1 a full cross-hatching. */
    cross: number;
    /** Amplitude of the white noise on the hatching threshold: 0 is clean strokes, higher they crumble. */
    noiseAmp: number;
    /** Width of the soft edge of the strokes: small is hard, large is washed. */
    edge: number;
    /** The ease of the bump of each hatching (`null`: the ease in-out of power 5): it sets the profile of the stroke. */
    easeA: EaseCurve;
    easeB: EaseCurve;
};

export const STROKE_DEFAULTS: StrokeParams = {
    strokeWidth: 8,
    slant: 0.1,
    curveCenter: 0.9,
    curve: 1.2,
    cross: 1,
    noiseAmp: 0.5,
    edge: 0.4,
    easeA: null,
    easeB: null,
};

/** The two low-frequency masks: how big their patches are (cells per screen), how fast they evolve (per second), how much ink lifts. */
export type MaskParams = {
    inkFreq: number;
    inkSpeed: number;
    /** What the ink mask adds to the level, at most. */
    inkGain: number;
    grainFreq: number;
    grainSpeed: number;
    /** What the grain mask adds to the level where it is full. */
    grainGain: number;
};

export const MASK_DEFAULTS: MaskParams = { inkFreq: 1.8, inkSpeed: 0.06, inkGain: 1.1, grainFreq: 0.8, grainSpeed: 0.1, grainGain: 0.32 };

/**
 * How the steps are mixed (integers, picked in a switch of the shader, so changing one does not rebuild it):
 * - `combine`, the two hatchings: 0 product, 1 min, 2 max, 3 screen (`a + b - ab`), 4 difference (`|a - b|`). `cross` still
 *   dosages the second one: 0 is the first alone, 1 the full combination;
 * - `blend`, the ink and the grain: 0 by the level (`voronoiNoise`), 1 by the level but hard (around `threshold`), 2 by the grain
 *   mask, 3 by the ink mask, 4 min of both, 5 product of both.
 */
export type ModeParams = { combine: number; blend: number; threshold: number };

export const COMBINE_MODES = 5;
export const BLEND_MODES = 6;
export const MODE_DEFAULTS: ModeParams = { combine: 0, blend: 0, threshold: 0.5 };

type Float = Node<"float">;

/** `options[mode]`, as a chain of selects (the mode is a uniform). */
const choose = (mode: Float, options: Float[]) =>
    options.slice(0, -1).reduceRight((otherwise, option, i) => select(mode.lessThan(i + 0.5), option, otherwise), options[options.length - 1]!);

const random = Fn(([coords]: [Node<"vec2">]) => fract(sin(dot(coords.div(1000), vec2(12.9898, 78.233))).mul(43758.5453123)));

const easeInOut5 = Fn(([x]: [Float]) => select(x.lessThan(0.5), x.pow(5).mul(16), oneMinus(x.mul(-2).add(2).pow(5).mul(0.5))));

/**
 * Turns the ink level (0 = ink, 1 = paper) into the value read in the gradient, recording each step in `useStages()`:
 * the hatching and the grain are computed apart, then mixed.
 * Returns the value and `set`, which swaps the hatching parameters without rebuilding the shader.
 * Call it in a `$setup`; the plane needs subdivisions for `vertexStage`.
 */
export const useInkStroke = (level: Float) => {
    const { uTime, uScroll, uResolution } = useUniforms();
    const { stage } = useStages();
    const { minInkGrain, maxInkGrain, ampNoise, ampStroke, strokeGrain, minGrain, maxGrain } = INK_GRAIN;

    const uStrokeWidth = uniform(STROKE_DEFAULTS.strokeWidth);
    const uSlant = uniform(STROKE_DEFAULTS.slant);
    const uCurveCenter = uniform(STROKE_DEFAULTS.curveCenter);
    const uCurve = uniform(STROKE_DEFAULTS.curve);
    const uCross = uniform(STROKE_DEFAULTS.cross);
    const uNoiseAmp = uniform(STROKE_DEFAULTS.noiseAmp);
    const uCombine = uniform(MODE_DEFAULTS.combine);
    const uBlend = uniform(MODE_DEFAULTS.blend);
    const uThreshold = uniform(MODE_DEFAULTS.threshold);
    const uEdge = uniform(STROKE_DEFAULTS.edge);
    const easeA = createEaseCurve(STROKE_DEFAULTS.easeA);
    const easeB = createEaseCurve(STROKE_DEFAULTS.easeB);

    const uInkFreq = uniform(MASK_DEFAULTS.inkFreq);
    const uInkGain = uniform(MASK_DEFAULTS.inkGain);
    // The seed of the per-pixel noises: an integer (the cell noise floors its coordinates), so each one is another grain.
    const uSeed = uniform(0);
    const uGrainGain = uniform(MASK_DEFAULTS.grainGain);
    const uGrainFreq = uniform(MASK_DEFAULTS.grainFreq);
    // A speed change makes the masks jump (the time is multiplied), which a variant does not mind.
    const uInkSpeed = uniform(MASK_DEFAULTS.inkSpeed);
    const uGrainSpeed = uniform(MASK_DEFAULTS.grainSpeed);

    // Page space: scrolls with the page, so the grain and the hatching stay stuck to the content.
    const st = uv().add(vec2(0, uScroll.z));
    const vt = viewportCoordinate.add(vec2(0, uScroll.x));
    // The same in CSS pixels (the drawing buffer over the element's size is the pixel ratio): the hatching keeps its pitch
    // on every screen, while the grain (`hash`) stays per device pixel.
    const pixelRatio = viewportSize.x.div(uResolution.x);
    const cssVt = viewportCoordinate.div(pixelRatio).add(vec2(0, uScroll.x));

    // PERF: ~1.8 and ~0.8 noise cells per screen, so computed at the vertices and interpolated. Only the raw values: the
    // remaps and eases are not linear, they stay per pixel.
    const lowFreq = vertexStage(
        vec2(
            mx_noise_float(vec3(st.mul(uInkFreq), uTime.mul(uInkSpeed))),
            mx_noise_float(vec3(st.mul(uGrainFreq).add(vec2(253, -290)), uTime.mul(uGrainSpeed))),
        ),
    );

    const hash = stage("hash", mx_cell_noise_float(vec3(vt.xy, uSeed)), { label: "Grain (hash)", detail: true });
    const inkMask = stage("inkMask", remapClamp(lowFreq.x, -0.6, 2), { label: "Ink mask" });
    const grainMask = stage("grainMask", easeInOut5(remapClamp(lowFreq.y, minGrain, maxGrain, 0.2)), { label: "Grain mask" });

    // A repeating bump along `coord`, every `strokeWidth` CSS pixels: the sine of its phase (a sawtooth), then eased. `wave: false`
    // records the eased bump only.
    const pattern = (id: string, label: string, coord: Float, ease: (x: Float) => Float, options: { inputs?: string[]; wave?: boolean } = {}) => {
        const { inputs = [], wave: withWave = true } = options;
        const wave = sin(mod(coord, uStrokeWidth).div(uStrokeWidth).mul(PI));
        if (!withWave) return stage(id, ease(wave), { label, inputs });
        return stage(id, ease(stage(`${id}Wave`, wave, { label: `${label} · wave`, inputs, detail: true })), { label, inputs: [`${id}Wave`] });
    };
    const strokeA = pattern("strokeA", "StrokeA", cssVt.x.add(cssVt.y.mul(uSlant)), easeA.apply);
    // Curved: the same bump along a coordinate stretched by x. Before, along y alone it is horizontal bands.
    const curveBase = st.y.sub(uCurveCenter).mul(uResolution.length().mul(0.5));
    pattern("strokeB", "StrokeB", curveBase, easeB.apply, { wave: false });
    const strokeBCurved = pattern("strokeBCurved", "StrokeB Curved", curveBase.mul(st.x.add(uCurve)), easeB.apply, { inputs: ["strokeB"] });
    const whiteNoise = stage("whiteNoise", random(floor(vt.xy).add(uSeed)).mul(uNoiseAmp), { label: "White noise", detail: true });
    const combined = choose(uCombine, [
        strokeA.mul(strokeBCurved),
        min(strokeA, strokeBCurved),
        max(strokeA, strokeBCurved),
        strokeA.add(strokeBCurved).sub(strokeA.mul(strokeBCurved)),
        abs(strokeA.sub(strokeBCurved)),
    ]);
    const strokes = stage("strokes", mix(strokeA, combined, uCross), { label: "Strokes", inputs: ["strokeA", "strokeBCurved"] });
    const strokeNoise = stage("strokeNoise", strokes.mul(whiteNoise), { label: "Stroke + noise", inputs: ["strokes", "whiteNoise"] });

    const inkDepth = stage("inkDepth", clamp(level.add(inkMask.mul(uInkGain)), 0, 0.85).sub(hash.mul(strokeGrain)), {
        label: "Ink Depth",
        inputs: ["voronoiProcessed", "inkMask", "hash"],
    });
    const ink = stage("ink", remapClamp(smoothstep(strokeNoise, strokeNoise.add(uEdge), inkDepth).add(hash.mul(ampStroke)), 0, float(1).add(ampStroke)), {
        label: "Ink",
        inputs: ["inkDepth", "strokeNoise", "hash"],
    });

    // The level lifted by the grain mask, times a grain factor per pixel.
    const lifted = stage("lifted", mix(0.1, 1, clamp(level.add(mix(uGrainGain, 0, grainMask)), 0, 1)), {
        label: "Level + grain mask",
        inputs: ["voronoiProcessed", "grainMask"],
        detail: true,
    });
    const grainFactor = stage("grainFactor", mix(minInkGrain, maxInkGrain, hash), { label: "Grain factor", inputs: ["hash"], detail: true });
    const voronoiNoise = stage("voronoiNoise", lifted.mul(grainFactor), { label: "Voronoi + Noise", inputs: ["lifted", "grainFactor"] });
    const grain = stage("grain", remapClamp(smoothstep(0.12, 1, voronoiNoise).add(hash.mul(ampNoise)), 0, float(1).add(ampNoise)), {
        label: "Grain",
        inputs: ["voronoiNoise", "hash"],
    });

    const blended = choose(uBlend, [
        mix(ink, grain, voronoiNoise),
        mix(ink, grain, smoothstep(uThreshold.sub(0.05), uThreshold.add(0.05), voronoiNoise)),
        mix(ink, grain, grainMask),
        // The ink mask only reaches ~0.6.
        mix(ink, grain, inkMask.div(0.6).clamp(0, 1)),
        min(ink, grain),
        ink.mul(grain),
    ]);
    const value = stage("inkStroke", blended, { label: "InkStroke", inputs: ["ink", "grain", "voronoiNoise"] });

    const set = (params: StrokeParams) => {
        uStrokeWidth.value = params.strokeWidth;
        uSlant.value = params.slant;
        uCurveCenter.value = params.curveCenter;
        uCurve.value = params.curve;
        uCross.value = params.cross;
        uNoiseAmp.value = params.noiseAmp;
        uEdge.value = params.edge;
        easeA.set(params.easeA);
        easeB.set(params.easeB);
    };
    const setMasks = (params: MaskParams) => {
        uInkFreq.value = params.inkFreq;
        uInkGain.value = params.inkGain;
        uGrainFreq.value = params.grainFreq;
        uGrainGain.value = params.grainGain;
        uInkSpeed.value = params.inkSpeed;
        uGrainSpeed.value = params.grainSpeed;
    };
    const setModes = (params: ModeParams) => {
        uCombine.value = params.combine;
        uBlend.value = params.blend;
        uThreshold.value = params.threshold;
    };
    const setSeed = (seed: number) => (uSeed.value = seed);
    return { value, set, setMasks, setModes, setSeed };
};
