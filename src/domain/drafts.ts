import type { DraftDoc, Item, MergeResolution, PlatePoint } from '../core/types'

// 排片底板与工单口径（坐标单位 mm，原点为图纸左上角，向右为正）
export const BOARD = {
  width: 64,
  height: 50,
  rowY: 24,
  startMarkX: 10, // 共同底稿里左片所在的 10 mm 位
  boardMarkX: 12, // 板上 12 mm 刻线（装配要求左片对准的底板刻线）
} as const

export const SHIFT_DX = 4 // 甲稿：整组右移 4 mm
export const SAMPLE_CARD_GAP = 10 // 样卡上的片间距（乙稿移动后刚好合上）
export const LEFT_PLATE_ID = 'YP-L'
export const RIGHT_PLATE_ID = 'YP-R'
export const MERGE_GROUP = '离线压片'

const clonePlates = (plates: PlatePoint[]): PlatePoint[] => plates.map(plate => ({ ...plate }))

// 同一底稿上的一组压片：左片 10 mm、右片 22 mm（底稿间距 12 mm）
const basePlates: PlatePoint[] = [
  { id: LEFT_PLATE_ID, code: 'L', name: '左排压片', mass: 1.8, x: BOARD.startMarkX, y: BOARD.rowY },
  { id: RIGHT_PLATE_ID, code: 'R', name: '右排压片', mass: 1.6, x: 22, y: BOARD.rowY },
]

// 异版底稿分开放：三份文档各自独立存档，任何一份都不被另一份覆盖。
export const seedDrafts: DraftDoc[] = [
  {
    id: 'draft-base',
    code: 'D0',
    title: '店内共同底稿',
    owner: '店内底本',
    version: 'v0',
    rule: '两台平板离线前的同一份底稿：左排压片中心在 10 mm 位，右排压片在 22 mm 位。',
    plates: clonePlates(basePlates),
  },
  {
    id: 'draft-a',
    code: '甲稿',
    title: '甲平板排稿',
    owner: '平板甲',
    version: 'A1',
    rule: `甲把整组右移 ${SHIFT_DX} 毫米：组内每片坐标一律按底稿坐标 +${SHIFT_DX} 绝对重算（左 10→14，右 22→26），片间相对间距不变。`,
    plates: clonePlates(basePlates).map(plate => ({ ...plate, x: plate.x + SHIFT_DX })),
  },
  {
    id: 'draft-b',
    code: '乙稿',
    title: '乙平板排稿',
    owner: '平板乙',
    version: 'B1',
    rule: `乙只动左片：左排压片从 10 毫米移到板上 ${BOARD.boardMarkX} 毫米刻线（x=${BOARD.boardMarkX}），右片留在 22 毫米；此时 22−12=${SAMPLE_CARD_GAP} 毫米，片间距刚好合样卡。`,
    plates: clonePlates(basePlates).map(plate =>
      plate.id === LEFT_PLATE_ID ? { ...plate, x: BOARD.boardMarkX } : { ...plate },
    ),
  },
]

export type MergeStep = {
  plateId: string
  name: string
  policy: 'left-mark' | 'others-follow-a'
  basisLabel: string
  baseX: number // 共同底稿 v0 坐标
  draftCode: string // 实际采用的异版稿
  draftX: number // 该异版稿中的坐标
  targetX: number // 合稿绝对落点
  targetY: number
}

export type ResolvedMerge = {
  resolution: MergeResolution
  targets: PlatePoint[]
  steps: MergeStep[]
}

/**
 * 合稿决议（纯函数，可重复调用）：
 * - 左片：采乙稿落点，对准底板 12 mm 刻线；
 * - 其余压片：照甲稿移动，即共同底稿坐标 +4（右片 22→26）。
 * 每次都从异版底稿坐标绝对计算，因此重试多少次都不会叠加移位。
 */
