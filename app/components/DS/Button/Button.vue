<template>
    <component :is="href ? 'a' : 'button'" :href="href" :type="href ? undefined : 'button'" :class="['button', `is-${variant}`, `size-${size}`]">
        <slot />
    </component>
</template>

<script setup lang="ts">
/**
 * Static baseline of DSButton: same API (`href`, `variant`, `size`), same look, no animation.
 *
 * Accessibility notes:
 * - Renders a native <a> when `href` is set, a native <button type="button"> otherwise,
 *   so role, keyboard (Enter/Space) and focus come for free.
 * - The accessible name is the slot text.
 * - Visible keyboard focus via `:focus-visible`: a two-tone ring (white gap + black outline) readable on any
 *   background; Highlight color in forced-colors (high contrast) mode.
 * - Sizes are minimums (`min-inline-size`), so long labels or text zoom grow the button instead of clipping.
 * - Check color contrast of label vs. background when adding a variant (WCAG AA: 4.5:1).
 */
import type { VNode } from "vue";

const {
    href = undefined,
    variant = "primary",
    size = "s",
} = defineProps<{
    href?: string;
    variant?: "primary" | "secondary";
    size?: "xs" | "s" | "m" | "l";
}>();

defineSlots<{
    default(): VNode[];
}>();
</script>

<style scoped lang="scss" src="./Button.scss" />
