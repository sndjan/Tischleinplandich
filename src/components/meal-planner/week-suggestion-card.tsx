"use client";

import { CalendarPlus } from "lucide-react";
import type { PlannedMeal } from "@/types/database";
import { describeSettings, getOpenSlots, type AutoPlanSettings } from "@/lib/auto-plan";
import { getDayIndex } from "@/lib/week";
import { usePlanHistoryQuery } from "@/hooks/use-planner-data";
import { useSelectedWeek } from "@/hooks/use-selected-week";
import { useScreenStack } from "./screen-stack";

/** The current moment in the shown week, or null when that week is still ahead. */
export function getTodayInWeek(isCurrentWeek: boolean) {
  if (!isCurrentWeek) return null;
  const now = new Date();
  return { day: getDayIndex(now), hour: now.getHours() };
}

/**
 * Offers to fill the week's open meals. Gone once nothing is open, and in past weeks.
 */
export function WeekSuggestionCard({
  settings,
  plannedMeals,
  compact = false,
}: {
  settings: AutoPlanSettings;
  plannedMeals: PlannedMeal[];
  // One line, for the day view, where the day itself comes first.
  compact?: boolean;
}) {
  const { openScreen } = useScreenStack();
  const { offset, isCurrentWeek } = useSelectedWeek();
  const openCount = offset < 0 ? 0 : getOpenSlots(settings, plannedMeals, getTodayInWeek(isCurrentWeek)).length;
  // Loaded ahead, so the suggestion is there as soon as the button is tapped.
  usePlanHistoryQuery(openCount > 0);

  if (openCount === 0) return null;

  const title = openCount === 1 ? "Noch 1 Mahlzeit offen" : `Noch ${openCount} Mahlzeiten offen`;
  const open = () => openScreen({ kind: "week-suggestion" });

  if (compact) {
    return (
      <button
        type="button"
        onClick={open}
        className="flex min-h-14 w-full touch-manipulation items-center justify-between gap-3 rounded-[18px] bg-white px-4 py-2.5 text-left ring-1 ring-brand-card-border transition-transform active:scale-[0.98]"
      >
        <span className="min-w-0 text-[13px] text-brand-secondary">{title}</span>
        <span className="flex shrink-0 items-center gap-1.5 text-sm font-bold text-brand-accent-dark">
          <CalendarPlus className="size-4" />
          Woche vorschlagen
        </span>
      </button>
    );
  }

  return (
    <section className="flex flex-col gap-3 rounded-[18px] bg-white p-4 ring-1 ring-brand-card-border sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <h2 className="font-heading text-lg font-extrabold text-brand-ink">{title}</h2>
        <p className="text-[13px] text-brand-secondary">{describeSettings(settings)}</p>
      </div>
      <button
        type="button"
        onClick={open}
        className="flex h-12 shrink-0 touch-manipulation items-center justify-center gap-2 rounded-[14px] bg-brand-accent-dark px-5 text-[15px] font-bold text-white transition-transform active:scale-[0.98]"
      >
        <CalendarPlus className="size-4" />
        Woche vorschlagen
      </button>
    </section>
  );
}
