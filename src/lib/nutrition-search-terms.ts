// Recipes say "Spaghetti" or "Eier", the BLS says "Teigwaren eifrei, roh" or
// "Hühnerei roh". Plain text search can't bridge that, so common ingredients get
// the BLS wording as an extra search term. Only the raw or dry product is listed,
// because recipe amounts almost always mean that.
const SYNONYMS: Array<[RegExp, string[]]> = [
  [/^(spaghetti|nudeln|pasta|penne|fusilli|farfalle|rigatoni|tagliatelle|linguine|makkaroni|maccheroni|lasagneplatten|orzo)$/, ["Teigwaren eifrei, roh"]],
  [/^(eiernudeln|bandnudeln)$/, ["Eierteigwaren roh"]],
  // Spätzle come dry or fresh from the fridge; both go to the model, which picks by
  // its own estimate.
  [/^(spätzle|knöpfle)$/, ["Eierteigwaren roh", "Eier-Frischteigwaren roh"]],
  [/^(ei|eier|hühnerei|hühnereier)$/, ["Hühnerei roh"]],
  [/^(eigelb|eidotter)$/, ["Hühnerei Eigelb, roh"]],
  [/^(eiweiß|eiklar)$/, ["Hühnerei Eiklar, roh"]],
  [/^(mehl|weizenmehl)$/, ["Weizen Mehl, Type 405"]],
  [/^(vollkornmehl|weizenvollkornmehl)$/, ["Weizen Vollkornmehl"]],
  [/^(dinkelmehl)$/, ["Dinkel Mehl, Type 630"]],
  [/^(sahne|schlagsahne|schlagrahm|rahm)$/, ["Schlagsahne mind. 30 % Fett"]],
  [/^(milch|vollmilch)$/, ["Vollmilch frisch, 3,5 % Fett"]],
  [/^(möhren?|karotten?|mohrrüben?)$/, ["Karotte/Möhre, roh"]],
  [/^(zwiebeln?|gemüsezwiebeln?)$/, ["Speisezwiebel roh"]],
  [/^(rote zwiebeln?)$/, ["Speisezwiebel roh"]],
  [/^(knoblauch|knoblauchzehen?)$/, ["Knoblauch roh"]],
  [/^(kartoffeln?|festkochende kartoffeln|mehligkochende kartoffeln)$/, ["Kartoffel geschält, roh"]],
  [/^(süßkartoffeln?)$/, ["Batate/Süßkartoffel, roh"]],
  [/^(tomaten?|cherrytomaten|kirschtomaten|rispentomaten)$/, ["Tomate roh"]],
  [/^(dosentomaten|stückige tomaten|gehackte tomaten|tomaten aus der dose)$/, ["Tomate Konserve"]],
  [/^(passierte tomaten|tomatenpassata|passata)$/, ["Tomaten passiert/Tomatenpüree"]],
  [/^(paprika|paprikaschoten?|rote paprika)$/, ["Gemüsepaprika rot, roh"]],
  [/^(gelbe paprika)$/, ["Gemüsepaprika gelb, roh"]],
  [/^(grüne paprika)$/, ["Gemüsepaprika grün, roh"]],
  [/^(lauch|porree|lauchzwiebeln?|frühlingszwiebeln?)$/, ["Porree/Lauch, roh"]],
  [/^(gurken?|salatgurken?)$/, ["Gurke roh"]],
  [/^(staudensellerie|stangensellerie|selleriestangen?)$/, ["Bleichsellerie roh"]],
  [/^(ingwer|ingwerwurzel|frischer ingwer)$/, ["Ingwer/Ingwerwurzel, roh"]],
  [/^(hähnchenbrust|hähnchenbrustfilets?|hühnerbrust|hühnchenbrust)$/, ["Hähnchen Brustfilet, roh"]],
  [/^(hähnchenschenkel|hähnchenkeulen?)$/, ["Hähnchen Oberschenkel, mit Haut, roh"]],
  [/^(hackfleisch|gemischtes hackfleisch|hack)$/, ["Rind/Schwein, Hackfleisch gemischt, roh"]],
  [/^(rinderhack|rinderhackfleisch)$/, ["Rind Hackfleisch, roh"]],
  [/^(schweinehack|schweinehackfleisch)$/, ["Schwein Hackfleisch, roh"]],
  [/^(lachs|lachsfilets?)$/, ["Lachs roh"]],
  [/^(reis|basmatireis|jasminreis|langkornreis)$/, ["Reis poliert, roh"]],
  [/^(vollkornreis|naturreis)$/, ["Reis unpoliert, roh"]],
  [/^(linsen|braune linsen|tellerlinsen)$/, ["Linse reif"]],
  [/^(rote linsen)$/, ["Linse rot reif"]],
  [/^(kichererbsen)$/, ["Kichererbse reif"]],
  [/^(haferflocken)$/, ["Hafer Flocken"]],
  [/^(quark|magerquark|speisequark)$/, ["Speisequark Magerstufe", "Speisequark Halbfettstufe, 20 % Fett i. Tr."]],
  [/^(joghurt|naturjoghurt)$/, ["Joghurt mild, mind. 3,5 % Fett"]],
  [/^(parmesan)$/, ["Parmesan mind. 30 % Fett i. Tr."]],
  [/^(mozzarella)$/, ["Mozzarella mind. 45 % Fett i. Tr."]],
  [/^(frischkäse)$/, ["Frischkäsezubereitung Natur, mind. 50 % Fett i. Tr."]],
  [/^(butter)$/, ["Butter mild gesäuert"]],
  [/^(öl|pflanzenöl|rapsöl)$/, ["Rapsöl/Rüböl"]],
  [/^(sojasoße|sojasauce)$/, ["Sojasauce/Sojasoße"]],
  [/^(miso|misopaste|helle misopaste|weiße misopaste)$/, ["Miso/Sojabohnenpaste"]],
  [/^(zucker|weißer zucker)$/, ["Zucker weiß (Raffinadezucker/Weißzucker)"]],
  [/^(zucchini)$/, ["Zucchini roh"]],
  [/^(brokkoli|broccoli)$/, ["Broccoli roh"]],
  [/^(champignons?|pilze)$/, ["Champignon roh"]],
  [/^(spinat|blattspinat|babyspinat)$/, ["Spinat roh"]],
  [/^(äpfel|apfel)$/, ["Apfel roh"]],
  [/^(bananen?)$/, ["Banane roh"]],
  [/^(kokosmilch)$/, ["Kokosmilch/Kokosnussmilch"]],
];

