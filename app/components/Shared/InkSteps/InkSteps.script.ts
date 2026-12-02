import { useResizeObserver } from "@vueuse/core";
import { onScopeDispose, shallowReactive, shallowRef, type ShallowRef } from "vue";
import { texture, uniform } from "three/tsl";
import { Mesh, OrthographicCamera, Scene, Vector2, type Node, type UniformNode } from "three/webgpu";
import { useFrame } from "@propagande/utils/voir";
import { S, Scoped } from "~/lib/Scoped";
import { applyRectPlane } from "~/lib/Three/screenPlane";
import { scoped3 } from "~/lib/Three/scoped3";
import { ScopedWebGPURenderer } from "~/lib/Three/ScopedWebGPURenderer";
import { provideUniforms } from "~/lib/Three/useUniforms";
import { InkShader } from "../InkStage/InkShader";
import { POINTS } from "../InkStage/points";
import { PrePass } from "../InkStage/PrePass";
import { generateSeededVariant } from "../InkStage/variant";
import { provideStages, useStages, type Stage } from "../InkStage/Stages";
import { VoronoiPoint } from "../InkStage/VoronoiPoint";
import { layoutStages, tileSize, visibleStages, type Direction, type Layout, type Placement } from "./layoutStages";
import { StageTile } from "./StageTile";

const RENDER_PRIORITY = 100;

/** What the background shows when no stage is hovered. */
const FINAL_STAGE = "finalShader";
// Leaving a tile goes back to the final stage only after this long (ms), unless another tile is hovered meanwhile.
const RETURN_DELAY = 130;

// Each tile has the aspect ratio of the canvas, so it is a miniature of the screen, and about this area (256 x 144 at 16:9).
// A portrait screen (a phone) gets smaller tiles, in a graph that flows downwards.
const TILE_AREA = { horizontal: 256 * 144, vertical: 100 * 216 };
// Where each stage of the graph goes (column, row): stages on one row are aligned, so the links along a lane are straight.
const PLACEMENTS: Record<string, Placement> = {
    points: { column: 0, row: 0 },
    voronoi: { column: 1, row: 0 },
    voronoiProcessed: { column: 2, row: 0 },
    grainMask: { column: 2, row: 1 },
    inkMask: { column: 2, row: 2 },
    voronoiNoise: { column: 3, row: 1 },
    inkDepth: { column: 3, row: 2 },
    grain: { column: 4, row: 1 },
    ink: { column: 4, row: 2 },
    inkStroke: { column: 5, row: 1 },
    finalShader: { column: 6, row: 2 },
    strokeA: { column: 0, row: 3 },
    strokes: { column: 2, row: 3 },
    strokeNoise: { column: 3, row: 3 },
    gradientMap: { column: 5, row: 3 },
    strokeB: { column: 0, row: 4 },
    strokeBCurved: { column: 1, row: 4 },
};

// Vertical: the labels wrap to the width of a tile, and the links go straight down past them before they bend (`labelSpace`: two lines and
// the offset of the label).
const GAPS = {
    horizontal: { gapX: 56, gapY: 40, padding: 24 },
    vertical: { gapX: 32, gapY: 136, padding: 24, labelSpace: 56 },
} satisfies Record<Direction, object>;
// Room left under the graph for the "Generate variant" button, which stays over its bottom right corner.
const BUTTON_SPACE = 64;

const directionOf = ({ width, height }: { width: number; height: number }): Direction => (height > width ? "vertical" : "horizontal");

/** A plane of the shown scene, at the place of one stage (`place`, moved on a new layout), displaying what its tile rendered. */
class TilePlane extends scoped3(Mesh)<{ tile: StageTile; size: Node<"vec2">; canvas: Node<"vec2">; offset: Node<"vec2"> }> {
    declare place: UniformNode<"vec2", Vector2>;

    protected $setup() {
        const { tile, size, canvas, offset } = this.$props;
        this.place = uniform(new Vector2());
        const rect = { x: this.place.x, y: this.place.y, width: size.x, height: size.y };
        applyRectPlane(this, rect, { canvas, offset }).colorNode = texture(tile.target.texture);
    }
}

class DisplayScene extends scoped3(Scene) {
    protected $setup() {}
}

/**
 * Every stage of the ink shader (the same nodes as `InkStage`, recorded by `useStages()`) drawn on its own in a tile, laid
 * out as a graph. The canvas fills the viewport and shows, behind the graph, one stage at full resolution: the final one,
 * or the one that is hovered or zoomed. The tiles are rendered each frame into render targets and drawn over it, at the
 * place of the graph (which is panned: see `pan`); the links, labels and buttons are HTML.
 */
export class InkSteps extends Scoped<{ parent: Readonly<ShallowRef<HTMLElement | null>> }> {
    static override root = true;

    declare renderer: ScopedWebGPURenderer;
    declare camera: OrthographicCamera;
    declare stages: Stage[];
    /** Size of a tile, in CSS pixels: the aspect ratio of the canvas. Reactive, like `layout`: both change on a resize. */
    declare tile: { width: number; height: number };
    declare layout: Layout;
    declare tiles: StageTile[];
    declare planes: Map<string, TilePlane>;
    declare points: VoronoiPoint[];
    declare shader: InkShader;
    /** The stage shown full screen alone, without the graph, or `null`. */
    declare zoomed: ShallowRef<string | null>;
    /** The stage the background follows, or `null` for the final one: see `hover`. */
    declare hovered: ShallowRef<string | null>;
    declare returnTimer: ReturnType<typeof setTimeout> | undefined;
    /** Where the graph is, in CSS pixels: the tiles drawn in the canvas follow it. */
    declare pan: Vector2;
    declare sized: boolean;
    /** The seed of the last generated variant, `null` while the default one is shown: see `inkSeed`. */
    declare variantSeed: number | null;

