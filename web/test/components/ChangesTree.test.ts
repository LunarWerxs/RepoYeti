import { afterEach, describe, expect, it, vi } from "vitest";
import { flushPromises, mount } from "@vue/test-utils";
import { defineComponent, h } from "vue";
import { i18n } from "@/i18n";
import ChangesTree from "@/components/ChangesTree.vue";
import { provideTreeSelection, type TreeSelectionApi } from "@/lib/changes-selection";
import type { TreeNode } from "@/types";

vi.mock("@/lib/file-icons", () => ({ fileVisual: () => "span" }));

const nodes: TreeNode[] = ["a.ts", "b.ts", "c.ts"].map((name) => ({
  name,
  path: name,
  type: "file",
  status: "M",
  staged: false,
}));

describe("ChangesTree keyboard navigation", () => {
  afterEach(() => vi.restoreAllMocks());

  it("moves the roving tab stop without scanning every row on each arrow key", async () => {
    const wrapper = mount(ChangesTree, {
      props: { nodes, repoId: "repo-1" },
      global: { plugins: [i18n] },
      attachTo: document.body,
    });
    await new Promise((resolve) => setTimeout(resolve, 0));

    const rows = wrapper.findAll<HTMLElement>("button[data-tree-row]");
    expect(rows.map((row) => row.attributes("tabindex"))).toEqual(["0", "-1", "-1"]);

    rows[0]!.element.focus();
    const root = wrapper.get<HTMLElement>("[data-changes-root]");
    const fullScan = vi.spyOn(root.element, "querySelectorAll");
    await rows[0]!.trigger("keydown", { key: "ArrowDown" });

    expect(document.activeElement).toBe(rows[1]!.element);
    expect(rows.map((row) => row.attributes("tabindex"))).toEqual(["-1", "0", "-1"]);
    expect(fullScan).not.toHaveBeenCalled();

    wrapper.unmount();
  });

  it("toggles file selection with x and Ctrl+Space while respecting readOnly/canControl", async () => {
    localStorage.clear();
    let selectionApi!: TreeSelectionApi;
    const Host = defineComponent({
      setup() {
        selectionApi = provideTreeSelection("repo-kb-select");
        return () => h(ChangesTree, { nodes, repoId: "repo-kb-select" });
      },
    });
    const wrapper = mount(Host, { global: { plugins: [i18n] }, attachTo: document.body });
    await flushPromises();

    const rows = wrapper.findAll<HTMLElement>("button[data-tree-row]");
    const checkboxes = () => wrapper.findAll<HTMLElement>('button[role="checkbox"]');

    await rows[0]!.trigger("keydown", { key: "x" });
    expect(selectionApi.count.value).toBe(1);
    expect(selectionApi.isSelected("a.ts")).toBe(true);
    expect(checkboxes()[0]!.attributes("aria-checked")).toBe("true");

    await rows[0]!.trigger("keydown", { key: " ", ctrlKey: true });
    expect(selectionApi.count.value).toBe(0);
    expect(selectionApi.isSelected("a.ts")).toBe(false);
    expect(checkboxes()[0]!.attributes("aria-checked")).toBe("false");

    wrapper.unmount();

    const readOnlyWrapper = mount(ChangesTree, {
      props: { nodes, repoId: "repo-ro", readOnly: true },
      global: { plugins: [i18n] },
      attachTo: document.body,
    });
    await readOnlyWrapper.find("button[data-tree-row]").trigger("keydown", { key: "x" });
    expect(readOnlyWrapper.findAll('button[role="checkbox"]').length).toBe(0);
    readOnlyWrapper.unmount();
  });

  it("arms LazyContextMenu on first contextmenu (Shift+F10 / right-click) and exposes Select file", async () => {
    localStorage.clear();
    const wrapper = mount(ChangesTree, {
      props: { nodes, repoId: "repo-ctx-arm" },
      global: { plugins: [i18n] },
      attachTo: document.body,
    });
    await flushPromises();

    const firstRow = wrapper.find<HTMLElement>("button[data-tree-row]");
    firstRow.element.focus();
    expect(document.body.querySelector('[role="menu"]')).toBeNull();

    await firstRow.trigger("contextmenu", { clientX: 0, clientY: 0 });
    await flushPromises();
    await new Promise((r) => setTimeout(r, 20));
    await flushPromises();

    const menuItems = [...document.body.querySelectorAll('[role="menuitem"]')].map((el) => el.textContent?.trim());
    expect(menuItems.length).toBeGreaterThan(0);
    expect(menuItems).toContain(i18n.global.t("repo.changes.selectFile"));

    wrapper.unmount();
  });
});