/** BLS wording for a recipe ingredient name, empty when none is known. */
export function blsSearchTerms(name: string): string[] {
  const clean = name.trim().toLowerCase().replace(/\s+/g, " ");
  if (!clean) return [];
  return SYNONYMS.find(([pattern]) => pattern.test(clean))?.[1] ?? [];
}

// BLS codes starting with X or Y are composite dishes ("Kichererbsen-Eintopf").
// Someone searching by hand almost always wants the basic food.
const DISH_PENALTY = 1;
export const dishPenalty = (code: string) => (/^[XY]/.test(code) ? DISH_PENALTY : 0);

/**
 * Search terms for a query typed by the user: the query itself, then the BLS
 * wording for common ingredients, each with a bonus added to its matches.
 */
export function manualSearchTerms(query: string): Array<{ term: string; boost: number }> {
  const term = query.trim();
  return [{ term, boost: 0 }, ...blsSearchTerms(term).map((bls) => ({ term: bls, boost: 1 }))];
}

/**
 * Merges search rows for several terms into one list: best score per food, plus
 * the term's bonus, with dishes moved behind basic foods.
 */
export function rankSearchRows<T extends { term_index: number; code: string; score: number }>(
  rows: T[],
  boosts: number[],
  limit: number,
): T[] {
  const best = new Map<string, { row: T; score: number }>();
  for (const row of rows) {
    const score = Number(row.score) + (boosts[row.term_index] ?? 0) - dishPenalty(row.code);
    const known = best.get(row.code);
    if (!known || score > known.score) best.set(row.code, { row, score });
  }
  return [...best.values()]
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((entry) => entry.row);
}
