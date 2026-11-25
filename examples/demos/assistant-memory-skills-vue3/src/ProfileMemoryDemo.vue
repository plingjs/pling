<script setup lang="ts">
import { computed, ref } from "vue";
import { AgentDock } from "@plingjs/vue";
import { copyFor, ticketFor, type DemoLocale } from "../../../shared/assistant-preferences/copy";

const props = defineProps<{ locale: DemoLocale; quick: readonly string[] }>();
const copy = computed(() => copyFor(props.locale));
const ticket = computed(() => ticketFor(props.locale));
const reply = ref("");
</script>

<template>
  <main class="preferences-case">
    <header class="preferences-case__hero">
      <p class="preferences-case__eyebrow">{{ copy.eyebrow }}</p>
      <h1>{{ copy.title }}</h1>
      <p class="preferences-case__description">{{ copy.description }}</p>
    </header>

    <div class="preferences-case__grid">
      <div>
        <section
          class="preferences-case__card ticket-card"
          v-record="{ data: ticket, label: ticket.subject }"
          aria-labelledby="ticket-title"
        >
          <header class="ticket-card__top">
            <h2 id="ticket-title">{{ copy.ticketLabel }}</h2>
            <span class="ticket-card__badge">{{ ticket.id }}</span>
          </header>
          <h3 class="ticket-card__subject">{{ ticket.subject }}</h3>
          <p class="ticket-card__message">{{ ticket.message }}</p>
          <dl class="ticket-facts">
            <div><dt>{{ copy.planLabel }}</dt><dd>{{ ticket.plan }}</dd></div>
            <div><dt>{{ copy.paymentLabel }}</dt><dd>{{ ticket.payment }}</dd></div>
            <div><dt>{{ copy.usageLabel }}</dt><dd>{{ ticket.usedSessions }}</dd></div>
            <div><dt>{{ copy.refundLabel }}</dt><dd>{{ ticket.refundStatus }}</dd></div>
          </dl>
        </section>

        <section class="preferences-case__card draft-card" aria-labelledby="draft-title">
          <div class="draft-card__head">
            <h2 id="draft-title">{{ copy.draftLabel }}</h2>
            <span class="draft-card__state">{{ copy.notSent }}</span>
          </div>
          <textarea
            v-model="reply"
            v-tool="{ id: 'reply_draft', action: 'fill', desc: copy.draftLabel }"
            :placeholder="copy.draftPlaceholder"
            aria-label="reply draft"
          />
        </section>
      </div>

      <aside class="preferences-case__card setup-card">
        <h2>{{ copy.setupTitle }}</h2>
        <ol class="setup-steps">
          <li v-for="step in copy.steps" :key="step">{{ step }}</li>
        </ol>
        <section class="example-note">
          <h3>{{ copy.memoryLabel }}</h3>
          <p>{{ copy.memoryText }}</p>
        </section>
        <section class="example-note">
          <h3>{{ copy.skillLabel }}</h3>
          <p>{{ copy.skillText }}</p>
        </section>
        <p class="setup-card__foot">{{ copy.prompt }}</p>
      </aside>
    </div>

    <AgentDock :title="copy.dockTitle" :placeholder="copy.dockPlaceholder" :quick="quick" />
  </main>
</template>
