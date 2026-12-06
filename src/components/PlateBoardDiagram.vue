<script setup lang="ts">
import { computed } from 'vue'
import type { DraftDoc, PlatePoint } from '../core/types'
import type { ResolvedMerge } from '../domain/drafts'

const props = defineProps<{ drafts: DraftDoc[]; resolved: ResolvedMerge; active: boolean }>()

const W = 820
const H = 402
const X0 = 150
const SCALE = 20 // 每毫米 20 px
const sx = (mm: number) => X0 + mm * SCALE

type Arrow = { key: string; x1: number; x2: number }
type Lane = {
  key: string
  label: string
  sub: string
  y: number
  plates: PlatePoint[]
  ghosts?: PlatePoint[]
  arrows?: Arrow[]
  band?: boolean
  gap?: { from: number; to: number; text: string; tone: 'good' | 'warn'; lineY: number; labelBelow?: boolean }
}

const ticks = computed(() => Array.from({ length: 31 }, (_, mm) => ({ mm, x: sx(mm), major: mm % 2 === 0, special: mm === 10 || mm === 12 })))

function buildArrows(ghosts: PlatePoint[] | undefined, plates: PlatePoint[]): Arrow[] {
  if (!ghosts) return []
  const arrows: Arrow[] = []
  for (const ghost of ghosts) {
    const plate = plates.find(candidate => candidate.id === ghost.id)
    if (!plate || ghost.x === plate.x) continue
    const dir = Math.sign(plate.x - ghost.x)
    arrows.push({ key: ghost.id, x1: sx(ghost.x) + dir * 15, x2: sx(plate.x) - dir * 15 })
  }
  return arrows
}

const lanes = computed<Lane[]>(() => {
  const base = props.drafts.find(doc => doc.id === 'draft-base') ?? props.drafts[0]
  const draftA = props.drafts.find(doc => doc.id === 'draft-a') ?? props.drafts[1]
  const draftB = props.drafts.find(doc => doc.id === 'draft-b') ?? props.drafts[2]
  return [
    { key: 'base', label: '同底稿 v0', sub: '共同起点', y: 90, plates: base.plates },
    {
      key: 'a', label: '甲稿 A1', sub: '整组 +4 mm', y: 150, plates: draftA.plates,
      ghosts: base.plates, arrows: buildArrows(base.plates, draftA.plates),
    },
    {
      key: 'b', label: '乙稿 B1', sub: '左片→12刻线', y: 210, plates: draftB.plates,
      ghosts: base.plates, arrows: buildArrows(base.plates, draftB.plates),
      gap: { from: 12, to: 22, text: '样卡间距 10 mm（刚好合样卡）', tone: 'good', lineY: 258 },
    },
    {
      key: 'merged', label: '合稿落点', sub: props.active ? '已并入称量册' : '待合并落点', y: 300,
      plates: props.resolved.targets, ghosts: base.plates, arrows: buildArrows(base.plates, props.resolved.targets), band: true,
      gap: {
        from: props.resolved.resolution.leftTargetX,
        to: props.resolved.resolution.otherTargetX,
        text: `合稿间距 ${props.resolved.resolution.mergedGap} mm（比样卡 ${props.resolved.resolution.sampleGap} mm 宽 ${props.resolved.resolution.gapDelta} mm）`,
        tone: 'warn', lineY: 356, labelBelow: true,
      },
    },
  ]
})
</script>

