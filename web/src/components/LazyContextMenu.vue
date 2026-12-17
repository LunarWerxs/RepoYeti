<script setup lang="ts">
// A right-click menu that mounts on its first interest, not with its row: see lib/first-interest.ts.
// Armed by pointer enter and by contextmenu (the keyboard menu key / Shift+F10), not focus: a
// focus-driven remount would swap the row out from under a roving-focus tree. On an unarmed
// contextmenu, we prevent the native menu, mount the real ContextMenu, and re-dispatch the event
// on nextTick so Shift+F10 / right-click opens on the first press.
// Pass the trigger element as the default slot and the menu items as #content (a ContextMenuContent).
import { ContextMenu, ContextMenuTrigger } from "@/components/ui/context-menu";
import { keepFocusAcrossMount } from "@/lib/first-interest";
import { nextTick, ref } from "vue";

const root = ref<HTMLElement | null>(null);
const armed = ref(false);

function arm() {
  if (armed.value) return;
  const restoreFocus = keepFocusAcrossMount(root);
  armed.value = true;
  restoreFocus();
}

async function onContextMenu(e: MouseEvent) {
  if (armed.value) return;
  e.preventDefault();
  const { clientX, clientY } = e;
  arm();
  await nextTick();
  const dispatchTarget =
    root.value?.querySelector<HTMLElement>("button[data-tree-row], button, [tabindex]") ??
    (root.value?.firstElementChild instanceof HTMLElement ? root.value.firstElementChild : root.value);
  if (!dispatchTarget) return;
  const rect = dispatchTarget.getBoundingClientRect();
  const x = clientX || rect.left + Math.min(40, rect.width / 2);
  const y = clientY || rect.top + rect.height / 2;
  dispatchTarget.dispatchEvent(
    new MouseEvent("contextmenu", {
      bubbles: true,
      cancelable: true,
      clientX: x,
      clientY: y,
    }),
  );
}
</script>

<template>
  <span ref="root" class="contents" @pointerenter="arm" @contextmenu="onContextMenu">
    <ContextMenu v-if="armed">
      <ContextMenuTrigger as-child>
        <slot />
      </ContextMenuTrigger>
      <slot name="content" />
    </ContextMenu>
    <slot v-else />
  </span>
</template>
