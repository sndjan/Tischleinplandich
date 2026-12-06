-- Nutrient values per 100 g from the German nutrient database (Bundeslebensmittelschlüssel,
-- BLS 4.0, Max Rubner-Institut), so recipe calories are computed from real data instead of
-- AI estimates. The rows come from supabase/data/bls_4_0_foods.sql (see README).
CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA extensions;

CREATE TABLE IF NOT EXISTS public.nutrition_foods (
  -- BLS code, e.g. "G480100".
  code TEXT PRIMARY KEY CHECK (char_length(code) BETWEEN 1 AND 16),
  name TEXT NOT NULL CHECK (char_length(name) BETWEEN 1 AND 200),
  name_en TEXT,
  -- All per 100 g edible portion; null where the BLS has no value.
  kcal NUMERIC NOT NULL,
  protein NUMERIC,
  fat NUMERIC,
  carbs NUMERIC,
  fiber NUMERIC,
  sugar NUMERIC,
  saturated_fat NUMERIC,
  salt NUMERIC
);

CREATE INDEX IF NOT EXISTS idx_nutrition_foods_name_trgm
  ON public.nutrition_foods USING gin (lower(name) extensions.gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_nutrition_foods_name_fts
  ON public.nutrition_foods USING gin (to_tsvector('german'::regconfig, name));

ALTER TABLE public.nutrition_foods ENABLE ROW LEVEL SECURITY;

-- Reference data: every signed-in user may read it. Nobody writes it through the
-- API; the import runs in the SQL editor.
DROP POLICY IF EXISTS "Signed-in users can read nutrition_foods" ON public.nutrition_foods;
CREATE POLICY "Signed-in users can read nutrition_foods"
  ON public.nutrition_foods FOR SELECT TO authenticated
  USING (true);

-- Candidates for several search terms at once (one per recipe ingredient, or one
-- typed by the user). Ranked by word similarity, with a bonus when all words match
-- after German stemming ("Linse" finds "Linsen"). Runs with the caller's rights.
CREATE OR REPLACE FUNCTION public.search_nutrition_foods(terms TEXT[], per_term INTEGER DEFAULT 8)
RETURNS TABLE (
  term_index INTEGER,
  code TEXT,
  name TEXT,
  kcal NUMERIC,
  protein NUMERIC,
  fat NUMERIC,
  carbs NUMERIC,
  score REAL
)
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
  SELECT t.idx::INTEGER - 1, f.code, f.name, f.kcal, f.protein, f.fat, f.carbs, f.score
  FROM unnest(terms[1:40]) WITH ORDINALITY AS t(term, idx)
  CROSS JOIN LATERAL (
    SELECT
      food.code, food.name, food.kcal, food.protein, food.fat, food.carbs,
      (
        extensions.word_similarity(lower(t.term), lower(food.name))
        + CASE
            WHEN to_tsvector('german'::regconfig, food.name) @@ plainto_tsquery('german'::regconfig, t.term)
            THEN 0.6 ELSE 0
          END
      )::REAL AS score
    FROM public.nutrition_foods food
    WHERE char_length(trim(t.term)) >= 2
      AND (
        extensions.word_similarity(lower(t.term), lower(food.name)) >= 0.35
        OR to_tsvector('german'::regconfig, food.name) @@ plainto_tsquery('german'::regconfig, t.term)
      )
    ORDER BY score DESC, char_length(food.name)
    LIMIT LEAST(GREATEST(per_term, 1), 20)
  ) f;
$$;

REVOKE ALL ON FUNCTION public.search_nutrition_foods(TEXT[], INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.search_nutrition_foods(TEXT[], INTEGER) TO authenticated;

-- Announce it in "Was ist neu?" (skipped if migration 013 hasn't run).
DO $$
BEGIN
  IF to_regclass('public.changelog') IS NOT NULL THEN
    INSERT INTO public.changelog (title, description)
    SELECT entry.title, entry.description
    FROM (VALUES
      ('Kalorien aus der Nährwert-Datenbank',
       'Neue Rezepte rechnen ihre Kalorien jetzt mit den Werten aus dem Bundeslebensmittelschlüssel. Ein grüner Haken zeigt, welche Zutat aus der Datenbank kommt, „KI“ markiert Schätzungen. Direkt nach dem Import kannst du die geschätzten Zutaten kurz prüfen, und mit einem Tipp auf eine Zutat änderst du Zuordnung oder Gramm.')
    ) AS entry(title, description)
    WHERE NOT EXISTS (SELECT 1 FROM public.changelog WHERE changelog.title = entry.title);
  END IF;
END;
$$;