<template>
  <figure class="merge-board" data-testid="landing-diagram">
    <svg :viewBox="`0 0 ${W} ${H}`" role="img"
      aria-label="排压片落点图：左片合稿落在底板 12 毫米刻线，右片照甲稿落在 26 毫米，合稿间距 14 毫米，样卡间距 10 毫米。">
      <defs>
        <marker id="merge-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M0,0 L10,5 L0,10 z" class="arrow-head" />
        </marker>
      </defs>

      <!-- 顶部毫米尺 -->
      <line :x1="sx(0)" :y1="36" :x2="sx(30)" :y2="36" class="board-ruler" />
      <g v-for="tick in ticks" :key="'tick-' + tick.mm">
        <line :x1="tick.x" :y1="36" :x2="tick.x" :y2="tick.major ? 45 : 41"
          :class="['board-tick', { major: tick.major, special: tick.special }]" />
        <text v-if="tick.major" :x="tick.x" y="58" text-anchor="middle" class="board-scale"
          :class="{ special: tick.special }">{{ tick.mm }}</text>
      </g>
      <text :x="sx(30) + 12" y="40" class="board-unit">mm</text>

      <!-- 底板 12 mm 刻线引导线，贯穿四个版本泳道 -->
      <line :x1="sx(12)" y1="66" :x2="sx(12)" :y2="366" class="board-mark-guide" />
      <text :x="sx(12)" y="18" text-anchor="middle" class="board-mark-label">底板 12 mm 刻线</text>

      <g v-for="lane in lanes" :key="lane.key" :data-testid="'lane-' + lane.key" class="board-lane">
        <rect v-if="lane.band" x="6" :y="lane.y - 32" :width="W - 12" height="68" rx="4" class="lane-band" data-tone="merged" />
        <text x="140" :y="lane.y - 4" text-anchor="end" class="lane-label">{{ lane.label }}</text>
        <text x="140" :y="lane.y + 13" text-anchor="end" class="lane-sub">{{ lane.sub }}</text>
        <line :x1="sx(8)" :y1="lane.y + 12" :x2="sx(29)" :y2="lane.y + 12" class="board-rail" />

        <!-- 共同底稿原位（虚线框）与移动箭头 -->
        <template v-if="lane.ghosts">
          <rect v-for="ghost in lane.ghosts" :key="'ghost-' + lane.key + '-' + ghost.id"
            :x="sx(ghost.x) - 13" :y="lane.y - 9" width="26" height="18" rx="3"
            class="board-plate ghost" :data-ghost-for="ghost.id" />
          <line v-for="arrow in lane.arrows" :key="'arrow-' + lane.key + '-' + arrow.key"
            :x1="arrow.x1" :y1="lane.y" :x2="arrow.x2" :y2="lane.y"
            class="board-move-arrow" marker-end="url(#merge-arrow)" />
        </template>

        <!-- 该版本的压片落点 -->
        <g v-for="plate in lane.plates" :key="'plate-' + lane.key + '-' + plate.id"
          :data-plate-id="plate.id" :data-lane="lane.key">
          <rect :x="sx(plate.x) - 13" :y="lane.y - 9" width="26" height="18" rx="3"
            class="board-plate" :data-tone="lane.key === 'merged' ? 'good' : 'neutral'" />
          <line :x1="sx(plate.x)" :y1="lane.y - 12" :x2="sx(plate.x)" :y2="lane.y + 12" class="board-center"
            :data-tone="lane.key === 'merged' ? 'good' : 'neutral'" />
          <text :x="sx(plate.x)" :y="lane.y + 1" text-anchor="middle" class="board-code">{{ plate.code }}</text>
          <text :x="sx(plate.x)" :y="lane.y + 27" text-anchor="middle" class="board-coord"
            :data-coord="plate.x">{{ plate.x }} mm</text>
        </g>

        <!-- 片间距括号 -->
        <g v-if="lane.gap" :data-testid="'gap-' + lane.key">
          <line :x1="sx(lane.gap.from)" :y1="lane.gap.lineY" :x2="sx(lane.gap.to)" :y2="lane.gap.lineY"
            class="gap-line" :data-tone="lane.gap.tone" />
          <line :x1="sx(lane.gap.from)" :y1="lane.gap.lineY - 5" :x2="sx(lane.gap.from)" :y2="lane.gap.lineY + 5"
            class="gap-tick" :data-tone="lane.gap.tone" />
          <line :x1="sx(lane.gap.to)" :y1="lane.gap.lineY - 5" :x2="sx(lane.gap.to)" :y2="lane.gap.lineY + 5"
            class="gap-tick" :data-tone="lane.gap.tone" />
          <text :x="(sx(lane.gap.from) + sx(lane.gap.to)) / 2"
            :y="lane.gap.labelBelow ? lane.gap.lineY + 19 : lane.gap.lineY - 8"
            text-anchor="middle" class="gap-label" :data-tone="lane.gap.tone">{{ lane.gap.text }}</text>
        </g>
      </g>
    </svg>
    <figcaption class="merge-board-legend">
      <span><i class="legend-swatch solid" />该版压片中心落点</span>
      <span><i class="legend-swatch ghost" />共同底稿 v0 原位</span>
      <span><i class="legend-line mark" />底板 12 mm 刻线</span>
      <span><i class="legend-line gap" />片间距括号</span>
    </figcaption>
  </figure>
