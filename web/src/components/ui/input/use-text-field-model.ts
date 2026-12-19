import { useVModel } from "@vueuse/core"

// The v-model that Input (and, later, Textarea) shares: a passive copy of modelValue that
// starts from defaultValue when the parent does not bind one.
export function useTextFieldModel<T extends string | number = string>(
  props: { modelValue?: T, defaultValue?: T },
  emits: (e: "update:modelValue", payload: T) => void,
) {
  return useVModel(props, "modelValue", emits, {
    passive: true,
    defaultValue: props.defaultValue,
  })
}
