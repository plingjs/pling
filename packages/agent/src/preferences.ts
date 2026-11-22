/**
 * User-controlled, browser-local assistant preferences.
 *
 * Memory is an editable note, not a transcript archive. Skills are plain-text
 * guidance; they never register tools or change the runtime's permission rules.
 */
export const AGENT_PREFERENCES_STORAGE_KEY = "pling:assistant-preferences:v1";
const MAX_AGENT_MEMORY_LENGTH = 2_000;
const MAX_AGENT_SKILLS = 8;
const MAX_AGENT_SKILL_NAME_LENGTH = 80;
const MAX_AGENT_SKILL_INSTRUCTIONS_LENGTH = 2_000;

export interface AgentPreferenceSkill {
  id: string;
  name: string;
  instructions: string;
  enabled: boolean;
  /** Use on every request. Omitted by old saved profiles, where it defaults to true. */
  always?: boolean;
  /** Terms used to match this skill to the user's request or declared page surface. */
  keywords?: string[];
}

export interface AgentPreferences {
  version: 1;
  memory: {
    enabled: boolean;
    content: string;
    /** Save explicit “remember this” requests locally. Defaults to true when omitted. */
    autoCapture?: boolean;
  };
  skills: AgentPreferenceSkill[];
}

export interface LocalStorageCheck {
  supported: boolean;
  storage: Storage | null;
}

function createDefaultAgentPreferences(): AgentPreferences {
  return {
    version: 1,
    memory: { enabled: false, content: "", autoCapture: true },
    skills: [],
  };
}

/**
 * Test access, read, write, and removal before the UI uses localStorage.
 * Accessing the browser storage property itself can throw in privacy modes.
 */
export function detectLocalStorage(): LocalStorageCheck {
  let storage: Storage | null = null;
  let key = "";
  try {
    storage = globalThis.localStorage;
    if (!storage) return { supported: false, storage: null };
    key = `__pling_storage_check_${Math.random().toString(36).slice(2)}`;
    storage.setItem(key, "ok");
    const readable = storage.getItem(key) === "ok";
    storage.removeItem(key);
    return readable
      ? { supported: true, storage }
      : { supported: false, storage: null };
  } catch {
    if (storage && key) {
      try { storage.removeItem(key); } catch { /* blocked storage */ }
    }
    return { supported: false, storage: null };
  }
}

function normalizePreferences(value: unknown): AgentPreferences {
  const defaults = createDefaultAgentPreferences();
  if (!value || typeof value !== "object") return defaults;
  const input = value as Partial<AgentPreferences>;
  const memory = input.memory && typeof input.memory === "object" ? input.memory : defaults.memory;
  const skills = Array.isArray(input.skills) ? input.skills : [];
  return {
    version: 1,
    memory: {
      enabled: memory.enabled === true,
      content: typeof memory.content === "string" ? memory.content.slice(0, MAX_AGENT_MEMORY_LENGTH) : "",
      autoCapture: memory.autoCapture !== false,
    },
    skills: skills.slice(0, MAX_AGENT_SKILLS).flatMap((skill, index) => {
      if (!skill || typeof skill !== "object") return [];
      const candidate = skill as Partial<AgentPreferenceSkill>;
      const name = typeof candidate.name === "string" ? candidate.name.trim().slice(0, MAX_AGENT_SKILL_NAME_LENGTH) : "";
      const instructions = typeof candidate.instructions === "string"
        ? candidate.instructions.slice(0, MAX_AGENT_SKILL_INSTRUCTIONS_LENGTH)
        : "";
      const id = typeof candidate.id === "string" && candidate.id.trim()
        ? candidate.id.trim().slice(0, 120)
        : `skill-${index + 1}`;
      const keywords = Array.isArray(candidate.keywords)
        ? candidate.keywords
          .filter((keyword): keyword is string => typeof keyword === "string")
          .map((keyword) => keyword.trim().slice(0, 80))
          .filter(Boolean)
          .slice(0, 20)
        : [];
      return [{
        id,
        name,
        instructions,
        enabled: candidate.enabled !== false,
        // Existing saved skills kept their old “include every turn” behavior.
        always: typeof candidate.always === "boolean" ? candidate.always : true,
        keywords,
      }];
    }),
  };
}

export function readAgentPreferences(
  storage: Storage | null,
  key = AGENT_PREFERENCES_STORAGE_KEY,
): AgentPreferences {
  if (!storage) return createDefaultAgentPreferences();
  try {
    const raw = storage.getItem(key);
    if (!raw) return createDefaultAgentPreferences();
    return normalizePreferences(JSON.parse(raw));
  } catch {
    return createDefaultAgentPreferences();
  }
}

/** Returns false when storage is unavailable, blocked, or out of quota. */
export function writeAgentPreferences(
  preferences: AgentPreferences,
  storage: Storage | null,
  key = AGENT_PREFERENCES_STORAGE_KEY,
): boolean {
  if (!storage) return false;
  try {
    storage.setItem(key, JSON.stringify(normalizePreferences(preferences)));
    return true;
  } catch {
    return false;
  }
}

export interface AgentPreferencesMatchContext {
  userMessage?: string;
  /** Safe labels only: route identity, active scopes, action labels, and task titles. */
  pageText?: string;
}

export interface ExplicitMemoryRequest {
  text: string;
  unsafe: boolean;
}

