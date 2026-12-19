<script setup lang="ts" generic="T extends string | number = string">
import type { HTMLAttributes } from "vue"
import { cn } from "@ui-skin/cn"
import { useTextFieldModel } from "../input/use-text-field-model"
import { textareaVariants } from "./textarea-variants"

// The variant names are textarea-variants.ts's table, typed here as literal unions.
const props = defineProps<{
  class?: HTMLAttributes["class"]
  defaultValue?: T
  modelValue?: T
  variant?: "default" | "mono" | null
  textSize?: "default" | "2xs" | "xs" | "ui" | null
  density?: "default" | "compact" | null
  trailing?: "none" | "action" | "actions" | null
}>()

const emits = defineEmits<{
  (e: "update:modelValue", payload: T): void
}>()

const modelValue = useTextFieldModel(props, emits)
</script>

<template>
  <textarea
    v-model="modelValue"
    data-slot="textarea"
    :data-variant="variant"
    :class="cn(textareaVariants({ variant, textSize, density, trailing }), props.class)"
  />
</template>
