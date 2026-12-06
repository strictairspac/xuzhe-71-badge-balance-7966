import { seedDrafts } from '../domain/drafts'
import { meta } from './workspace'
import type { State } from './types'

const key = meta.slug + ':workspace:v1'

export function readState(): State | undefined {
  try {
    const data = JSON.parse(localStorage.getItem(key) ?? 'null')
    if (!data || !Array.isArray(data.items) || !Array.isArray(data.runs) || !Array.isArray(data.handoffs)) return
    if (!['operator', 'reviewer', 'reader'].includes(data.role)) return
    return {
      items: data.items,
      runs: data.runs,
      handoffs: data.handoffs,
      role: data.role,
      // 异版底稿分开放：旧快照没有这部分时装载预置三份底稿
      drafts: Array.isArray(data.drafts) && data.drafts.length ? data.drafts : structuredClone(seedDrafts),
      merges: Array.isArray(data.merges) ? data.merges : [],
      activeMergeId: typeof data.activeMergeId === 'string' ? data.activeMergeId : null,
      trialRequest: data.trialRequest ?? null,
    }
  } catch {
    return undefined
  }
}

export function writeState(state: State) {
  try {
    localStorage.setItem(key, JSON.stringify(state))
    return ''
  } catch {
    return '浏览器无法保存本次更改，请释放存储空间后重试，或先导出交接凭证。'
  }
}
