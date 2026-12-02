import { onScopeDispose } from "vue";
import { vec3, vec4 } from "three/tsl";
import { Mesh, RenderTarget, Scene, type Camera, type Node } from "three/webgpu";
import { Scoped } from "~/lib/Scoped";
import { applyScreenPlane } from "~/lib/Three/screenPlane";
import { scoped3 } from "~/lib/Three/scoped3";
import type { ScopedWebGPURenderer } from "~/lib/Three/ScopedWebGPURenderer";
import type { Stage } from "../InkStage/Stages";

// The plane is subdivided: some stages compute noise per vertex.
const SEGMENTS = 32;

class TileQuad extends scoped3(Mesh)<{ stage: Stage }> {
    protected $setup() {
        const { node, kind } = this.$props.stage;
        applyScreenPlane(this, SEGMENTS).colorNode = kind === "color" ? (node as Node<"vec4">) : vec4(vec3(node as Node<"float">), 1);
    }
}

class TileScene extends scoped3(Scene)<{ stage: Stage }> {
    protected $setup() {
        new TileQuad({ stage: this.$props.stage });
    }
}

/**
 * One stage of the shader drawn on its own into a render target, of the size of a tile (`setSize`). Not a three object: the scene of the quad
 * must not be added to the one that shows the result (see `InkStage`).
 */
export class StageTile extends Scoped<{ stage: Stage; width: number; height: number }> {
    declare stage: Stage;
    declare target: RenderTarget;
    declare scene: TileScene;

    protected $setup() {
        const { stage, width, height } = this.$props;
        this.stage = stage;
        this.target = new RenderTarget(width, height, { depthBuffer: false });
        onScopeDispose(() => this.target.dispose());
        this.scene = new TileScene({ stage });
    }

    setSize(width: number, height: number) {
        this.target.setSize(width, height);
    }

    /** Draws the stage straight to the canvas, at its full resolution. */
    show(renderer: ScopedWebGPURenderer, camera: Camera) {
        renderer.setRenderTarget(null);
        renderer.render(this.scene, camera);
    }

    render(renderer: ScopedWebGPURenderer, camera: Camera) {
        renderer.setRenderTarget(this.target);
        renderer.render(this.scene, camera);
        renderer.setRenderTarget(null);
    }
}
