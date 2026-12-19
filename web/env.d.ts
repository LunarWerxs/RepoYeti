/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />
/// <reference types="unplugin-icons/types/vue" />
import type { DefineComponent } from "vue";
import type { vAutoAnimate } from "@formkit/auto-animate/vue";

declare module "*.vue" {
  const component: DefineComponent<Record<string, unknown>, Record<string, unknown>, unknown>;
  export default component;
}

declare module "vue" {
  interface GlobalDirectives {
    vAutoAnimate: typeof vAutoAnimate;
  }
  interface GlobalComponents {
    "connections-apps": DefineComponent<{
      current?: string;
      "sign-in-href"?: string;
      "signed-in"?: string;
      theme?: string;
      class?: string;
    }>;
  }
}

export {};
