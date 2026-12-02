import { onScopeDispose } from "vue";
import { pass } from "three/tsl";
import { Scene, type Camera, type PassNode } from "three/webgpu";
import { Scoped } from "~/lib/Scoped";
import { scoped3 } from "~/lib/Three/scoped3";
import { VoronoiLines } from "./VoronoiLines";
import type { VoronoiPoint } from "./VoronoiPoint";

// The pre-pass is only read through a blur computed at a lower resolution, so full resolution (half float + depth at the
// DPR) would be wasted: 16× fewer pixels and memory at 0.25, still above the resolution of the blur.
export const PREPASS_RESOLUTION = 0.25;

class PrePassScene extends scoped3(Scene)<{ points: VoronoiPoint[] }> {
    protected $setup() {
        new VoronoiLines({ points: this.$props.points });
    }
}

/** Renders the voronoi lines to a texture, before the main scene. Not a three object, see `InkStage`. */
export class PrePass extends Scoped<{ points: VoronoiPoint[]; camera: Camera }> {
    /** Sampling it in the main scene is what makes the pass render. */
    declare texture: ReturnType<PassNode["getTextureNode"]>;

    protected $setup() {
        const { points, camera } = this.$props;

        const scene = new PrePassScene({ points });
        const scenePass = pass(scene, camera);
        scenePass.setResolutionScale(PREPASS_RESOLUTION);
        onScopeDispose(() => scenePass.dispose());
        this.texture = scenePass.getTextureNode();
    }
}
