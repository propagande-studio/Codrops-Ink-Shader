import { useResizeObserver } from "@vueuse/core";
import { onScopeDispose, watch, type ShallowRef } from "vue";
import { WebGPURenderer } from "three/webgpu";
import { useSafeClient } from "@propagande/utils/voir";
import { scoped3 } from "./scoped3";

const MAX_DPR = 2;

/**
 * A `WebGPURenderer` (WebGL2 fallback) filling `parent`: its canvas lives in the element, is kept at the element's size
 * (DPR capped at 2) by a ResizeObserver, and is removed and disposed when destroyed. It does not render by itself: the owner
 * calls `renderer.render(scene, camera)` in its own `useFrame`, once `renderer.initialized` is true.
 *
 * The canvas follows the ref: appended as soon as it holds an element (also later, with a `.client.vue` or a `v-if`), moved
 * if the element changes, detached while it is `null`. `init()` runs once, at mount. three is browser-only: create it on
 * the client (`.client.vue`, or `<ClientOnly>` with a lazy import). Needs a root or a parent, like any scoped class.
 */
export class ScopedWebGPURenderer extends scoped3.hostArgs(WebGPURenderer)<{ parent: Readonly<ShallowRef<HTMLElement | null>> }>(() => [
    { antialias: true, alpha: true },
]) {
    protected $setup() {
        const { parent } = this.$props;
        useSafeClient(() => {
            const canvas = this.domElement;
            canvas.style.display = "block";
            canvas.style.width = "100%";
            canvas.style.height = "100%";

            watch(parent, (el) => (el ? el.append(canvas) : canvas.remove()), { immediate: true, flush: "post" });
            onScopeDispose(() => canvas.remove());

            const size = { width: 0, height: 0 };
            const resize = () => {
                if (!size.width || !size.height) return;
                this.setPixelRatio(Math.min(window.devicePixelRatio || 1, MAX_DPR));
                this.setSize(size.width, size.height, false);
            };

            let disposed = false;
            onScopeDispose(() => (disposed = true));
            void this.init().then(() => {
                if (!disposed) resize();
            });

            // Entry sizes are cached here, so frames never read layout. Given the ref, it follows the element too.
            useResizeObserver(parent, ([entry]) => {
                if (!entry) return;
                size.width = entry.contentRect.width;
                size.height = entry.contentRect.height;
                if (this.initialized) resize();
            });
        });
    }
}
