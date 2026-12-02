import { positionGeometry, vec4 } from "three/tsl";
import { DoubleSide, NodeMaterial, PlaneGeometry, type Mesh, type Node } from "three/webgpu";

/**
 * Turns `mesh` into a plane filling the viewport whatever the camera is (vertices in clip space). Its `uv()` has the origin
 * at the top left, y down, like the page. Returns its material.
 *
 * @param segments - more than 1 lets low-frequency values be computed per vertex (`vertexStage`) instead of per pixel.
 */
export function applyScreenPlane(mesh: Mesh, segments = 1) {
    const material = new NodeMaterial();
    // Flipping y in the vertex shader reverses the winding, which would cull the front face.
    material.side = DoubleSide;
    material.depthTest = false;
    material.depthWrite = false;
    material.vertexNode = vec4(positionGeometry.x.mul(2), positionGeometry.y.mul(-2), 0, 1);

    mesh.geometry = new PlaneGeometry(1, 1, segments, segments);
    mesh.material = material;
    // The vertices ignore the camera, so culling by its frustum would only hide it by mistake.
    mesh.frustumCulled = false;
    return material;
}

/**
 * Turns `mesh` into a plane at a rect of a canvas, whatever the camera is (vertices in clip space). The rect is in CSS
 * pixels from the top left, moved by `offset`, in a canvas of `canvas` pixels: both are nodes (uniforms), so the plane
 * follows a pan and a resize. The rect's values can be uniforms too, to move or resize the plane. Same `uv()` as
 * `applyScreenPlane`: origin at the top left.
 */
export function applyRectPlane(
    mesh: Mesh,
    rect: { x: number | Node<"float">; y: number | Node<"float">; width: number | Node<"float">; height: number | Node<"float"> },
    { canvas, offset }: { canvas: Node<"vec2">; offset: Node<"vec2"> },
) {
    const material = new NodeMaterial();
    material.side = DoubleSide;
    material.depthTest = false;
    material.depthWrite = false;
    const x = positionGeometry.x.add(0.5).mul(rect.width).add(offset.x).add(rect.x).div(canvas.x).mul(2).sub(1);
    const y = positionGeometry.y.add(0.5).mul(rect.height).add(offset.y).add(rect.y).div(canvas.y).mul(-2).add(1);
    material.vertexNode = vec4(x, y, 0, 1);

    mesh.geometry = new PlaneGeometry(1, 1);
    mesh.material = material;
    mesh.frustumCulled = false;
    return material;
}
