-- Announce "Woche vorschlagen" in "Was ist neu?"
-- (skipped if migration 013 hasn't run).
DO $$
BEGIN
  IF to_regclass('public.changelog') IS NOT NULL THEN
    INSERT INTO public.changelog (title, description)
    SELECT entry.title, entry.description
    FROM (VALUES
      ('Woche vorschlagen lassen',
       'Tippe im Plan auf „Woche vorschlagen“ und alle offenen Mahlzeiten sind gefüllt. Du kannst jedes Gericht tauschen und unter „Anpassen“ wählen, ob Abwechslung, deine Tagesziele oder eine kurze Einkaufsliste zählt.')
    ) AS entry(title, description)
    WHERE NOT EXISTS (SELECT 1 FROM public.changelog WHERE changelog.title = entry.title);
  END IF;
END;
$$;
