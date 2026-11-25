import { useEffect, useRef, useState } from "react";
import { type AgentPreferences, type AgentPreferenceSkill } from "@plingjs/agent";
import type { PlingUiController } from "@plingjs/ui";

interface AgentPreferencesPanelProps {
  preferences: AgentPreferences;
  storageSupported: boolean;
  running: boolean;
  saveStatus: "saving" | "saved" | "error" | null;
  ui: PlingUiController;
  onDraftChange(preferences: AgentPreferences): void;
}

function clone(value: AgentPreferences): AgentPreferences {
  return {
    version: 1,
    memory: { ...value.memory },
    skills: value.skills.map((skill) => ({
      ...skill,
      ...(skill.keywords ? { keywords: [...skill.keywords] } : {}),
    })),
  };
}

function newSkill(): AgentPreferenceSkill {
  let id: string;
  try {
    id = globalThis.crypto?.randomUUID?.() ?? `skill-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  } catch {
    id = `skill-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  }
  return { id, name: "", instructions: "", enabled: true, always: false, keywords: [] };
}

export function AgentPreferencesPanel({
  preferences,
  storageSupported,
  running,
  saveStatus,
  ui,
  onDraftChange,
}: AgentPreferencesPanelProps) {
  const t = ui.t;
  const [draft, setDraft] = useState(() => clone(preferences));
  const [undoMemory, setUndoMemory] = useState<AgentPreferences["memory"] | null>(null);
  const undoTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const initialized = useRef(false);

  useEffect(() => {
    if (JSON.stringify(preferences) !== JSON.stringify(draft)) setDraft(clone(preferences));
  }, [preferences]);
  useEffect(() => {
    if (!initialized.current) {
      initialized.current = true;
      return;
    }
    onDraftChange(clone(draft));
  }, [draft, onDraftChange]);
  useEffect(() => () => {
    if (undoTimer.current) clearTimeout(undoTimer.current);
  }, []);

  function patchSkill(id: string, patch: Partial<AgentPreferenceSkill>): void {
    setDraft((current) => ({
      ...current,
      skills: current.skills.map((skill) => skill.id === id ? { ...skill, ...patch } : skill),
    }));
  }

  function clearMemory(): void {
    setUndoMemory({ ...draft.memory });
    if (undoTimer.current) clearTimeout(undoTimer.current);
    undoTimer.current = setTimeout(() => setUndoMemory(null), 8_000);
    setDraft((current) => ({
      ...current,
      memory: { ...current.memory, enabled: false, content: "" },
    }));
  }

  function undoClearMemory(): void {
    if (!undoMemory) return;
    setDraft((current) => ({ ...current, memory: undoMemory }));
    setUndoMemory(null);
    if (undoTimer.current) clearTimeout(undoTimer.current);
  }

  const statusText = saveStatus === "saving"
    ? t("preferences.saving")
    : saveStatus === "saved"
      ? t("preferences.saved")
      : saveStatus === "error"
        ? t("preferences.saveFailed")
        : t("preferences.storageNote");

  return (
    <section className="pling-preferences" data-testid="pling-agent-preferences">
      <header className="pling-preferences__intro">
        <h2>{t("preferences.title")}</h2>
        <p>{t("preferences.description")}</p>
      </header>

      <div className="pling-preferences__status" role={saveStatus === "error" ? "alert" : "status"}>
        <span className={saveStatus === "error" ? "pling-preferences__error" : saveStatus === "saved" ? "pling-preferences__saved" : "pling-preferences__note"}>
          {statusText}
        </span>
        {undoMemory ? (
          <button type="button" className="pling-preferences__text-button" data-testid="pling-memory-undo" onClick={undoClearMemory}>
            {t("preferences.undo")}
          </button>
        ) : null}
      </div>

      {!storageSupported ? (
        <p className="pling-preferences__notice" role="status">{t("preferences.storageUnavailable")}</p>
      ) : null}

      <fieldset disabled={!storageSupported || running}>
        <section className="pling-preferences__section">
          <header className="pling-preferences__section-head">
            <div>
              <h3>{t("preferences.memory.title")}</h3>
              <p>{t("preferences.memory.hint")}</p>
            </div>
            <label className="pling-preferences__toggle">
              <input
                type="checkbox"
                data-testid="pling-memory-enabled"
                checked={draft.memory.enabled}
                onChange={(event) => {
                  const enabled = event.currentTarget.checked;
                  setDraft((current) => ({
                    ...current,
                    memory: { ...current.memory, enabled },
                  }));
                }}
              />
              <span>{t("preferences.memory.enabled")}</span>
            </label>
          </header>
          <textarea
            value={draft.memory.content}
            maxLength={2_000}
            rows={4}
            data-testid="pling-memory-content"
            placeholder={t("preferences.memory.placeholder")}
            onChange={(event) => {
              const content = event.currentTarget.value;
              setDraft((current) => ({
                ...current,
                memory: { ...current.memory, content },
              }));
            }}
          />
          <div className="pling-preferences__meta">
            <span>{draft.memory.content.length} / 2000</span>
            <button type="button" className="pling-preferences__text-button" onClick={clearMemory}>
              {t("preferences.memory.clear")}
            </button>
          </div>
          <label className="pling-preferences__toggle pling-preferences__memory-auto">
            <input
              type="checkbox"
              checked={draft.memory.autoCapture !== false}
              onChange={(event) => {
                const autoCapture = event.currentTarget.checked;
                setDraft((current) => ({
                  ...current,
                  memory: { ...current.memory, autoCapture },
                }));
              }}
            />
            <span>{t("preferences.memory.autoCapture")}</span>
          </label>
        </section>

        <section className="pling-preferences__section">
          <header className="pling-preferences__section-head">
            <div>
              <h3>{t("preferences.skills.title")}</h3>
              <p>{t("preferences.skills.hint")}</p>
            </div>
            <button
              type="button"
              className="pling-preferences__secondary"
              disabled={draft.skills.length >= 8}
              onClick={() => setDraft((current) => ({ ...current, skills: [...current.skills, newSkill()] }))}
            >
              {t("preferences.skills.add")}
            </button>
          </header>

          {!draft.skills.length ? <p className="pling-preferences__empty">{t("preferences.skills.empty")}</p> : null}
          {draft.skills.map((skill) => (
            <article key={skill.id} className="pling-preferences__skill">
              <div className="pling-preferences__skill-head">
                <label className="pling-preferences__toggle">
                  <input
                    type="checkbox"
                    checked={skill.enabled}
                    onChange={(event) => {
                      const enabled = event.currentTarget.checked;
                      patchSkill(skill.id, { enabled });
                    }}
                  />
                  <span>{t("preferences.skills.enabled")}</span>
                </label>
                <button
                  type="button"
                  className="pling-preferences__text-button is-danger"
                  aria-label={t("preferences.skills.remove")}
                  onClick={() => setDraft((current) => ({
                    ...current,
                    skills: current.skills.filter((item) => item.id !== skill.id),
                  }))}
                >
                  {t("preferences.skills.remove")}
                </button>
              </div>
              <label className="pling-preferences__field">
                <span>{t("preferences.skills.name")}</span>
                <input
                  type="text"
                  maxLength={80}
                  value={skill.name}
                  placeholder={t("preferences.skills.namePlaceholder")}
                  onChange={(event) => patchSkill(skill.id, { name: event.currentTarget.value })}
                />
              </label>
              <label className="pling-preferences__field">
                <span>{t("preferences.skills.instructions")}</span>
                <textarea
                  maxLength={2_000}
                  rows={4}
                  value={skill.instructions}
                  placeholder={t("preferences.skills.instructionsPlaceholder")}
                  onChange={(event) => patchSkill(skill.id, { instructions: event.currentTarget.value })}
                />
              </label>
              <label className="pling-preferences__toggle">
                <input
                  type="checkbox"
                  checked={skill.always === true}
                  onChange={(event) => {
                    const always = event.currentTarget.checked;
                    patchSkill(skill.id, { always });
                  }}
                />
                <span>{t("preferences.skills.always")}</span>
              </label>
              {skill.always !== true ? (
                <label className="pling-preferences__field">
                  <span>{t("preferences.skills.keywords")}</span>
                  <input
                    type="text"
                    value={(skill.keywords ?? []).join(", ")}
                    placeholder={t("preferences.skills.keywordsPlaceholder")}
                    onChange={(event) => {
                      const keywords = event.currentTarget.value.split(/[,，、\n]/u).map((term) => term.trim()).filter(Boolean);
                      patchSkill(skill.id, { keywords });
                    }}
                  />
                </label>
              ) : null}
            </article>
          ))}
        </section>
      </fieldset>
    </section>
  );
}
