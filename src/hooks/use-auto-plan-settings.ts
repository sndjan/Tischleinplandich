"use client";

import { useCallback, useEffect, useState } from "react";
import { DEFAULT_AUTO_PLAN_SETTINGS, parseAutoPlanSettings, type AutoPlanSettings } from "@/lib/auto-plan";

const STORAGE_KEY = "weekly-meal-planner:auto-plan-settings";

/** What "Woche vorschlagen" plans, remembered per device. */
export function useAutoPlanSettings() {
  const [settings, setSettings] = useState<AutoPlanSettings>(DEFAULT_AUTO_PLAN_SETTINGS);

  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(STORAGE_KEY);
      if (stored) setSettings(parseAutoPlanSettings(JSON.parse(stored)));
    } catch {
      // Storage unavailable or broken; the defaults work.
    }
  }, []);

  const changeSettings = useCallback((next: AutoPlanSettings) => {
    setSettings(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Storage unavailable; the settings still hold for this session.
    }
  }, []);

  return [settings, changeSettings] as const;
}
