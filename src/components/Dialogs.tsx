"use client";

import { useState, type FormEvent } from "react";
import { deleteBrief, navigate, renameBrief, resolveModel, toast, updateSettings, useSettings, useStatus } from "@/lib/store";
import type { Brief, BriefLength, Tone } from "@/lib/types";
import { engineSummary } from "./EngineBadge";
import { Badge, Button, Kbd, Modal, Segmented } from "./ui";

export function RenameDialog({ brief, onClose }: { brief: Brief; onClose: () => void }) {
  const [title, setTitle] = useState(brief.title);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!title.trim()) return;
    renameBrief(brief.id, title);
    toast("Brief renamed", "success");
    onClose();
  };
  return (
    <Modal
      title="Rename brief"
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form="rename-form" disabled={!title.trim()}>
            Save
          </Button>
        </>
      }
    >
      <form id="rename-form" onSubmit={submit}>
        <label htmlFor="rename-input" className="text-sm text-muted">
          Title
        </label>
        <input
          id="rename-input"
          autoFocus
          value={title}
          maxLength={120}
          onChange={(event) => setTitle(event.target.value)}
          onFocus={(event) => event.target.select()}
          className="mt-1.5 h-10 w-full rounded-lg border border-line-strong bg-ink px-3 text-sm outline-none focus:border-accent"
        />
      </form>
    </Modal>
  );
}

export function DeleteDialog({ brief, onClose, currentBriefId }: { brief: Brief; onClose: () => void; currentBriefId: string | null }) {
  return (
    <Modal
      title="Delete this brief?"
      description={`"${brief.title}" and its ${brief.versions.length} version${brief.versions.length === 1 ? "" : "s"} will be removed from this browser.`}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} autoFocus>
            Keep it
          </Button>
          <Button
            variant="danger"
            icon="trash"
            onClick={() => {
              deleteBrief(brief.id);
              onClose();
              if (currentBriefId === brief.id) navigate({ name: "history" });
            }}
          >
            Delete brief
          </Button>
        </>
      }
    >
      <p className="text-sm text-muted">You can undo right after deleting. After that it is gone for good.</p>
    </Modal>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="border-b border-line py-4 first:pt-0 last:border-0 last:pb-0">
      <p className="text-sm font-medium">{label}</p>
      {hint && <p className="mb-2.5 mt-0.5 text-xs leading-relaxed text-muted">{hint}</p>}
      {children}
    </div>
  );
}

