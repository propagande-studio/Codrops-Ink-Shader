import { getTicker, getViewport } from "@propagande/utils/shared";
import { createApp } from "vue";
import App from "./App.vue";
import { breakpoints } from "./config/theme/breakpoints";
import "./assets/css/app.scss";

// The shared viewport and ticker that `useFrame`, `useSize`... read: started once, before the app mounts.
const viewport = getViewport();
viewport.setBreakpoints(Object.entries(breakpoints).map(([name, size]) => ({ name, size })));
viewport.start();
getTicker().start();

createApp(App).mount("#app");
