<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { meta, roles, rowTime } from '../core/workspace'
import { resolveMerge } from '../domain/drafts'
import { useWorkspace, workspace } from '../store'
import PlateBoardDiagram from './PlateBoardDiagram.vue'

const app = useWorkspace()
const router = useRouter()
const error = ref('')

const drafts = computed(() => app.state.drafts)
const resolved = computed(() => resolveMerge(drafts.value))
const active = computed(() => app.state.merges.find(record => record.id === app.state.activeMergeId && !record.undoneAt) ?? null)
const history = computed(() => app.state.merges)
const lastUndone = computed(() => app.state.merges.find(record => Boolean(record.undoneAt)) ?? null)
const canOperate = computed(() => app.state.role === 'operator')
const roleLabel = computed(() => roles.find(role => role.value === app.state.role)?.label ?? '')
const storageKey = meta.slug + ':workspace:v1'

function currentX(plateId: string): string {
  const item = app.state.items.find(candidate => candidate.id === plateId)
  return item ? String(Number(item.values.x)) : '—'
}

function applyMerge() {
  error.value = workspace.applyMerge()
}

function undoMerge() {
  error.value = workspace.undoMerge()
}

function goTrial() {
  if (!active.value) {
    error.value = '请先把合稿合并到部件称量册，再以合稿坐标发起试算。'
    return
  }
  workspace.requestTrial(resolved.value.targets.map(plate => plate.id), '合稿坐标')
  router.push('/workbench')
}
</script>