export function SettingsDialog({ onClose }: { onClose: () => void }) {
  const settings = useSettings();
  const status = useStatus();
  const engine = engineSummary(status, settings);
  const liveAvailable = status.state === "live";
  const models = status.state === "checking" ? [] : status.models;
  const current = liveAvailable ? resolveModel(settings, status) : settings.model;
  const isCustom = Boolean(current) && !models.some((m) => m.id === current);

  return (
    <Modal wide title="Settings" description="Applied to the next brief or update you generate. Saved in this browser." onClose={onClose} footer={<Button variant="primary" onClick={onClose}>Done</Button>}>
      <Field label="Engine" hint={engine.detail}>
        <div className="flex flex-wrap items-center gap-2">
          <Segmented
            label="Engine"
            value={settings.engine}
            onChange={(engineChoice) => updateSettings({ engine: engineChoice })}
            options={[
              { value: "auto", label: liveAvailable ? "Fireworks (live)" : "Auto" },
              { value: "demo", label: "Local demo" },
            ]}
          />
          <Badge tone={engine.live ? "accent" : "neutral"}>{engine.live ? "Live calls enabled" : "No model calls"}</Badge>
        </div>
      </Field>

      <Field label="Fireworks model" hint={liveAvailable ? "Used for every pass. Ultra-fast routers give the lowest time to first token." : "Only used in live mode. The server needs FIREWORKS_API_KEY for this to take effect."}>
        <div className="space-y-2">
          <label htmlFor="model-select" className="sr-only">
            Model
          </label>
          <select
            id="model-select"
            disabled={!liveAvailable}
            value={isCustom ? "__custom" : current || models[0]?.id || ""}
            onChange={(event) => updateSettings({ model: event.target.value === "__custom" ? "accounts/fireworks/models/" : event.target.value })}
            className="h-10 w-full rounded-lg border border-line-strong bg-ink px-3 text-sm outline-none focus:border-accent disabled:opacity-50"
          >
            {models.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}
              </option>
            ))}
            <option value="__custom">Custom model id…</option>
          </select>
          {isCustom && liveAvailable && (
            <>
              <label htmlFor="model-custom" className="sr-only">
                Custom model id
              </label>
              <input
                id="model-custom"
                value={settings.model}
                onChange={(event) => updateSettings({ model: event.target.value })}
                placeholder="accounts/fireworks/models/…"
                spellCheck={false}
                className="h-10 w-full rounded-lg border border-line-strong bg-ink px-3 font-mono text-xs outline-none focus:border-accent"
              />
            </>
          )}
          <p className="wrap-anywhere text-xs text-faint">{models.find((m) => m.id === current)?.note ?? (liveAvailable ? "Any model id your Fireworks account can call." : "")}</p>
        </div>
      </Field>

      <Field label={`Temperature · ${settings.temperature.toFixed(1)}`} hint="Lower is more literal and repeatable. Applies to Fireworks calls; the local demo engine is always deterministic.">
        <label htmlFor="temperature" className="sr-only">
          Temperature
        </label>
        <input
          id="temperature"
          type="range"
          min={0}
          max={1}
          step={0.1}
          value={settings.temperature}
          onChange={(event) => updateSettings({ temperature: Number(event.target.value) })}
          className="w-full accent-[var(--color-accent)]"
        />
        <div className="flex justify-between text-[11px] text-faint">
          <span>0 · precise</span>
          <span>1 · looser</span>
        </div>
      </Field>

      <Field label="Brief length" hint="Controls how many items each section keeps and how long the TL;DR is.">
        <Segmented<BriefLength>
          label="Brief length"
          value={settings.length}
          onChange={(length) => updateSettings({ length })}
          options={[
            { value: "short", label: "Short" },
            { value: "standard", label: "Standard" },
            { value: "detailed", label: "Detailed" },
          ]}
        />
      </Field>

      <Field label="Tone" hint="Shapes the TL;DR and the follow-up message draft.">
        <Segmented<Tone>
          label="Tone"
          value={settings.tone}
          onChange={(tone) => updateSettings({ tone })}
          options={[
            { value: "crisp", label: "Crisp" },
            { value: "executive", label: "Executive" },
            { value: "friendly", label: "Friendly" },
          ]}
        />
      </Field>
    </Modal>
  );
}

const SHORTCUTS: Array<{ group: string; items: Array<{ keys: string[]; label: string }> }> = [
  {
    group: "Anywhere",
    items: [
      { keys: ["N"], label: "New brief" },
      { keys: ["D"], label: "Run the demo" },
      { keys: ["H"], label: "Open history" },
      { keys: [","], label: "Settings" },
      { keys: ["?"], label: "This help" },
      { keys: ["Esc"], label: "Close dialogs" },
    ],
  },
  {
    group: "Workspace",
    items: [{ keys: ["Ctrl", "Enter"], label: "Generate brief (⌘ Enter on Mac)" }],
  },
  {
    group: "Brief",
    items: [
      { keys: ["U"], label: "Write a follow-up update" },
      { keys: ["Ctrl", "Enter"], label: "Update the brief (from the update box)" },
      { keys: ["V"], label: "Show or hide changes" },
      { keys: ["["], label: "Previous version" },
      { keys: ["]"], label: "Next version" },
      { keys: ["C"], label: "Copy as Markdown" },
    ],
  },
  { group: "History", items: [{ keys: ["/"], label: "Search briefs" }] },
];

export function ShortcutsDialog({ onClose }: { onClose: () => void }) {
  return (
    <Modal wide title="Keyboard shortcuts" onClose={onClose}>
      <div className="grid gap-6 sm:grid-cols-2">
        {SHORTCUTS.map((group) => (
          <section key={group.group} aria-label={group.group}>
            <h3 className="mb-2 text-[11px] font-medium uppercase tracking-wider text-faint">{group.group}</h3>
            <dl className="space-y-1.5">
              {group.items.map((item) => (
                <div key={item.label} className="flex items-center justify-between gap-4 text-sm">
                  <dt className="text-muted">{item.label}</dt>
                  <dd className="flex shrink-0 gap-1">
                    {item.keys.map((k) => (
                      <Kbd key={k}>{k}</Kbd>
                    ))}
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
    </Modal>
  );
}
