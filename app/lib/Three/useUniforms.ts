import { useResizeObserver } from "@vueuse/core";
import type { ShallowRef } from "vue";
import { uniform } from "three/tsl";
import { Vector2, Vector3 } from "three/webgpu";
import { useFrame, useScroll } from "@propagande/utils/voir";
import { S } from "../Scoped";

const MAX_PIXEL_RATIO = 2;

/**
 * The uniforms every shader of a scene wants, shared along the scoped tree: `provideUniforms({ parent })` in the root's
 * `$setup`, `useUniforms()` in a descendant's.
 * - `uTime`: elapsed seconds;
 * - `uAspect`, `uResolution` (`vec2`): width / height and size of `parent`, in CSS pixels;
 * - `uScroll` (`vec3`): `x` the window scroll in CSS pixels (snapped to device pixels, to avoid shimmering), `y` its velocity
 *   in pixels per second, `z` in heights of `parent`.
 */
export const [provideUniforms, useUniforms] = S.createInjectionState(
    ({ parent }: { parent: Readonly<ShallowRef<HTMLElement | null>> }) => {
        const uTime = uniform(0);
        const uAspect = uniform(1);
        const uResolution = uniform(new Vector2(1, 1));
        const uScroll = uniform(new Vector3());

        const scroll = useScroll();
        let height = 1;
        let previous = scroll.value;

        useFrame(({ et, dt }) => {
            uTime.value = et;

            const pixelRatio = Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO);
            const snapped = Math.round(scroll.value * pixelRatio) / pixelRatio;
            const velocity = dt > 0 ? (scroll.value - previous) / dt : 0;
            previous = scroll.value;
            uScroll.value.set(snapped, Math.abs(velocity) < 0.01 ? 0 : velocity, snapped / height);
        });
        useResizeObserver(parent, ([entry]) => {
            if (!entry) return;
            const { width, height: h } = entry.contentRect;
            if (!width || !h) return;
            height = h;
            uAspect.value = width / h;
            uResolution.value.set(width, h);
        });

        return { uTime, uAspect, uResolution, uScroll };
    },
    { name: "uniforms" },
);
