<script setup lang="ts">
import { useFrame } from "@propagande/utils/voir";
import { onKeyStroke } from "@vueuse/core";
import { useTemplateRef, watch } from "vue";
import DSButton from "~/components/DS/Button/Button.vue";
import { InkSteps } from "./InkSteps.script";
import { usePan } from "./usePan";

const root = useTemplateRef<HTMLElement>("root");

const viewport = useTemplateRef<HTMLElement>("viewport");
const graph = useTemplateRef<HTMLElement>("graph");
const steps = new InkSteps({ parent: root });
const { layout, stages, zoomed } = steps;
const size = steps.tile;

// Height of the overlay at the top of the page (the Codrops frame): the graph is kept below it.
const { insetTop = 0 } = defineProps<{ insetTop?: number }>();

const pan = usePan(viewport, graph, layout, {
    enabled: () => !zoomed.value,
    insetTop: () => insetTop,
    onChange: (x, y) => steps.pan.set(x, y),
});

// A drag ends with a click on the tile under the pointer: it is not a request to zoom.
const open = (id: string) => {
    if (!pan.wasDragged()) zoomed.value = id;
};

// While dragging, the background stays on the stage it had when the drag began: the hover that happens meanwhile is only
// remembered, and the last one is applied when the drag ends (the pointer may end over another tile, or none).
let pendingHover: { id: string | null } | null = null;
const hover = (id: string | null) => {
    if (pan.dragging.value) pendingHover = { id };
    else steps.hover(id);
};
watch(pan.dragging, (dragging) => {
    if (dragging || !pendingHover) return;
    steps.hover(pendingHover.id);
    pendingHover = null;
});

onKeyStroke("Escape", () => (zoomed.value = null));
onKeyStroke(["g", "G"], (event) => !event.metaKey && !event.ctrlKey && !event.altKey && steps.generate(), { dedupe: true });

const labels = new Map(stages.map((stage) => [stage.id, stage.label]));
// Leaves and enters the tiles along the flow: sideways in a horizontal graph. Downwards in a vertical one: straight down
// from the tile past its label, then a curve to the next tile.
const curve = ({ x1, y1, x2, y2 }: (typeof layout.links)[number]) => {
    if (layout.direction === "vertical") {
        const bend = y1 + layout.labelSpace;
        const handle = (y2 - bend) / 2;
        return `M${x1} ${y1} V${bend} C${x1} ${bend + handle} ${x2} ${y2 - handle} ${x2} ${y2}`;
    }
    const handle = (x2 - x1) / 2;
    return `M${x1} ${y1} C${x1 + handle} ${y1} ${x2 - handle} ${y2} ${x2} ${y2}`;
};

// Ready once the renderer has drawn a couple of frames: the shaders are compiled by then.
const emit = defineEmits<{ ready: [] }>();
let renderedFrames = 0;
useFrame(() => {
    if (renderedFrames > 2 || !steps.renderer.initialized) return;
    if (++renderedFrames > 2) emit("ready");
});

defineExpose({ steps });
</script>

<template>
    <div ref="viewport" class="steps" :class="{ 'is-dragging': pan.dragging.value }">
        <div ref="root" class="canvas" />
        <div
            v-show="!zoomed"
            ref="graph"
            class="graph"
            :class="`is-${layout.direction}`"
            :style="{ inlineSize: `${layout.width}px`, blockSize: `${layout.height}px` }">
            <svg class="links" :width="layout.width" :height="layout.height">
                <!-- The tiles are drawn in the canvas, under this: the links are cut where they cross one, so they go behind. -->
                <mask id="links-mask" maskUnits="userSpaceOnUse" :width="layout.width" :height="layout.height">
                    <rect :width="layout.width" :height="layout.height" fill="white" />
                    <rect v-for="tile in layout.tiles" :key="tile.id" :x="tile.x" :y="tile.y" :width="size.width" :height="size.height" fill="black" />
                </mask>
                <g mask="url(#links-mask)">
                    <path v-for="link in layout.links" :key="`${link.from}-${link.to}`" :d="curve(link)" />
                </g>
            </svg>
            <button
                v-for="tile in layout.tiles"
                :key="`zoom-${tile.id}`"
                class="zoom"
                type="button"
                :aria-label="`Zoom: ${labels.get(tile.id)}`"
                :style="{ insetInlineStart: `${tile.x}px`, insetBlockStart: `${tile.y}px`, inlineSize: `${size.width}px`, blockSize: `${size.height}px` }"
                @click="open(tile.id)"
                @pointerenter="hover(tile.id)"
                @pointerleave="hover(null)"
                @focus="hover(tile.id)"
                @blur="hover(null)">
                <span class="badge">Zoom</span>
            </button>
            <span
                v-for="tile in layout.tiles"
                :key="tile.id"
                class="label"
                :style="{ insetInlineStart: `${tile.x}px`, insetBlockStart: `${tile.y + size.height + 8}px`, maxInlineSize: `${size.width}px` }">
                {{ labels.get(tile.id) }}
            </span>
        </div>
        <div class="generate">
            <DSButton @click="steps.generate()">Generate variant<span class="shortcut" aria-hidden="true">&nbsp;(G)</span></DSButton>
        </div>
        <div v-show="zoomed" class="bar">
            <span class="title">{{ zoomed && labels.get(zoomed) }}</span>
            <DSButton variant="secondary" @click="zoomed = null">Close</DSButton>
        </div>
    </div>
</template>

<style scoped lang="scss" src="./InkSteps.scss" />