export function resolveMerge(drafts: DraftDoc[] = seedDrafts): ResolvedMerge {
  const base = drafts.find(doc => doc.id === 'draft-base') ?? seedDrafts[0]
  const draftA = drafts.find(doc => doc.id === 'draft-a') ?? seedDrafts[1]
  const draftB = drafts.find(doc => doc.id === 'draft-b') ?? seedDrafts[2]

  const leftBase = base.plates.find(plate => plate.id === LEFT_PLATE_ID) ?? basePlates[0]
  const rightBase = base.plates.find(plate => plate.id === RIGHT_PLATE_ID) ?? basePlates[1]
  const leftInB = draftB.plates.find(plate => plate.id === LEFT_PLATE_ID) ?? leftBase
  const rightInB = draftB.plates.find(plate => plate.id === RIGHT_PLATE_ID) ?? rightBase
  const rightInA = draftA.plates.find(plate => plate.id === RIGHT_PLATE_ID) ?? { ...rightBase, x: rightBase.x + SHIFT_DX }

  const leftTargetX = BOARD.boardMarkX // 装配优先项：左片对准底板刻线（乙稿落点）
  const otherTargets: PlatePoint[] = base.plates
    .filter(plate => plate.id !== LEFT_PLATE_ID)
    .map(plate => {
      const inA = draftA.plates.find(candidate => candidate.id === plate.id)
      return { ...plate, x: inA ? inA.x : plate.x + SHIFT_DX }
    })

  const rightTarget = otherTargets.find(plate => plate.id === RIGHT_PLATE_ID) ?? rightInA
  const sampleGap = rightInB.x - leftInB.x
  const mergedGap = rightTarget.x - leftTargetX

  const resolution: MergeResolution = {
    boardMarkX: BOARD.boardMarkX,
    leftBaseX: leftBase.x,
    shiftDx: SHIFT_DX,
    sampleGap,
    leftTargetX,
    otherTargetX: rightTarget.x,
    mergedGap,
    gapDelta: mergedGap - sampleGap,
    keepMarkAlternativeX: rightTarget.x - sampleGap,
    sacrificed: 'sample-gap',
    sacrificedLabel: `样卡上的片间距（${sampleGap} mm）`,
  }

  const targets: PlatePoint[] = [
    { ...leftBase, x: leftTargetX, y: BOARD.rowY },
    ...otherTargets.map(plate => ({ ...plate, y: BOARD.rowY })),
  ]

  const steps: MergeStep[] = [
    {
      plateId: LEFT_PLATE_ID,
      name: leftBase.name,
      policy: 'left-mark',
      basisLabel: `左片采乙稿落点：${leftBase.x} mm → 板上 ${BOARD.boardMarkX} mm 刻线，对准底板刻线`,
      baseX: leftBase.x,
      draftCode: draftB.code + ' ' + draftB.version,
      draftX: leftInB.x,
      targetX: leftTargetX,
      targetY: BOARD.rowY,
    },
    ...otherTargets.map(plate => {
      const inA = draftA.plates.find(candidate => candidate.id === plate.id) ?? { ...plate, x: plate.x + SHIFT_DX }
      return {
        plateId: plate.id,
        name: plate.name,
        policy: 'others-follow-a' as const,
        basisLabel: `其余压片照甲稿：整组右移 ${SHIFT_DX} mm，底稿 ${plate.x} → ${inA.x} mm`,
        baseX: plate.x,
        draftCode: draftA.code + ' ' + draftA.version,
        draftX: inA.x,
        targetX: inA.x,
        targetY: BOARD.rowY,
      }
    }),
  ]

  return { resolution, targets, steps }
}

export type PlateGroupSummary = {
  totalMass: number
  centerX: number
  centerY: number
  leftX: number
  rightX: number
  gaps: number[]
}

export function plateGroupSummary(plates: PlatePoint[]): PlateGroupSummary {
  const totalMass = plates.reduce((sum, plate) => sum + plate.mass, 0) || 1
  const centerX = plates.reduce((sum, plate) => sum + plate.mass * plate.x, 0) / totalMass
  const centerY = plates.reduce((sum, plate) => sum + plate.mass * plate.y, 0) / totalMass
  const ordered = [...plates].sort((a, b) => a.x - b.x)
  const gaps = ordered.slice(1).map((plate, index) => plate.x - ordered[index].x)
  return {
    totalMass: plates.reduce((sum, plate) => sum + plate.mass, 0),
    centerX,
    centerY,
    leftX: ordered[0]?.x ?? 0,
    rightX: ordered[ordered.length - 1]?.x ?? 0,
    gaps,
  }
}

export function plateToItem(plate: PlatePoint, note: string): Item {
  return {
    id: plate.id,
    name: plate.name,
    group: MERGE_GROUP,
    values: { mass: plate.mass, x: plate.x, y: plate.y },
    note,
  }
}

export function formatMm(value: number): string {
  return Number(value.toFixed(2)).toString()
}
