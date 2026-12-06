export type InputValue = string | number
export type Field = { key: string; label: string; type: 'number' | 'text' | 'select'; unit?: string; min?: number; max?: number; step?: number; options?: string[] }
export type Item = { id: string; name: string; group: string; values: Record<string, InputValue>; note: string; merge?: ItemMergeInfo }
export type Scenario = { name: string; description: string; values: Record<string, InputValue> }
export type Tone = 'good' | 'warn' | 'neutral'
export type Finding = { id: string; title: string; detail: string; value: string; tone: Tone }
export type Metric = { label: string; value: string; detail: string }
export type Mark = { label: string; value: number; limit?: number; group?: string }
export type PlotBlock = { x: number; y: number; width: number; height: number; label?: string; tone?: Tone }
export type PlotPath = { points: [number, number][]; tone?: Tone }
export type PlotLayout = { width: number; height: number; blocks?: PlotBlock[]; paths?: PlotPath[] }
export type Plot = { title: string; unit: string; marks: Mark[]; variant: 'bars' | 'line' | 'range' | 'matrix' | 'stack'; layout?: PlotLayout }
export type Result = { headline: string; summary: string; metrics: Metric[]; findings: Finding[]; plot: Plot }
export type Parameters = Record<string, InputValue>

export type Role = 'operator' | 'reviewer' | 'reader'
export type Snapshot = { id: string; at: string; scenario: string; parameters: Parameters; inputs: string[]; result: Result }
export type Handoff = { runId: string; at: string; note: string }

// 离线排压片：同一底稿的一个异版稿（甲平板稿 / 乙平板稿各自独立存档）
export type PlatePoint = { id: string; code: string; name: string; mass: number; x: number; y: number }
export type DraftDoc = {
  id: string
  code: string
  title: string
  owner: string
  version: string
  rule: string
  plates: PlatePoint[]
}

// 合稿决议的几何口径（全部为毫米）
export type MergeResolution = {
  boardMarkX: number // 底板上的 12 mm 刻线
  leftBaseX: number // 共同底稿中左片的 10 mm 位
  shiftDx: number // 甲稿整组右移量 4 mm
  sampleGap: number // 样卡规定的片间距（乙稿验证为 10 mm）
  leftTargetX: number // 合稿左片落点：对准刻线 12
  otherTargetX: number // 合稿其余压片落点：照甲稿 22 + 4 = 26
  mergedGap: number // 合稿实际片间距 14
  gapDelta: number // 相对样卡的偏差 +4
  keepMarkAlternativeX: number // 若保样卡间距，左片须落 16
  sacrificed: 'sample-gap'
  sacrificedLabel: string
}

export type MergePlateOutcome = {
  plateId: string
  name: string
  policy: 'left-mark' | 'others-follow-a'
  basisLabel: string
  baseX: number // 共同底稿 v0 坐标
  draftCode: string // 采用的异版稿
  draftX: number // 该异版稿中的坐标
  targetX: number // 合稿写入称量册的绝对落点
  targetY: number
  beforeX?: number // 合并前称量册里的坐标
  beforeValues?: Record<string, InputValue>
  created: boolean
  manualAdjusted: boolean
  skippedManual?: boolean
  keptOnUndo?: boolean
  reverted?: boolean
  removed?: boolean
}

export type UndoKeptPlate = { plateId: string; name: string; x: number; y: number }
export type UndoRevertedPlate = { plateId: string; name: string; action: 'restored' | 'removed'; x: number }

export type MergeRecord = {
  id: string
  at: string
  applications: number // 合并（含重试）应用次数；每次都从底稿绝对重算
  resolution: MergeResolution
  outcomes: MergePlateOutcome[]
  undoneAt?: string
  undoKept: UndoKeptPlate[]
  undoReverted: UndoRevertedPlate[]
}

// 压片记录并入称量册后的来源与单独调整标记
export type ItemMergeInfo = {
  mergeId: string
  plateId: string
  mergedX: number
  mergedY: number
  createdByMerge: boolean
  manualAdjusted: boolean
  adjustedAt?: string
  snapshot: Record<string, InputValue>
}

export type TrialRequest = { itemIds: string[]; at: string; reason: string } | null

export type State = {
  items: Item[]
  runs: Snapshot[]
  handoffs: Handoff[]
  role: Role
  drafts: DraftDoc[]
  merges: MergeRecord[]
  activeMergeId: string | null
  trialRequest: TrialRequest
}
