import { describe, expect, test } from "vitest";
import { effectScope } from "vue";
import { BoxGeometry, Group as ThreeGroup, Mesh, MeshBasicMaterial, SphereGeometry } from "three/webgpu";
import { S, Scoped } from "../Scoped";
import { scoped3 } from "./scoped3";

function inScope(fn: () => void) {
    const scope = effectScope();
    scope.run(fn);
    scope.stop();
}

class Stage extends scoped3(ThreeGroup) {
    static override root = true;
    protected $setup() {}
}

class Group extends scoped3(ThreeGroup) {
    protected $setup() {}
}

class Box extends scoped3(Mesh)<{ disposed: string[]; name: string }> {
    protected $setup() {
        const { disposed, name } = this.$props;
        this.geometry = new BoxGeometry();
        this.material = new MeshBasicMaterial();
        this.geometry.addEventListener("dispose", () => disposed.push(`geometry ${name}`));
        this.material.addEventListener("dispose", () => disposed.push(`material ${name}`));
    }
}

class SharedBox extends scoped3(Mesh)<{ disposed: string[] }> {
    static disposeResources = false;
    protected $setup() {
        this.geometry = new BoxGeometry();
        this.geometry.addEventListener("dispose", () => this.$props.disposed.push("shared geometry"));
    }
}

class Plain extends Scoped {
    protected $setup() {}
}

describe("scoped3", () => {
    test("added to the nearest Object3D ancestor (through plain scoped ones), removed and disposed when destroyed", () => {
        inScope(() => {
            const disposed: string[] = [];
            const stage = new Stage();
            const group = S.add(stage, () => new Group())!;
            const plain = S.add(group, () => new Plain())!;
            const a = S.add(group, () => new Box({ disposed, name: "a" }))!;
            const b = S.add(plain, () => new Box({ disposed, name: "b" }))!;

            expect(stage.children).toEqual([group]);
            expect(group.children).toEqual([a, b]);

            S.destroy(a);
            expect(group.children).toEqual([b]);
            expect(disposed).toEqual(["geometry a", "material a"]);

            S.destroy(stage);
            expect(group.children).toEqual([]);
            expect(disposed).toContain("geometry b");
        });
    });

    test("disposeResources = false keeps shared resources", () => {
        inScope(() => {
            const disposed: string[] = [];
            const stage = new Stage();
            const box = S.add(stage, () => new SharedBox({ disposed }))!;
            S.destroy(box);
            expect(stage.children).toEqual([]);
            expect(disposed).toEqual([]);
        });
    });

    test("a host that is not an Object3D gets dispose() when destroyed", () => {
        inScope(() => {
            const calls: string[] = [];
            class Disposable {
                dispose() {
                    calls.push("dispose");
                }
            }
            class Controls extends scoped3(Disposable) {
                protected $setup() {}
            }
            const stage = new Stage();
            const controls = S.add(stage, () => new Controls())!;
            S.destroy(controls);
            expect(calls).toEqual(["dispose"]);
        });
    });

    test("nothing is added to the generated classes (no static method that could collide with the host)", () => {
        expect(Object.getOwnPropertyNames(scoped3(Mesh)).filter((name) => !["length", "name", "prototype", "root"].includes(name))).toEqual([]);
    });

    test("clone() throws with what to do instead, also when three clones a plain parent recursively", () => {
        inScope(() => {
            const stage = new Stage();
            const box = S.add(stage, () => new Box({ disposed: [], name: "a" }))!;
            expect(() => box.clone()).toThrow(/Box\.clone\(\): a scoped object can't be cloned.*new Box\(props\)/);

            const plain = new ThreeGroup();
            stage.add(plain);
            plain.add(box);
            expect(() => plain.clone()).toThrow(/can't be cloned/);
        });
    });

    test("a host without clone() gets none (nothing added)", () => {
        expect("clone" in Scoped.prototype).toBe(false);
    });

    test("the generated class is cached per base", () => {
        expect(scoped3(Mesh)).toBe(scoped3(Mesh));
        expect(scoped3.forward(SphereGeometry)).toBe(scoped3.forward(SphereGeometry));
    });

    test("forward passes the host's own constructor arguments", () => {
        inScope(() => {
            class Sphere extends scoped3.forward(SphereGeometry) {
                protected $setup() {}
            }
            const stage = new Stage();
            const sphere = S.add(stage, () => new Sphere(5, 8, 6))!;
            expect(sphere.parameters).toMatchObject({ radius: 5, widthSegments: 8, heightSegments: 6 });
            expect(sphere.$props).toEqual({});
        });
    });

    test("hostArgs builds the host arguments from the typed props", () => {
        inScope(() => {
            class Ball extends scoped3.hostArgs(SphereGeometry)<{ radius: number }>((props) => [props.radius]) {
                protected $setup() {}
            }
            const stage = new Stage();
            const ball = S.add(stage, () => new Ball({ radius: 3 }))!;
            expect(ball.parameters.radius).toBe(3);
            expect(ball.$props).toEqual({ radius: 3 });
        });
    });

    test("hostArgs types: props from the generic, result checked against the host constructor", () => {
        // @ts-expect-error the result must match SphereGeometry's constructor (radius is a number)
        scoped3.hostArgs(SphereGeometry)<{ radius: number }>((props) => [String(props.radius)]);
        // @ts-expect-error props are typed: no `radiu`
        scoped3.hostArgs(SphereGeometry)<{ radius: number }>((props) => [props.radiu]);
        expect(true).toBe(true);
    });
});
