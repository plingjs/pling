<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from "vue";
import type { AgentPreferences, AgentPreferenceSkill } from "@plingjs/agent";
import { usePling } from "../directive";

const props = defineProps<{
  preferences: AgentPreferences;
  storageSupported: boolean;
  running: boolean;
  saveStatus: "saving" | "saved" | "error" | null;
}>();

const emit = defineEmits<{ draft: [preferences: AgentPreferences] }>();
const t = usePling().ui.t;
const draft = ref<AgentPreferences>(clone(props.preferences));
const undoMemory = ref<AgentPreferences["memory"] | null>(null);
let undoTimer: ReturnType<typeof setTimeout> | null = null;
const statusText = computed(() => props.saveStatus === "saving"
  ? t("preferences.saving")
  : props.saveStatus === "saved"
    ? t("preferences.saved")
    : props.saveStatus === "error"
      ? t("preferences.saveFailed")
      : t("preferences.storageNote"));

function clone(value: AgentPreferences): AgentPreferences {
  return {
    version: 1,
    memory: { ...value.memory },
    skills: value.skills.map((skill) => ({ ...skill, keywords: [...(skill.keywords ?? [])] })),
  };
}

watch(() => props.preferences, (value) => {
  if (JSON.stringify(value) !== JSON.stringify(draft.value)) draft.value = clone(value);
}, { deep: true });
watch(draft, (value) => emit("draft", clone(value)), { deep: true });
onBeforeUnmount(() => { if (undoTimer) clearTimeout(undoTimer); });

function addSkill(): void {
  if (draft.value.skills.length >= 8) return;
  let id: string;
  try {
    id = globalThis.crypto?.randomUUID?.() ?? `skill-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  } catch {
    id = `skill-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  }
  const skill: AgentPreferenceSkill = { id, name: "", instructions: "", enabled: true, always: false, keywords: [] };
  draft.value.skills.push(skill);
}

function clearMemory(): void {
  undoMemory.value = { ...draft.value.memory };
  if (undoTimer) clearTimeout(undoTimer);
  undoTimer = setTimeout(() => { undoMemory.value = null; }, 8_000);
  draft.value.memory = { ...draft.value.memory, enabled: false, content: "" };
}

function undoClearMemory(): void {
  if (!undoMemory.value) return;
  draft.value.memory = undoMemory.value;
  undoMemory.value = null;
  if (undoTimer) clearTimeout(undoTimer);
}
</script>

<template>
  <section class="pling-preferences" data-testid="pling-agent-preferences">
    <header class="pling-preferences__intro">
      <h2>{{ t("preferences.title") }}</h2>
      <p>{{ t("preferences.description") }}</p>
    </header>

    <div class="pling-preferences__status" :role="saveStatus === 'error' ? 'alert' : 'status'">
      <span :class="saveStatus === 'error' ? 'pling-preferences__error' : saveStatus === 'saved' ? 'pling-preferences__saved' : 'pling-preferences__note'">
        {{ statusText }}
      </span>
      <button v-if="undoMemory" type="button" class="pling-preferences__text-button" data-testid="pling-memory-undo" @click="undoClearMemory">
        {{ t("preferences.undo") }}
      </button>
    </div>

    <p v-if="!storageSupported" class="pling-preferences__notice" role="status">
      {{ t("preferences.storageUnavailable") }}
    </p>

    <fieldset :disabled="!storageSupported || running">
      <section class="pling-preferences__section">
        <header class="pling-preferences__section-head">
          <div>
            <h3>{{ t("preferences.memory.title") }}</h3>
            <p>{{ t("preferences.memory.hint") }}</p>
          </div>
          <label class="pling-preferences__toggle">
            <input v-model="draft.memory.enabled" type="checkbox" data-testid="pling-memory-enabled" />
            <span>{{ t("preferences.memory.enabled") }}</span>
          </label>
        </header>
        <textarea
          v-model="draft.memory.content"
          :maxlength="2000"
          rows="4"
          data-testid="pling-memory-content"
          :placeholder="t('preferences.memory.placeholder')"
        />
        <div class="pling-preferences__meta">
          <span>{{ draft.memory.content.length }} / 2000</span>
          <button type="button" class="pling-preferences__text-button" @click="clearMemory">
            {{ t("preferences.memory.clear") }}
          </button>
        </div>
        <label class="pling-preferences__toggle pling-preferences__memory-auto">
          <input v-model="draft.memory.autoCapture" type="checkbox" />
          <span>{{ t("preferences.memory.autoCapture") }}</span>
        </label>
      </section>

      <section class="pling-preferences__section">
        <header class="pling-preferences__section-head">
          <div>
            <h3>{{ t("preferences.skills.title") }}</h3>
            <p>{{ t("preferences.skills.hint") }}</p>
          </div>
          <button
            type="button"
            class="pling-preferences__secondary"
            :disabled="draft.skills.length >= 8"
            @click="addSkill"
          >
            {{ t("preferences.skills.add") }}
          </button>
        </header>

        <p v-if="!draft.skills.length" class="pling-preferences__empty">
          {{ t("preferences.skills.empty") }}
        </p>
        <article v-for="skill in draft.skills" :key="skill.id" class="pling-preferences__skill">
          <div class="pling-preferences__skill-head">
            <label class="pling-preferences__toggle">
              <input v-model="skill.enabled" type="checkbox" />
              <span>{{ t("preferences.skills.enabled") }}</span>
            </label>
            <button
              type="button"
              class="pling-preferences__text-button is-danger"
              :aria-label="t('preferences.skills.remove')"
              @click="draft.skills = draft.skills.filter((item) => item.id !== skill.id)"
            >
              {{ t("preferences.skills.remove") }}
            </button>
          </div>
          <label class="pling-preferences__field">
            <span>{{ t("preferences.skills.name") }}</span>
            <input v-model="skill.name" type="text" maxlength="80" :placeholder="t('preferences.skills.namePlaceholder')" />
          </label>
          <label class="pling-preferences__field">
            <span>{{ t("preferences.skills.instructions") }}</span>
            <textarea v-model="skill.instructions" maxlength="2000" rows="4" :placeholder="t('preferences.skills.instructionsPlaceholder')" />
          </label>
          <label class="pling-preferences__toggle">
            <input v-model="skill.always" type="checkbox" />
            <span>{{ t("preferences.skills.always") }}</span>
          </label>
          <label v-if="!skill.always" class="pling-preferences__field">
            <span>{{ t("preferences.skills.keywords") }}</span>
            <input
              :value="(skill.keywords ?? []).join(', ')"
              type="text"
              :placeholder="t('preferences.skills.keywordsPlaceholder')"
              @input="skill.keywords = ($event.target as HTMLInputElement).value.split(/[,，、\n]/u).map((term) => term.trim()).filter(Boolean)"
            />
          </label>
        </article>
      </section>
    </fieldset>
  </section>
</template>