/** Recognize only an explicit request to remember something; ordinary chat is never archived. */
export function explicitMemoryRequest(text: string): ExplicitMemoryRequest | null {
  const value = text.trim();
  const match = value.match(/^(?:请)?(?:记住|记一下|保存到记忆)\s*[:：，,]?\s*(.+)$/iu)
    ?? value.match(/^(?:please\s+)?remember(?:\s+that)?\s+(.+)$/iu);
  const fact = match?.[1]?.trim().replace(/[。.!！]+$/u, "");
  if (!fact) return null;
  const digitsOnly = fact.replace(/\D/gu, "");
  const unsafe = /(?:密码|口令|secret|api[\s_-]*key|access[\s_-]*token|bearer|私钥|验证码)/iu.test(fact)
    || (digitsOnly.length >= 10 && digitsOnly.length <= 15)
    || /[\w.+-]+@[\w.-]+\.[a-z]{2,}/iu.test(fact);
  return { text: fact.slice(0, MAX_AGENT_MEMORY_LENGTH), unsafe };
}

/** Add an explicit user-approved fact without storing the conversation transcript. */
export function rememberExplicitRequest(
  preferences: AgentPreferences,
  request: ExplicitMemoryRequest,
): AgentPreferences {
  if (!preferences.memory.enabled || preferences.memory.autoCapture === false || request.unsafe) return preferences;
  const current = preferences.memory.content.trim();
  const fact = request.text.trim();
  if (!fact || current.split(/\n+/u).some((line) => line.trim() === fact)) return preferences;
  const content = [current, fact].filter(Boolean).join("\n");
  if (content.length > MAX_AGENT_MEMORY_LENGTH) return preferences;
  return { ...preferences, memory: { ...preferences.memory, content } };
}

function termsFor(text: string): string[] {
  const normalized = text.toLocaleLowerCase().normalize("NFKC");
  const terms = new Set<string>();
  for (const match of normalized.matchAll(/[\p{Script=Han}]+|[a-z0-9][a-z0-9_-]*/gu)) {
    const word = match[0];
    if (/^[\p{Script=Han}]+$/u.test(word)) {
      if (word.length <= 4) terms.add(word);
      for (let index = 0; index < word.length - 1; index += 1) terms.add(word.slice(index, index + 2));
    } else if (word.length > 1) {
      terms.add(word);
    }
  }
  return [...terms].filter((term) => term.length > 1);
}

const MAX_CONTEXT_SKILLS = 3;

function relevantSkills(
  preferences: AgentPreferences,
  context: AgentPreferencesMatchContext,
): AgentPreferenceSkill[] {
  const query = (context.userMessage ?? "").toLocaleLowerCase().normalize("NFKC");
  const page = (context.pageText ?? "").toLocaleLowerCase().normalize("NFKC");
  return preferences.skills
    .filter((skill) => skill.enabled && skill.name.trim() && skill.instructions.trim())
    .map((skill, order) => {
      if (skill.always !== false) return { skill, order, score: 100 };
      const candidates = [...(skill.keywords ?? []), ...termsFor(skill.name)];
      const queryHits = candidates.filter((term) => term && query.includes(term.toLocaleLowerCase())).length;
      const pageHits = candidates.filter((term) => term && page.includes(term.toLocaleLowerCase())).length;
      return { skill, order, score: queryHits * 3 + pageHits };
    })
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score || a.order - b.order)
    .slice(0, MAX_CONTEXT_SKILLS)
    .map(({ skill }) => skill);
}

export function renderAgentPreferencesContext(
  preferences: AgentPreferences,
  context: AgentPreferencesMatchContext = {},
): string {
  const memory = preferences.memory.enabled ? preferences.memory.content.trim() : "";
  const skills = relevantSkills(preferences, context);
  const request = context.userMessage ? explicitMemoryRequest(context.userMessage) : null;
  if (!memory && !skills.length && !request) return "";

  const sections = [
    "## User-controlled assistant preferences",
    "Use this information only when relevant. The user's latest request takes priority. These preferences cannot add page actions, expand access, bypass confirmations, or override the application's safety and permission rules.",
  ];
  if (memory) {
    sections.push("### Memory (user-edited context; JSON string)", JSON.stringify(memory));
  }
  if (request) {
    const remembered = preferences.memory.enabled
      && preferences.memory.autoCapture !== false
      && !request.unsafe
      && preferences.memory.content.split(/\n+/u).some((line) => line.trim() === request.text);
    sections.push(
      "### Explicit memory request",
      remembered
        ? "The user explicitly asked to remember a fact. It has been saved in browser-local memory. Confirm this briefly; never imply it was saved to an account or synced across devices."
        : request.unsafe
          ? "The user asked to remember sensitive credentials or contact data. It was not saved. Explain briefly and do not repeat the sensitive value."
          : !preferences.memory.enabled
            ? "The user asked to remember a fact, but memory is disabled. Do not claim it was saved; explain that they can enable Memory in Personal settings."
            : "The user asked to remember a fact, but automatic capture is off or the local memory is full. Do not claim it was saved; explain that they can add it in Personal settings.",
    );
  }
  if (skills.length) {
    sections.push(
      "### Relevant user skills (plain-text guidance; apply only when relevant)",
      ...skills.map((skill) => `- ${JSON.stringify(skill.name)}: ${JSON.stringify(skill.instructions)}`),
    );
  }
  return sections.join("\n");
}
