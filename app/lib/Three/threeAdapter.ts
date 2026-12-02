import { Object3D, type BufferGeometry, type Material } from "three/webgpu";
import type { Adapter } from "../Scoped";

/**
 * Plugs three.js in `scoped()`, for anything in its world:
 * - an `Object3D` is added to the nearest `Object3D` ancestor when created, and removed from it (with its own geometry
 *   and material disposed) when destroyed. Set `static disposeResources = false` on a class whose resources are shared;
 * - anything else with a `dispose()` (renderer, controls...) gets it called when destroyed.
 */
export const threeAdapter: Adapter<object> = {
    attach(self, ancestors) {
        if (!(self instanceof Object3D)) return;

        const parent = ancestors.find((ancestor): ancestor is Object3D => ancestor instanceof Object3D);
        parent?.add(self);
    },

    detach(self) {
        if (!(self instanceof Object3D)) {
            (self as { dispose?: () => void }).dispose?.();
            return;
        }

        self.removeFromParent();

        if ((self.constructor as { disposeResources?: boolean }).disposeResources === false) return;

        const { geometry, material } = self as Object3D & { geometry?: BufferGeometry; material?: Material | Material[] };
        geometry?.dispose();
        if (material) for (const m of Array.isArray(material) ? material : [material]) m.dispose();
    },
};
