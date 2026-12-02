import { onScopeDispose } from "vue";
import { smoothstep, uv, vec2 } from "three/tsl";
import { gaussianBlur } from "three/addons/tsl/display/GaussianBlurNode.js";
import type { Node } from "three/webgpu";
import { Scoped } from "~/lib/Scoped";
import { createGradientTexture, GRADIENT_THEMES, type GradientStop } from "./GradientTexture";
import { useInkStroke, type MaskParams, type ModeParams, type StrokeParams } from "./InkStroke";
import { PREPASS_RESOLUTION, type PrePass } from "./PrePass";
import { useStages } from "./Stages";

// The blur runs at 0.2 of the screen; its input is already at PREPASS_RESOLUTION, so it scales by the ratio.
const BLUR_RESOLUTION = 0.2;
const BLUR_RADIUS = 8;
// Thresholds (smoothstep) of the blurred value, remapped from 0..1 to 0.1..0.8 first.
const INK_LOW = 0.19;
const INK_HIGH = 0.8;

/** The ink from the pre-pass to the final colour: blur, threshold, grain and hatching, gradient. Each step is in `useStages()`. */
export class InkShader extends Scoped<{ prepass: PrePass }> {
    declare color: Node<"vec4">;
    declare setStroke: (params: StrokeParams) => void;
    declare setModes: (params: ModeParams) => void;
    declare setSeed: (seed: number) => void;
    declare setMasks: (params: MaskParams) => void;
    declare setGradient: (stops: GradientStop[]) => void;

    protected $setup() {
        const { stage } = useStages();

        const blur = gaussianBlur(this.$props.prepass.texture.sample(uv()), BLUR_RADIUS, 1, { resolutionScale: BLUR_RESOLUTION / PREPASS_RESOLUTION });
        onScopeDispose(() => blur.dispose());
        const blurred = stage("blur", blur.r, { label: "Blur", inputs: ["voronoi"], detail: true });

        const level = stage("voronoiProcessed", smoothstep(INK_LOW, INK_HIGH, blurred.mul(0.7).add(0.1)), { label: "Voronoi Processed", inputs: ["blur"] });
        const { value, set: setStroke, setMasks, setModes, setSeed } = useInkStroke(level);
        this.setStroke = setStroke;
        this.setMasks = setMasks;
        this.setModes = setModes;
        this.setSeed = setSeed;

        const { node: gradient, set } = createGradientTexture(GRADIENT_THEMES.themeblue);
        this.setGradient = set;
        stage("gradientMap", gradient.sample(vec2(uv().x, 0.5)), { label: "Gradient Map", kind: "color" });
        this.color = stage("finalShader", gradient.sample(vec2(value, 0.5)), { label: "Final Shader", kind: "color", inputs: ["inkStroke", "gradientMap"] });
    }
}
