-- Better ranking for the nutrient search from migration 032: plain word similarity
-- put dishes like "Gemüsesuppe mit Kartoffeln" ahead of raw "Kartoffel geschält, roh".
-- Now names that start with the term or share its first word win, raw foods get a
-- small bonus, and composite dishes (BLS codes X… and Y…) and long names lose a bit.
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
        + CASE WHEN lower(food.name) LIKE lower(trim(t.term)) || '%' THEN 1.0 ELSE 0 END
        + 0.8 * extensions.similarity(
            lower(split_part(trim(t.term), ' ', 1)),
            lower(split_part(split_part(split_part(food.name, ' ', 1), ',', 1), '/', 1))
          )
        + CASE WHEN food.name ~* '\mroh\M' THEN 0.25 ELSE 0 END
        - CASE WHEN food.code ~ '^[XY]' THEN 0.4 ELSE 0 END
        - char_length(food.name) / 300.0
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
