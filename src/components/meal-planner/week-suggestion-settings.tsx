"use client";

import { useState } from "react";
import { Check } from "lucide-react";
import {
  AUTO_PLAN_FOCUS_LABELS,
  AUTO_PLAN_FOCUSES,
  AUTO_PLAN_MEALS,
  DEFAULT_AUTO_PLAN_SETTINGS,
  MAX_MINUTES_OPTIONS,
  type AutoPlanFocus,
  type AutoPlanSettings,
} from "@/lib/auto-plan";
import { MEAL_TYPE_LABELS } from "@/lib/meal-labels";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { Switch } from "@/components/ui/controls";
import { cn } from "@/lib/utils";
import { WEEK_DAYS } from "./add-meal-screen";
import { useScreenStack } from "./screen-stack";

const FOCUS_NOTES: Record<AutoPlanFocus, string> = {
  variety: "Lange nicht Gekochtes zuerst, nichts Ähnliches hintereinander",
  goals: "Möglichst nah an deinen Kalorien und deinem Protein",
  shopping: "Gerichte, die sich frische Zutaten teilen",
};

/** What "Woche vorschlagen" should plan. Takes effect with the button, not with every tap. */
export function WeekSuggestionSettings({
  settings,
  hasGoals,
  onApply,
  onClose,
}: {
  settings: AutoPlanSettings;
  hasGoals: boolean;
  onApply: (settings: AutoPlanSettings) => void;
  onClose: () => void;
}) {
  const { openScreen } = useScreenStack();
  const [draft, setDraft] = useState(settings);
  const change = (patch: Partial<AutoPlanSettings>) => setDraft((current) => ({ ...current, ...patch }));

  // At least one meal and one day stay selected, in their usual order.
  const toggle = <T,>(all: readonly T[], selected: T[], value: T): T[] => {
    const next = all.filter((entry) => (entry === value ? !selected.includes(entry) : selected.includes(entry)));
    return next.length > 0 ? next : selected;
  };

  return (
    <BottomSheet
      title="Was soll geplant werden?"
      description="Schon geplante Mahlzeiten bleiben immer, wie sie sind."
      onClose={onClose}
    >
      <div className="space-y-5">
        <div className="space-y-2">
          <p id="auto-plan-focus" className="text-[13px] font-bold text-brand-ink">Worauf achten?</p>
          <div role="radiogroup" aria-labelledby="auto-plan-focus" className="space-y-2">
            {AUTO_PLAN_FOCUSES.map((focus) => {
              const selected = draft.focus === focus;
              return (
                <button
                  key={focus}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => change({ focus })}
                  className={cn(
                    "flex min-h-14 w-full touch-manipulation items-center justify-between gap-3 rounded-2xl px-3.5 py-2 text-left transition-all active:scale-[0.98]",
                    selected ? "bg-brand-accent-bg ring-2 ring-brand-accent-dark" : "ring-1 ring-brand-card-border",
                  )}
                >
                  <span>
                    <span className="block text-[15px] font-bold text-brand-ink">{AUTO_PLAN_FOCUS_LABELS[focus]}</span>
                    <span className="block text-[13px] text-brand-secondary">{FOCUS_NOTES[focus]}</span>
                  </span>
                  {selected && <Check className="size-5 shrink-0 text-brand-accent-dark" strokeWidth={3} />}
                </button>
              );
            })}
          </div>
          {draft.focus === "goals" && !hasGoals && (
            <p className="rounded-2xl bg-[#fdf0d5] p-3.5 text-[13px] leading-relaxed text-[#7a4f0e]">
              Du hast gerade kein Ziel für Kalorien oder Protein.{" "}
              <button
                type="button"
                onClick={() => openScreen({ kind: "nutrition-targets" })}
                className="font-bold underline underline-offset-2"
              >
                Tagesziele festlegen
              </button>
            </p>
          )}
        </div>

        <ChipGroup label="Mahlzeiten">
          {AUTO_PLAN_MEALS.map((meal) => (
            <Chip
              key={meal}
              selected={draft.meals.includes(meal)}
              onClick={() => change({ meals: toggle(AUTO_PLAN_MEALS, draft.meals, meal) })}
            >
              {MEAL_TYPE_LABELS[meal]}
            </Chip>
          ))}
        </ChipGroup>

        <ChipGroup label="Tage">
          {DEFAULT_AUTO_PLAN_SETTINGS.days.map((day) => (
            <Chip
              key={day}
              label={WEEK_DAYS[day]}
              selected={draft.days.includes(day)}
              onClick={() => change({ days: toggle(DEFAULT_AUTO_PLAN_SETTINGS.days, draft.days, day) })}
            >
              {WEEK_DAYS[day].slice(0, 2)}
            </Chip>
          ))}
        </ChipGroup>

        <ChipGroup label="Kochzeit Montag bis Freitag">
          {MAX_MINUTES_OPTIONS.map((minutes) => (
            <Chip
              key={minutes ?? "any"}
              selected={draft.maxMinutes === minutes}
              onClick={() => change({ maxMinutes: minutes })}
            >
              {minutes === null ? "Egal" : `${minutes} Min.`}
            </Chip>
          ))}
        </ChipGroup>

        <div className="divide-y divide-brand-divider">
          <SwitchRow
            label="Reste am nächsten Mittag"
            note="Abends doppelt kochen, höchstens dreimal pro Woche"
            checked={draft.leftovers}
            onChange={(leftovers) => change({ leftovers })}
          />
          <SwitchRow
            label="Lücken aus Entdecken füllen"
            note="Wenn deine Rezepte nicht reichen. Übernommene Gerichte landen in deinen Rezepten."
            checked={draft.discover}
            onChange={(discover) => change({ discover })}
          />
        </div>

        <button
          type="button"
          onClick={() => onApply(draft)}
          className="h-[52px] w-full rounded-[14px] bg-brand-accent-dark text-base font-bold text-white transition-transform active:scale-[0.98]"
        >
          Neu vorschlagen
        </button>
      </div>
    </BottomSheet>
  );
}

function ChipGroup({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div role="group" aria-label={label} className="space-y-2">
      <p className="text-[13px] font-bold text-brand-ink">{label}</p>
      <div className="flex gap-1.5">{children}</div>
    </div>
  );
}

function Chip({
  selected,
  onClick,
  label,
  children,
}: {
  selected: boolean;
  onClick: () => void;
  // Spoken instead of the shortened text.
  label?: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      aria-label={label}
      onClick={onClick}
      className={cn(
        "h-11 min-w-0 flex-1 touch-manipulation rounded-full px-1 text-[13px] font-bold transition-all active:scale-95",
        selected ? "bg-brand-accent-dark text-white" : "bg-brand-chip-neutral text-brand-ink",
      )}
    >
      {children}
    </button>
  );
}

function SwitchRow({
  label,
  note,
  checked,
  onChange,
}: {
  label: string;
  note: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <div className="flex min-h-14 items-center justify-between gap-3 py-2">
      <div>
        <p className="text-[15px] font-bold text-brand-ink">{label}</p>
        <p className="text-[13px] text-brand-secondary">{note}</p>
      </div>
      <Switch label={label} checked={checked} onChange={onChange} />
    </div>
  );
}
