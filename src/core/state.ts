import { fields, seedRecords } from '../domain/records'
import { controls } from '../domain/controls'
import { seedDrafts, resolveMerge, MERGE_GROUP } from '../domain/drafts'
import { readState, writeState } from './storage'
import { evaluate } from '../domain/analysis'
import { validateFields } from './validation'
import type { Item, MergePlateOutcome, MergeRecord, Parameters, Role, Snapshot, State } from './types'

function initialState(): State {
  return {
    items: structuredClone(seedRecords),
    runs: [],
    handoffs: [],
    role: 'operator',
    drafts: structuredClone(seedDrafts),
    merges: [],
    activeMergeId: null,
    trialRequest: null,
  }
}

export function createWorkspace() {
  let current: State = readState() ?? initialState()
  const observers = new Set<() => void>()

  function commit(next: State) {
    const error = writeState(next)
    if (!error) {
      current = next
      for (const refresh of observers) refresh()
    }
    return error
  }

  function activeRecord(): MergeRecord | undefined {
    return current.merges.find(record => record.id === current.activeMergeId && !record.undoneAt)
  }

  // 由合稿步骤与称量册现状生成每片的合并结果（坐标一律取绝对落点）
  function buildOutcomes(steps: ReturnType<typeof resolveMerge>['steps'], items: Item[], activeId: string | null): MergePlateOutcome[] {
    return steps.map(step => {
      const existing = items.find(item => item.id === step.plateId)
      const values = existing?.values
      return {
        plateId: step.plateId,
        name: step.name,
        policy: step.policy,
        basisLabel: step.basisLabel,
        baseX: step.baseX,
        draftCode: step.draftCode,
        draftX: step.draftX,
        targetX: step.targetX,
        targetY: step.targetY,
        beforeX: values && typeof values.x === 'number' ? values.x : undefined,
        beforeValues: existing ? { ...existing.values } : undefined,
        created: !existing,
        // 只把「当前生效合稿周期之后」的改动算作后来单独调整
        manualAdjusted: existing?.merge?.manualAdjusted === true && existing.merge.mergeId === activeId,
      }
    })
  }

  // 把合稿绝对坐标写入部件称量册。
  // retry 模式下，本周期内被用户单独调整过的压片保持现值，重试不覆盖、不叠加移位；
  // 新的合并周期（含撤回合稿后重新合并）一律按决议落点写入。
  function upsertMergedItems(items: Item[], recordId: string, outcomes: MergePlateOutcome[], mode: 'apply' | 'retry'): Item[] {
    const next = [...items]
    for (const outcome of outcomes) {
      const index = next.findIndex(item => item.id === outcome.plateId)
      const canonicalValues = { mass: outcome.plateId === 'YP-L' ? 1.8 : 1.6, x: outcome.targetX, y: outcome.targetY }
      if (index === -1) {
        next.push({
          id: outcome.plateId,
          name: outcome.name,
          group: MERGE_GROUP,
          values: canonicalValues,
          note: outcome.basisLabel + '。',
          merge: {
            mergeId: recordId,
            plateId: outcome.plateId,
            mergedX: outcome.targetX,
            mergedY: outcome.targetY,
            createdByMerge: true,
            manualAdjusted: false,
            snapshot: { ...canonicalValues },
          },
        })
        continue
      }
      const existing = next[index]
      if (mode === 'retry' && existing.merge?.mergeId === recordId && existing.merge.manualAdjusted) {
        outcome.skippedManual = true
        outcome.targetX = Number(existing.values.x) || outcome.targetX
        outcome.targetY = Number(existing.values.y) || outcome.targetY
        continue
      }
      const values = { ...existing.values, x: outcome.targetX, y: outcome.targetY }
      next[index] = {
        ...existing,
        group: MERGE_GROUP,
        values,
        note: outcome.basisLabel + '。',
        merge: {
          mergeId: recordId,
          plateId: outcome.plateId,
          mergedX: outcome.targetX,
          mergedY: outcome.targetY,
          createdByMerge: existing.merge?.createdByMerge ?? false,
          manualAdjusted: false,
          snapshot: { ...values },
        },
      }
    }
    return next
  }

  return {
    state: () => current,
    subscribe(refresh: () => void) {
      observers.add(refresh)
      return () => { observers.delete(refresh) }
    },
    role(role: Role) { return commit({ ...current, role }) },
    save(source: Item) {
      if (current.role !== 'operator') return '当前身份仅可查看原始记录。'
      const item: Item = { ...source, name: source.name.trim(), group: source.group.trim(), values: { ...source.values } }
      if (!item.name || !item.group) return '请填写记录名称和分组。'
      const error = validateFields(fields, item.values)
      if (error) return error
      // 保留合并来源标记；相对合稿快照发生变化即视为「后来单独调整」
      if (source.merge) {
        const changed = JSON.stringify(item.values) !== JSON.stringify(source.merge.snapshot ?? {})
        const manualAdjusted = source.merge.manualAdjusted || changed
        item.merge = {
          ...source.merge,
          manualAdjusted,
          adjustedAt: manualAdjusted ? (source.merge.adjustedAt ?? new Date().toISOString()) : source.merge.adjustedAt,
        }
      }
      if (!item.id) return commit({ ...current, items: [...current.items, { ...item, id: crypto.randomUUID() }] })
      return commit({ ...current, items: current.items.map(existing => existing.id === item.id ? item : existing) })
    },
    remove(id: string) {
      if (current.role !== 'operator') return '当前身份仅可查看原始记录。'
      return commit({ ...current, items: current.items.filter(item => item.id !== id) })
    },
    run(parameters: Parameters, scenario: string, selected: string[]) {
      if (current.role === 'reader') return '访客仅可查看已有结论。'
      const items = current.items.filter(item => selected.includes(item.id))
      if (!items.length) return '请至少选择一条记录。'
      const error = validateFields(controls, parameters)
      if (error) return error
      try {
        const run: Snapshot = {
          id: crypto.randomUUID(),
          at: new Date().toISOString(),
          scenario,
          parameters: { ...parameters },
          inputs: items.map(item => item.name + ' · ' + item.id),
          result: evaluate(items, parameters),
        }
        return commit({ ...current, runs: [run, ...current.runs] })
      } catch {
        return '演算未完成，请检查当前输入和参数。'
      }
    },
    sign(runId: string, note: string) {
      if (current.role !== 'reviewer') return '请切换到复核员后签发。'
      if (!note.trim()) return '请填写交接说明。'
      if (!current.runs.some(run => run.id === runId)) return '这份演算记录已经不存在。'
      if (current.handoffs.some(handoff => handoff.runId === runId)) return '这份记录已签发。'
      const handoffs = [{ runId, at: new Date().toISOString(), note: note.trim() }, ...current.handoffs]
      return commit({ ...current, handoffs })
    },
    // 合并：首次合并或失败/重复重试都走同一纯决议，按绝对坐标写入，不做增量移位
    applyMerge() {
      if (current.role !== 'operator') return '当前身份仅可录入员执行合并。'
      const { resolution, steps } = resolveMerge(current.drafts)
      const existing = activeRecord()
      const now = new Date().toISOString()
      if (existing) {
        const outcomes = buildOutcomes(steps, current.items, existing.id)
        const record: MergeRecord = {
          ...existing,
          at: now,
          applications: existing.applications + 1,
          resolution,
          outcomes,
        }
        const items = upsertMergedItems(current.items, record.id, outcomes, 'retry')
        const merges = current.merges.map(record_ => record_.id === record.id ? record : record_)
        const error = commit({ ...current, items, merges })
        return error || ''
      }
      const id = crypto.randomUUID()
      const outcomes = buildOutcomes(steps, current.items, current.activeMergeId)
      const record: MergeRecord = {
        id,
        at: now,
        applications: 1,
        resolution,
        outcomes,
        undoKept: [],
        undoReverted: [],
      }
      const items = upsertMergedItems(current.items, id, outcomes, 'apply')
      return commit({ ...current, items, merges: [record, ...current.merges], activeMergeId: id }) || ''
    },
    // 撤回合稿：只回退合稿自身写入/修改；合并后被单独调整过的压片原样保留
    undoMerge() {
      if (current.role !== 'operator') return '当前身份仅可录入员撤回合并。'
      const record = activeRecord()
      if (!record) return '当前没有生效中的合稿，无需撤回。'
      const kept: MergeRecord['undoKept'] = []
      const reverted: MergeRecord['undoReverted'] = []
      let items = [...current.items]
      for (const outcome of record.outcomes) {
        const index = items.findIndex(item => item.id === outcome.plateId)
        if (index === -1) {
          outcome.reverted = true
          outcome.removed = true
          reverted.push({ plateId: outcome.plateId, name: outcome.name, action: 'removed', x: outcome.targetX })
          continue
        }
        const item = items[index]
        const adjusted = item.merge?.manualAdjusted === true
        if (adjusted) {
          // 后来单独调整的压片：撤回合稿时保留当前坐标与记录
          outcome.keptOnUndo = true
          kept.push({
            plateId: item.id,
            name: item.name,
            x: Number(item.values.x) || outcome.targetX,
            y: Number(item.values.y) || outcome.targetY,
          })
          continue
        }
        if (item.merge?.createdByMerge) {
          items = items.filter(candidate => candidate.id !== item.id)
          outcome.reverted = true
          outcome.removed = true
          reverted.push({ plateId: outcome.plateId, name: outcome.name, action: 'removed', x: outcome.targetX })
        } else if (outcome.beforeValues) {
          items[index] = { ...item, values: { ...outcome.beforeValues }, merge: undefined }
          outcome.reverted = true
          reverted.push({ plateId: outcome.plateId, name: outcome.name, action: 'restored', x: Number(outcome.beforeValues.x) || outcome.baseX })
        } else {
          items = items.filter(candidate => candidate.id !== item.id)
          outcome.removed = true
          reverted.push({ plateId: outcome.plateId, name: outcome.name, action: 'removed', x: outcome.targetX })
        }
      }
      const undone: MergeRecord = { ...record, undoneAt: new Date().toISOString(), undoKept: kept, undoReverted: reverted }
      const merges = current.merges.map(candidate => candidate.id === undone.id ? undone : candidate)
      return commit({ ...current, items, merges, activeMergeId: null }) || ''
    },
    // 试算取合稿坐标：把合稿压片作为背针试算的输入选择
    requestTrial(itemIds: string[], reason = '合稿坐标') {
      return commit({ ...current, trialRequest: { itemIds: [...itemIds], at: new Date().toISOString(), reason } }) || ''
    },
    dismissTrial() {
      return commit({ ...current, trialRequest: null }) || ''
    },
  }
}

export const workspace = createWorkspace()