<template>
  <div class="merge-desk" aria-label="两台平板离线排压片合并">
    <!-- 页面给出的落点与牺牲说明（决议在未合并时也完整可见） -->
    <section class="panel merge-answer" data-testid="merge-resolution">
      <div class="merge-answer-top">
        <span class="hero-kicker">两台平板 · 同一底稿离线排压片 · 回店合并到部件称量册</span>
        <StatusPill tone="warn" data-testid="sacrifice-pill">牺牲项：样卡片间距</StatusPill>
      </div>
      <h2>落点决议：左片落在 <span class="num">12 mm</span> 底板刻线，其余压片照甲稿落在 <span class="num">26 mm</span></h2>
      <p class="merge-lead">
        共同底稿中左片在 10 mm 位；乙稿把左片移到板上 12 mm 刻线后，左 12、右 22，片间距 10 mm 刚好合样卡；
        甲稿把整组右移 4 mm，右片到 26 mm。按工单规则，左片取乙稿的刻线落点，其余压片一律照甲稿移动。
      </p>
      <div class="landing-chips">
        <div class="landing-chip" data-testid="landing-left">
          <span class="chip-label">左排压片落点（采乙稿）</span>
          <strong class="chip-value">12<small>mm</small></strong>
          <span class="chip-note">对准底板 12 mm 刻线 · 底稿原位 10 mm</span>
        </div>
        <div class="landing-chip" data-testid="landing-right">
          <span class="chip-label">右排压片落点（照甲稿）</span>
          <strong class="chip-value">26<small>mm</small></strong>
          <span class="chip-note">底稿 22 mm + 甲稿右移 4 mm</span>
        </div>
        <div class="landing-chip" data-testid="merged-gap-chip">
          <span class="chip-label">合稿片间距</span>
          <strong class="chip-value warn-text">14<small>mm</small></strong>
          <span class="chip-note">26 − 12</span>
        </div>
        <div class="landing-chip" data-testid="sample-gap-chip">
          <span class="chip-label">样卡片间距</span>
          <strong class="chip-value good-text">10<small>mm</small></strong>
          <span class="chip-note">乙稿 22 − 12，刚好合样卡</span>
        </div>
      </div>
      <p class="tradeoff" data-testid="tradeoff-statement">
        <strong>说清牺牲了哪一项：</strong>
        本页落点同时保住了「左片对准底板 12 mm 刻线」和「其余压片照甲稿整组右移 4 mm」，
        但<strong>牺牲了样卡上的片间距</strong>——右片随甲稿到 26 mm 后，左–右间距由样卡的 10 mm 拉宽为 14 mm，偏差 +4 mm。
        反向取舍是：若死守样卡 10 mm 间距，右片在 26 mm 时左片只能落在 16 mm（26 − 10），将偏离 12 mm 刻线 4 mm，届时牺牲的就是对刻线。
      </p>
      <PlateBoardDiagram :drafts="drafts" :resolved="resolved" :active="Boolean(active)" />
    </section>

    <!-- 合并操作 -->
    <section class="panel merge-actions-panel">
      <div class="actions merge-actions">
        <AppButton primary data-testid="merge-apply" :disabled="!canOperate" @click="applyMerge">
          {{ active ? `重试合并（从底稿重算 · 已应用 ${active.applications} 次）` : '合并到部件称量册' }}
        </AppButton>
        <AppButton data-testid="merge-undo" :disabled="!active || !canOperate" @click="undoMerge">撤回合稿</AppButton>
        <AppButton data-testid="merge-trial" :disabled="app.state.role === 'reader' || !active" @click="goTrial">
          用合稿坐标去试算
        </AppButton>
        <RouterLink class="app-link" to="/records#records-table">到称量册单独调整压片</RouterLink>
      </div>
      <p v-if="error" class="feedback" role="alert" data-testid="merge-error">{{ error }}</p>
      <p v-if="!canOperate" class="merge-role-hint">当前身份为「{{ roleLabel }}」：合并与撤回需切换到「录入员」；试算可由录入员或复核员执行。</p>
      <ul class="merge-guarantees">
        <li><b>合并重试不重复移位</b>：每次都从三份底稿坐标求绝对落点（左 12 / 右 26），重复点击不再叠加 +4。</li>
        <li><b>试算取合稿坐标</b>：试算页预选称量册里的合稿压片，演算读取落账后的合稿坐标。</li>
        <li><b>撤回合稿保留单调</b>：撤回只回退合并自身写入的压片；合并后被单独调整过的压片保留现值。</li>
        <li><b>异版底稿分开放</b>：D0 共同底稿、甲稿、乙稿是三份独立存档，互不覆盖。</li>
      </ul>
    </section>

    <!-- 异版底稿：分开放置 -->
    <section class="merge-drafts-grid" aria-label="异版底稿存档">
      <article v-for="(doc, index) in drafts" :key="doc.id" class="panel draft-card"
        :data-testid="`draft-card-${doc.id}`" :data-draft-code="doc.code">
        <header class="draft-head">
          <span class="draft-code">{{ doc.code }}</span>
          <div>
            <h3>{{ doc.title }}</h3>
            <small>{{ doc.owner }} · {{ doc.version }}</small>
          </div>
        </header>
        <p class="draft-rule">{{ doc.rule }}</p>
        <div class="table-scroll">
          <table class="draft-table" :aria-label="doc.title + '坐标'">
            <thead><tr><th scope="col">压片</th><th scope="col">质量 g</th><th scope="col">x mm</th><th scope="col">y mm</th></tr></thead>
            <tbody>
              <tr v-for="plate in doc.plates" :key="plate.id" :data-plate-id="plate.id">
                <th scope="row">{{ plate.name }}<small class="plate-code">（{{ plate.code }}）</small></th>
                <td>{{ plate.mass }}</td>
                <td class="coord" :data-coord="plate.x">{{ plate.x }}</td>
                <td>{{ plate.y }}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <footer class="draft-stored">独立底稿存档：本站 Web Storage 键 {{ storageKey }} · drafts[{{ index }}]，与其他版本分开放置。</footer>
      </article>
    </section>

    <!-- 合稿落账明细 -->
    <section v-if="active" class="panel merge-ledger" data-testid="merge-ledger">
      <div class="actions ledger-head">
        <h2>合稿落账明细</h2>
        <StatusPill tone="good">生效中 · 第 {{ active.applications }} 次应用</StatusPill>
      </div>
      <p class="muted">坐标均为从异版底稿重算的绝对落点。要演示「后来单独调整」，可到本页下方/部件称量册表格点「编辑」，只改左片坐标后再撤回合稿。</p>
      <div class="table-scroll">
        <table aria-label="合稿落账明细">
          <thead><tr><th scope="col">压片</th><th scope="col">共同底稿</th><th scope="col">采用异版稿</th><th scope="col">异版坐标</th><th scope="col">合稿落点</th><th scope="col">称量册现值</th><th scope="col">合并依据</th></tr></thead>
          <tbody>
            <tr v-for="outcome in active.outcomes" :key="outcome.plateId" :data-testid="`outcome-${outcome.plateId}`">
              <th scope="row">{{ outcome.name }}</th>
              <td>{{ outcome.baseX }} mm</td>
              <td>{{ outcome.draftCode }}</td>
              <td>{{ outcome.draftX }} mm</td>
              <td class="coord"><b>{{ outcome.targetX }} mm</b></td>
              <td>{{ currentX(outcome.plateId) }} mm
                <StatusPill v-if="outcome.manualAdjusted" tone="warn">已单独调整</StatusPill>
                <StatusPill v-else-if="outcome.skippedManual" tone="warn">重试保留单调</StatusPill>
              </td>
              <td class="basis-cell">{{ outcome.basisLabel }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <!-- 撤回结果：保留后来单独调整的压片 -->
    <section v-if="lastUndone" class="panel undo-panel" data-testid="undo-result">
      <div class="actions ledger-head">
        <h2>最近一次撤回合稿</h2>
        <StatusPill tone="warn">已撤回 · {{ rowTime(lastUndone.undoneAt ?? '') }}</StatusPill>
      </div>
      <div v-if="lastUndone.undoKept.length" class="undo-kept">
        <h3>已保留后来单独调整的压片</h3>
        <ul>
          <li v-for="plate in lastUndone.undoKept" :key="plate.plateId" data-testid="undo-kept-plate">
            {{ plate.name }}（{{ plate.plateId }}）当前落点 <b class="warn-text">{{ plate.x }} mm</b>，撤回合稿时原样保留。
          </li>
        </ul>
      </div>
      <div v-if="lastUndone.undoReverted.length" class="undo-reverted">
        <h3>已随合稿回退的压片</h3>
        <ul>
          <li v-for="plate in lastUndone.undoReverted" :key="plate.plateId" data-testid="undo-reverted-plate">
            {{ plate.name }}：{{ plate.action === 'removed'
              ? '合并时并入称量册的记录已移除（坐标仍完整保存在对应异版底稿中）'
              : `恢复合并前坐标 ${plate.x} mm` }}。
          </li>
        </ul>
      </div>
      <p class="muted">撤回不影响三份异版底稿；再次点击「合并到部件称量册」会开启新周期，仍按 12 / 26 的决议落点写入。</p>
    </section>

    <!-- 合并流水 -->
    <section v-if="history.length" class="panel merge-history">
      <h2>合并流水</h2>
      <ol class="merge-log">
        <li v-for="record in history" :key="record.id" :data-testid="`merge-record-${record.id}`">
          <span class="log-time">{{ rowTime(record.at) }}</span>
          <StatusPill :tone="record.undoneAt ? 'warn' : 'good'">{{ record.undoneAt ? '已撤回' : '生效中' }}</StatusPill>
          <span class="log-detail">合稿应用 {{ record.applications }} 次 · 左片 {{ record.resolution.leftTargetX }} mm · 右片 {{ record.resolution.otherTargetX }} mm · 间距 {{ record.resolution.mergedGap }} mm</span>
          <span v-if="record.undoneAt" class="log-undo">
            撤回于 {{ rowTime(record.undoneAt ?? '') }}；保留单调 {{ record.undoKept.length }} 片，回退 {{ record.undoReverted.length }} 片。
          </span>
        </li>
      </ol>
    </section>
  </div>
</template>
