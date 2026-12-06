<script setup lang="ts">
import { computed, ref } from 'vue'
import { meta } from '../core/workspace'
import { controls, scenarios } from '../domain/controls'
import { useWorkspace, workspace } from '../store'
import FieldInput from '../components/FieldInput.vue'
import ResultPanel from '../components/ResultPanel.vue'
import ScenarioPicker from '../components/ScenarioPicker.vue'
import SectionHead from '../components/SectionHead.vue'

const app = useWorkspace()
const scenarioIndex = ref(0)
const values = ref({ ...scenarios[0].values })
// 从合并台「用合稿坐标去试算」进入时，只预选合稿压片；否则默认全选
const trial = computed(() => app.state.trialRequest)
const excluded = ref<string[]>(
  app.state.trialRequest
    ? app.state.items.filter(item => !app.state.trialRequest!.itemIds.includes(item.id)).map(item => item.id)
    : [],
)
const trialPlates = computed(() =>
  app.state.items.filter(item => trial.value?.itemIds.includes(item.id)),
)
const error = ref('')
const run = computed(() => app.state.runs[0])
function choose(index: number) {
  scenarioIndex.value = index
  values.value = { ...scenarios[index].values }
  error.value = ''
}
function toggle(id: string) {
  excluded.value = excluded.value.includes(id) ? excluded.value.filter(value => value !== id) : [...excluded.value, id]
}
function submit() {
  const selected = app.state.items.filter(item => !excluded.value.includes(item.id)).map(item => item.id)
  error.value = workspace.run(values.value, scenarios[scenarioIndex.value].name, selected)
}
function useAllRecords() {
  excluded.value = []
  workspace.dismissTrial()
}
</script>

<template>
  <main>
    <SectionHead :title="meta.modules[2]" hint="选择方案与输入记录，生成可以复核的结果。" />
    <section v-if="trial && trialPlates.length" class="panel trial-banner" data-testid="trial-from-merge">
      <div class="trial-banner-row">
        <StatusPill tone="good">试算取合稿坐标</StatusPill>
        <p>
          本次演算预选合并稿压片，坐标直接取自部件称量册的合稿落账：
          <b v-for="item in trialPlates" :key="item.id" class="trial-plate">
            {{ item.name }}（{{ item.id }} · x={{ item.values.x }} mm · y={{ item.values.y }} mm）
          </b>
        </p>
        <AppButton class="small-button" @click="useAllRecords">改为全量记录</AppButton>
      </div>
    </section>
    <div class="work-grid">
      <form class="panel" novalidate @submit.prevent="submit">
        <h2>演算方案</h2><ScenarioPicker :active="scenarioIndex" @choose="choose" />
        <div class="form-grid compact">
          <FieldInput v-for="field in controls" :key="field.key" :field="field" :value="values[field.key] ?? ''"
            @change="values[field.key] = $event" />
        </div>
        <fieldset class="checklist"><legend>输入记录</legend>
          <label v-for="item in app.state.items" :key="item.id"><input type="checkbox" :checked="!excluded.includes(item.id)" @change="toggle(item.id)" />{{ item.name }}<small v-if="trial?.itemIds.includes(item.id)" class="merge-tag">合稿</small></label>
        </fieldset>
        <div class="actions"><AppButton primary type="submit" :disabled="app.state.role === 'reader'">{{ meta.action }}</AppButton>
          <RouterLink v-if="run" class="app-link" to="/handoff">转到{{ meta.modules[3] }}</RouterLink>
        </div>
        <p v-if="error" class="feedback" role="alert">{{ error }}</p>
      </form>
      <ResultPanel v-if="run" :result="run.result" />
      <section v-else class="panel"><h2>等待演算</h2><p>{{ meta.method }}</p></section>
    </div>
  </main>
</template>
