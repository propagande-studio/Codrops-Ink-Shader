import { useEventListener, useResizeObserver } from "@vueuse/core";
import { shallowRef, type ShallowRef } from "vue";
import { P } from "@propagande/utils";
import { useFrame } from "@propagande/utils/voir";

// Movement under which a press is a click, not a drag.
const DRAG_THRESHOLD = 4;
// Under this distance (pixels) to its target the content stops.
const SETTLED = 0.05;

/** Where `offset` puts content of `content` pixels in a view of `view`: centered when it fits, else kept covering the view. */
export const clampOffset = (offset: number, view: number, content: number) =>
    content <= view ? (view - content) / 2 : Math.min(0, Math.max(view - content, offset));

/**
 * Pans `content` inside `container` by dragging, and with the wheel or a trackpad (there is no scrollbar). The drag and the
 * wheel move a target, kept inside the view (`clampOffset`); the content follows it with damping (`lambda`, higher is
 * stiffer), and `onChange` gets where it is each time it moves. The pointer is read once per frame, and the transform written then: nothing reads the layout (the view is
 * measured by a ResizeObserver, the content size is given).
 *
 * `insetTop()` reserves the top of the view (under an overlay such as a header): the content is kept below it.
 *
 * `wasDragged()` is true after a drag until the next press: a click handler can ignore the click that ends a drag.
 */
export function usePan(
    container: Readonly<ShallowRef<HTMLElement | null>>,
    content: Readonly<ShallowRef<HTMLElement | null>>,
    size: { width: number; height: number },
    {
        enabled = () => true,
        insetTop = () => 0,
        lambda = 10,
        onChange,
    }: { enabled?: () => boolean; insetTop?: () => number; lambda?: number; onChange?: (x: number, y: number) => void } = {},
) {
    const view = { width: 0, height: 0 };
    const target = { x: 0, y: 0 };
    const offset = { x: 0, y: 0 };
    let ready = false;
    let lastInset = 0;
    const pointer = { x: 0, y: 0 };
    const dragging = shallowRef(false);
    let start: { x: number; y: number; offsetX: number; offsetY: number } | null = null;
    let dragged = false;
    let moved = false;

    useResizeObserver(container, ([entry]) => {
        if (!entry) return;
        view.width = entry.contentRect.width;
        view.height = entry.contentRect.height;
    });

    useEventListener(container, "pointerdown", (event: PointerEvent) => {
        if (event.button !== 0 || !enabled()) return;
        start = { x: event.clientX, y: event.clientY, offsetX: target.x, offsetY: target.y };
        pointer.x = event.clientX;
        pointer.y = event.clientY;
        dragged = false;
    });
    useEventListener(window, "pointermove", (event: PointerEvent) => {
        if (!start) return;
        pointer.x = event.clientX;
        pointer.y = event.clientY;
        if (!dragged && Math.hypot(pointer.x - start.x, pointer.y - start.y) > DRAG_THRESHOLD) {
            dragged = true;
            dragging.value = true;
        }
    });
    useEventListener(window, ["pointerup", "pointercancel"], () => {
        start = null;
        dragging.value = false;
    });
    useEventListener(
        container,
        "wheel",
        (event: WheelEvent) => {
            if (!enabled()) return;
            event.preventDefault();
            target.x -= event.deltaX;
            target.y -= event.deltaY;
        },
        { passive: false },
    );

    useFrame(({ dt }) => {
        if (start && dragged) {
            target.x = start.offsetX + pointer.x - start.x;
            target.y = start.offsetY + pointer.y - start.y;
        }
        if (!content.value || !view.width || !view.height) return;

        target.x = clampOffset(target.x, view.width, size.width);
        // The content moves with the inset (measured late, changed by a resize), so it starts and stays under it.
        const inset = insetTop();
        target.y += inset - lastInset;
        lastInset = inset;
        target.y = inset + clampOffset(target.y - inset, view.height - inset, size.height);
        // First measure: start in place, no slide from the corner.
        if (!ready) {
            offset.x = target.x;
            offset.y = target.y;
            ready = true;
            moved = true;
        }

        const settled = Math.abs(target.x - offset.x) < SETTLED && Math.abs(target.y - offset.y) < SETTLED;
        if (settled && !moved) return;
        if (settled) {
            offset.x = target.x;
            offset.y = target.y;
        } else {
            offset.x = P.Damp(offset.x, target.x, lambda, dt);
            offset.y = P.Damp(offset.y, target.y, lambda, dt);
        }
        // One more write once settled, then nothing until the target moves again.
        moved = !settled;
        content.value.style.transform = `translate3d(${offset.x}px, ${offset.y}px, 0)`;
        onChange?.(offset.x, offset.y);
    });

    return { dragging, wasDragged: () => dragged };
}
