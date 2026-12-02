# Ink Shader

_The organic, paper-textured shader of the Propagande portfolio, taken apart stage by stage: drifting Voronoi ink, engraved hatching, paper grain and gradient maps. Built in TSL on Three.js WebGPU._

![Ink Shader](public/og-image.jpg)

[Article on Codrops](https://tympanus.net/codrops/?p=)

[Demo](https://tympanus.net/Tutorials/InkShader/)

## Installation

The demo needs a browser with WebGPU (Chrome, Edge, Safari 26+).

```bash
npm install
npm run dev
```

Build into `dist/` with `npm run build`.

## Where to look

- `app/components/Shared/InkStage/`: the shader, stage by stage in TSL (Voronoi ink, hatching, grain, gradient map)
- `app/components/Shared/InkSteps/`: the graph of stages shown in the demo, with pan, zoom and variants

## Credits

- [Three.js](https://threejs.org) (WebGPU renderer and TSL)
- [VueUse](https://vueuse.org)
- [@propagande/utils](https://www.npmjs.com/package/@propagande/utils): shared viewport and ticker

## Misc

Follow Propagande: [Website](https://propagande.studio), [X](https://x.com/propagande_stud), [Instagram](https://www.instagram.com/propagande_studio/), [GitHub](https://github.com/propagande-studio)

Follow Codrops: [X](https://x.com/codrops), [LinkedIn](https://www.linkedin.com/company/codrops/), [Instagram](https://www.instagram.com/codropsss/), [Facebook](https://www.facebook.com/codrops), [GitHub](https://github.com/codrops)

## License

[MIT](LICENSE)