    protected $setup() {
        const { parent } = this.$props;
        this.sized = false;
        this.zoomed = shallowRef(null);
        this.hovered = shallowRef(null);
        onScopeDispose(() => clearTimeout(this.returnTimer));
        this.variantSeed = null;

        // `inkSeed()` in the console prints the seed of the variant shown, to render it again with the ShaderShowcase.
        const inkSeed = () => {
            console.log(this.variantSeed === null ? "Default variant: no seed (generate one with G)." : `Variant seed: ${this.variantSeed}`);
            return this.variantSeed;
        };
        Object.assign(window, { inkSeed });
        onScopeDispose(() => {
            if ((window as { inkSeed?: unknown }).inkSeed === inkSeed) delete (window as { inkSeed?: unknown }).inkSeed;
        });
        this.pan = new Vector2();

        this.renderer = new ScopedWebGPURenderer({ parent });
        this.camera = new OrthographicCamera();
        provideUniforms({ parent });
        provideStages();

        this.points = POINTS.map((point) => new VoronoiPoint(point));
        const prepass = new PrePass({ points: this.points, camera: this.camera });
        this.shader = new InkShader({ prepass });

        this.stages = visibleStages([...useStages().stages.values()]);
        // Until the canvas is measured, the window has its size.
        let direction = directionOf({ width: window.innerWidth, height: window.innerHeight });
        const layoutFor = () => {
            const layout = layoutStages(this.stages, PLACEMENTS, { tileWidth: this.tile.width, tileHeight: this.tile.height, direction, ...GAPS[direction] });
            return { ...layout, height: layout.height + BUTTON_SPACE };
        };
        this.tile = shallowReactive(tileSize({ width: window.innerWidth, height: window.innerHeight }, TILE_AREA[direction]));
        this.layout = shallowReactive(layoutFor());

        const canvas = uniform(new Vector2(1, 1));
        const offset = uniform(this.pan);
        const size = uniform(new Vector2(this.tile.width, this.tile.height));

        // The tile scenes are siblings of the displayed one, not under it: nothing above them is a three object.
        const display = new DisplayScene();
        this.tiles = [];
        this.planes = new Map();
        for (const stage of this.stages) {
            const tile = new StageTile({ stage, ...this.tile });
            this.tiles.push(tile);
            S.add(display, () => this.planes.set(stage.id, new TilePlane({ tile, size, canvas, offset })).get(stage.id)!);
        }

        // The graph follows the tiles' size: new places for the tiles, the links and the labels.
        const place = () => {
            Object.assign(this.layout, layoutFor());
            size.value.set(this.tile.width, this.tile.height);
            for (const tile of this.tiles) tile.setSize(this.tile.width, this.tile.height);
            for (const placed of this.layout.tiles) this.planes.get(placed.id)!.place.value.set(placed.x, placed.y);
        };
        place();

        useResizeObserver(parent, ([entry]) => {
            if (!entry) return;
            const { width, height } = entry.contentRect;
            canvas.value.set(width, height);
            this.sized = width > 0 && height > 0;
            if (!this.sized) return;
            const nextDirection = directionOf({ width, height });
            const next = tileSize({ width, height }, TILE_AREA[nextDirection]);
            if (nextDirection === direction && next.width === this.tile.width && next.height === this.tile.height) return;
            direction = nextDirection;
            Object.assign(this.tile, next);
            place();
        });

        useFrame(
            () => {
                if (!this.sized || !this.renderer.initialized) return;
                const zoomed = this.zoomed.value;
                const background = this.tiles.find((tile) => tile.stage.id === (zoomed ?? this.hovered.value ?? FINAL_STAGE));

                if (!zoomed) for (const tile of this.tiles) tile.render(this.renderer, this.camera);

                // The background clears the canvas, the tiles are drawn over it.
                this.renderer.autoClear = true;
                background?.show(this.renderer, this.camera);
                if (zoomed) return;
                this.renderer.autoClear = false;
                this.renderer.render(display, this.camera);
                this.renderer.autoClear = true;
            },
            RENDER_PRIORITY,
            false,
            parent,
        );
    }

    /** A new arrangement of the points, a new gradient map and new hatching, new masks and new mixing operators: both change at once. */
    generate() {
        this.variantSeed = Math.floor(Math.random() * 1e6);
        const { points, gradient, stroke, masks, modes, seed } = generateSeededVariant(this.variantSeed);
        this.points.forEach((point, i) => point.set(points[i]!));
        this.shader.setGradient(gradient);
        this.shader.setStroke(stroke);
        this.shader.setMasks(masks);
        this.shader.setModes(modes);
        this.shader.setSeed(seed);
    }

    /**
     * The pointer enters (`id`) or leaves (`null`) a tile. Entering one shows its stage at once, even from another stage; leaving
     * goes back to the final stage after `RETURN_DELAY`, and entering a tile before that cancels it.
     */
    hover(id: string | null) {
        clearTimeout(this.returnTimer);
        this.returnTimer = undefined;
        if (id) this.hovered.value = id;
        else this.returnTimer = setTimeout(() => (this.hovered.value = null), RETURN_DELAY);
    }
}
