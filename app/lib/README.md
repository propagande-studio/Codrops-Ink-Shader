# Scoped lib

Classes whose `$setup()` runs in their own Vue effect scope, like `<script setup>` without a component: composables
(`useFrame`, `watch`, `useGSAPContext`...) work inside and are cleaned up when the instance is destroyed. The ink shader
graph (`components/Shared/InkStage`, `components/Shared/InkSteps`) is built on it with three.js (WebGPU).

## What is where

- `Scoped.ts`: `scoped()`, `Scoped`, and the `S` helpers (tree, props, provide / inject, tags and queries). Its header
  comment holds the rules: where instances can be created, `$setup` and `$props`, `declare`d fields.
- `Three/scoped3.ts`: `scoped3` (and `.forward` / `.hostArgs`), to make a three.js class scoped.
- `Three/threeAdapter.ts`: adds every `Object3D` to the nearest `Object3D` ancestor in the scoped tree, and disposes its
  geometry and material when destroyed. Keep a `Scene` used by an offscreen pass out of any `Object3D` ancestor (see
  `InkStage`: a plain `Scoped` root with sibling scenes), or it is drawn twice.
- `Three/ScopedWebGPURenderer.ts`: a `WebGPURenderer` whose canvas fills its parent element (DPR capped at 2), disposed
  with it.
- `Three/useUniforms.ts`: `provideUniforms` / `useUniforms`, the uniforms every shader of the tree shares (time,
  aspect, resolution, scroll).
- `Three/screenPlane.ts`: `applyScreenPlane`, a plane filling the viewport whatever the camera.

## Tests

`npm test` (Vitest, next to the code) covers the core and `scoped3`, in a Node environment (no DOM / GPU).
