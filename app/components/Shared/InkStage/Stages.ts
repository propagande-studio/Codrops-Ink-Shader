import type { Node } from "three/webgpu";
import { S } from "~/lib/Scoped";

/** A level (`float`) or a colour (`vec4`). */
export type StageNode = Node<"float"> | Node<"vec4">;

export type Stage = {
    id: string;
    label: string;
    /** How to display it: `scalar` as grayscale, `color` as is. */
    kind: "scalar" | "color";
    node: StageNode;
    /** Ids of the stages it is computed from. */
    inputs: string[];
    /** A step of another one, left out of the graph unless details are asked for (it is still computed). */
    detail: boolean;
};

/**
 * The named steps of the shader, in the order they are built. `stage(id, node, options)` records a node and returns it
 * untouched, so the shader reads the same with or without it, and anything can render a step on its own from `stages`.
 */
export const [provideStages, useStages] = S.createInjectionState(
    () => {
        const stages = new Map<string, Stage>();

        function stage<N extends StageNode>(
            id: string,
            node: N,
            options: { label?: string; kind?: Stage["kind"]; inputs?: string[]; detail?: boolean } = {},
        ): N {
            stages.set(id, {
                id,
                label: options.label ?? id,
                kind: options.kind ?? "scalar",
                node,
                inputs: options.inputs ?? [],
                detail: options.detail ?? false,
            });
            return node;
        }

        return { stages, stage };
    },
    { name: "stages" },
);
