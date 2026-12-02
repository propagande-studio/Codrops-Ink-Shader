<template>
    <main :style="{ '--frame-block-size': `${frameSize.height.value}px` }">
        <Frame ref="frame" />
        <InkSteps :inset-top="frameSize.height.value" @ready="ready" />
    </main>
</template>

<script setup lang="ts">
import { useElementSize } from "@vueuse/core";
import { useTemplateRef } from "vue";
import Frame from "~/components/Shared/Frame/Frame.vue";
import InkSteps from "~/components/Shared/InkSteps/InkSteps.vue";

// The graph and the zoomed stage's bar stay under the frame, whose height depends on the viewport and on how the title wraps.
const frameSize = useElementSize(useTemplateRef("frame"), undefined, { box: "border-box" });

// Hides the static loader of index.html.
const ready = () => document.body.classList.remove("loading");
</script>
