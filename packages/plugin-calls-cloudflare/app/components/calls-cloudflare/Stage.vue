<script setup lang="ts">
// The tiles of the call. They keep a 16:9 shape and fill the space: the number of columns (at most four) is chosen
// from the size of this box, so making the window narrower or the side panel wider moves people to the next row.
// Ported from upstream's packages/plugin-calls-cloudflare/src/call/stage.tsx (0.6.0).
import { useElementSize } from '@vueuse/core'
import { bestGrid } from '../../../src/grid'
import type { CallPerson } from '../../composables/useRealtimeCall'

const props = defineProps<{ people: CallPerson[] }>()
const GAP = 8
const box = ref<HTMLElement | null>(null)
const { width, height } = useElementSize(box)

// A shared screen is its own tile, first in line.
const tiles = computed(() => [
  ...props.people.filter(person => person.screenShareEnabled).map(person => ({ key: `${person.id}:screen`, person, screen: true })),
  ...props.people.map(person => ({ key: person.id, person, screen: false })),
])
const grid = computed(() => bestGrid(Math.floor(width.value), Math.floor(height.value), tiles.value.length, GAP))
</script>

<template>
  <div ref="box" class="flex min-h-0 min-w-0 flex-1 items-center justify-center overflow-hidden p-2">
    <div class="flex flex-wrap content-center items-center justify-center" :style="{ gap: `${GAP}px`, width: `${Math.floor(width)}px`, height: `${Math.floor(height)}px` }">
      <template v-if="grid.tileWidth > 0">
        <CallsCloudflareTile v-for="tile in tiles" :key="tile.key" :person="tile.person" :screen="tile.screen" :width="grid.tileWidth" :height="grid.tileHeight" />
      </template>
    </div>
  </div>
</template>
