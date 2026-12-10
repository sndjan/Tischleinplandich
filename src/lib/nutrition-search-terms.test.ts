import { describe, expect, it } from "vitest";
import { blsSearchTerms, manualSearchTerms, rankSearchRows } from "./nutrition-search-terms";

describe("blsSearchTerms", () => {
  it("maps everyday recipe words to the BLS wording", () => {
    expect(blsSearchTerms("Spaghetti")).toEqual(["Teigwaren eifrei, roh"]);
    expect(blsSearchTerms("Eier")).toEqual(["Hühnerei roh"]);
    expect(blsSearchTerms("Ei")).toEqual(["Hühnerei roh"]);
    expect(blsSearchTerms("Möhren")).toEqual(["Karotte/Möhre, roh"]);
    expect(blsSearchTerms("Mehl")).toEqual(["Weizen Mehl, Type 405"]);
  });

  it("ignores case and extra spaces", () => {
    expect(blsSearchTerms("  rote   Linsen ")).toEqual(["Linse rot reif"]);
  });

  it("returns nothing for unknown or partial names", () => {
    expect(blsSearchTerms("Drachenfrucht")).toEqual([]);
    expect(blsSearchTerms("Eierlikör")).toEqual([]);
    expect(blsSearchTerms("")).toEqual([]);
  });
});

describe("blsSearchTerms for less common ingredients", () => {
  it("offers dry and fresh Spätzle", () => {
    expect(blsSearchTerms("Spätzle")).toEqual(["Eierteigwaren roh", "Eier-Frischteigwaren roh"]);
  });

  it("knows the BLS names of celery sticks, ginger and miso", () => {
    expect(blsSearchTerms("Staudensellerie")).toEqual(["Bleichsellerie roh"]);
    expect(blsSearchTerms("Ingwer")).toEqual(["Ingwer/Ingwerwurzel, roh"]);
    expect(blsSearchTerms("helle Misopaste")).toEqual(["Miso/Sojabohnenpaste"]);
  });
});

describe("manual search", () => {
  it("adds the BLS wording as a boosted term", () => {
    expect(manualSearchTerms(" Kichererbsen ")).toEqual([
      { term: "Kichererbsen", boost: 0 },
      { term: "Kichererbse reif", boost: 1 },
    ]);
    expect(manualSearchTerms("Hefeflocken")).toEqual([{ term: "Hefeflocken", boost: 0 }]);
  });

  it("puts basic foods ahead of dishes and keeps the best score per food", () => {
    // Real scores for "Kichererbsen" from the search function (migration 033).
    const rows = [
      { term_index: 0, code: "X574212", name: "Kichererbsen gekocht (mit Fett und Salz)", score: 2.87 },
      { term_index: 0, code: "X4A8030", name: "Kichererbsen-Eintopf", score: 2.63 },
      { term_index: 0, code: "H720400", name: "Kichererbsenmehl", score: 2.4 },
      { term_index: 0, code: "G770400", name: "Kichererbse reif", score: 2.02 },
      { term_index: 0, code: "H720902", name: "Kichererbse reif, Konserve, abgetropft", score: 1.95 },
      { term_index: 1, code: "G770400", name: "Kichererbse reif", score: 2.9 },
      { term_index: 1, code: "H720902", name: "Kichererbse reif, Konserve, abgetropft", score: 2.6 },
    ];
    const ranked = rankSearchRows(rows, [0, 1], 4).map((row) => row.name);
    expect(ranked).toEqual([
      "Kichererbse reif",
      "Kichererbse reif, Konserve, abgetropft",
      "Kichererbsenmehl",
      "Kichererbsen gekocht (mit Fett und Salz)",
    ]);
  });
});
