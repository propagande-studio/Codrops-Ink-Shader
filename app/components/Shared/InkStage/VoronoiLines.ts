import { Loop, If, Fn, float, smoothstep, uniformArray, uv, vec3, vec4, vertexStage, mx_noise_vec3 } from "three/tsl";
import { Mesh, type Node } from "three/webgpu";
import { applyScreenPlane } from "~/lib/Three/screenPlane";
import { scoped3 } from "~/lib/Three/scoped3";
import { useUniforms } from "~/lib/Three/useUniforms";
import { pointsDots } from "./pointsDots";
import { useStages } from "./Stages";
import type { VoronoiPoint } from "./VoronoiPoint";

const SEGMENTS = 32;
const LINE_BAND = 0.35;
const WARP_STRENGTH = 0.15;

/** The voronoi edges (`f2 - f1`, the gap between the two closest seeds): 0 on the edges, 1 away from them. */
export class VoronoiLines extends scoped3(Mesh)<{ points: VoronoiPoint[] }> {
    protected $setup() {
        const { points } = this.$props;

        const material = applyScreenPlane(this, SEGMENTS);

        const { uTime } = useUniforms();
        const { stage } = useStages();

        const seeds = uniformArray(
            points.map((point) => point.position),
            "vec2",
        );

        const edges = Fn(() => {
            // PERF: ~2 noise cells per screen, so computed at the vertices (32×32) and interpolated by `vertexStage`.
            const warp = vertexStage(mx_noise_vec3(vec3(uv().mul(2), uTime.mul(0.1))).xy);
            const warped = uv().add(warp.mul(WARP_STRENGTH));

            const f1 = float(100).toVar();
            const f2 = float(100).toVar();
            Loop(points.length, ({ i }) => {
                const distance = warped.distance(seeds.element(i) as unknown as Node<"vec2">);
                If(distance.lessThan(f1), () => {
                    f2.assign(f1);
                    f1.assign(distance);
                }).ElseIf(distance.lessThan(f2), () => {
                    f2.assign(distance);
                });
            });
            return f2.sub(f1);
        });

        stage("points", pointsDots(seeds, points.length), { label: "Points" });
        const line = stage("voronoi", smoothstep(0, LINE_BAND, edges()), { label: "Voronoi", inputs: ["points"] });
        material.colorNode = vec4(vec3(line), 1);
    }
}