</template>

<style scoped>
.merge-board { margin: 18px 0 0; }
.merge-board svg { display: block; width: 100%; height: auto; background: var(--panel); border: 1px solid var(--line); }
.merge-board figcaption { display: flex; flex-wrap: wrap; gap: 14px; margin-top: 10px; font-size: 12px; color: var(--muted); }
.merge-board-legend span { display: inline-flex; align-items: center; gap: 6px; }
.legend-swatch { width: 14px; height: 10px; border-radius: 2px; display: inline-block; }
.legend-swatch.solid { background: color-mix(in oklch, var(--accent) 28%, var(--panel)); border: 1px solid var(--accent); }
.legend-swatch.ghost { border: 1px dashed var(--muted); background: transparent; }
.legend-line { width: 18px; height: 0; border-top: 2px dashed var(--accent); display: inline-block; }
.legend-line.gap { border-top: 2px solid var(--warn); }
.arrow-head { fill: var(--muted); }
.board-ruler { stroke: var(--line); stroke-width: 1.5; }
.board-tick { stroke: var(--muted); stroke-width: 1; }
.board-tick.major { stroke: var(--fg); stroke-width: 1.2; }
.board-tick.special { stroke: var(--accent); stroke-width: 2; }
.board-scale { font: 600 11px var(--code); fill: var(--muted); }
.board-scale.special { fill: var(--accent); }
.board-unit { font: 600 11px var(--code); fill: var(--muted); }
.board-mark-guide { stroke: var(--accent); stroke-width: 1.4; stroke-dasharray: 7 5; opacity: .8; }
.board-mark-label { font: 600 13px var(--heading); fill: var(--accent); }
.lane-label { font: 600 14px var(--heading); fill: var(--fg); }
.lane-sub { font: 12px var(--heading); fill: var(--muted); }
.board-rail { stroke: var(--line); stroke-width: 1; }
.lane-band { fill: color-mix(in oklch, var(--accent) 8%, var(--panel)); stroke: var(--accent); stroke-width: 1; }
.board-plate { fill: var(--panel-strong); stroke: var(--line); stroke-width: 1.4; }
.board-plate[data-tone=good] { fill: color-mix(in oklch, var(--accent) 26%, var(--panel)); stroke: var(--accent); stroke-width: 2; }
.board-plate.ghost { fill: transparent; stroke: var(--muted); stroke-dasharray: 4 3; stroke-width: 1.2; }
.board-center { stroke: var(--muted); stroke-width: 1.4; }
.board-center[data-tone=good] { stroke: var(--accent); stroke-width: 2; }
.board-code { font: 600 11px var(--code); fill: var(--fg); text-anchor: middle; dominant-baseline: central; }
.board-coord { font: 600 12px var(--code); fill: var(--fg); }
.board-move-arrow { stroke: var(--muted); stroke-width: 1.4; fill: none; }
.gap-line, .gap-tick { stroke-width: 1.6; fill: none; }
.gap-line[data-tone=good], .gap-tick[data-tone=good] { stroke: var(--good); }
.gap-line[data-tone=warn], .gap-tick[data-tone=warn] { stroke: var(--warn); }
.gap-label { font: 600 12.5px var(--heading); }
.gap-label[data-tone=good] { fill: var(--good); }
.gap-label[data-tone=warn] { fill: var(--warn); }
@media (max-width: 720px) {
  .merge-board svg { min-height: 260px; }
}
</style>
