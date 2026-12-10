import { describe, expect, it } from "vitest";
import { blsSearchTerms } from "./nutrition-search-terms";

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
