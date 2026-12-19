import { describe, expect, it } from "vitest";

import { ARCHIVE_SHELVES, COMMITTEE_KINDS, COMMITTEE_TEMPLATE, committeeLeafBySlug, childrenAt, findLeafChain, leafSeries, leavesUnder, nodeCount, nodeName, shelfLeafBySlug, unfiledSlug, validPath, withUnfiled, leafHref, archiveSeriesBySlug, DEFAULT_FOLDERS, officeName, officeSlug, seriesName } from "@/data/archive-folders";
import { API_FOLDERS, filedRow } from "@/data/archive-folders.fixtures";
import type { DocumentSourcesResponse } from "@/lib/document-sources";

// Each row carries the folder the API files its source under in production.
const row = (source: string, count: number, series?: { bucket: string; count: number }[]) =>
  filedRow({
    source,
    name: { en: `${source} name` },
    publisher: null,
    labelled: true,
    count,
    ...(series ? { series } : {}),
  });

const catalogue: DocumentSourcesResponse = {
  ready: true,
  folders: API_FOLDERS,
  sources: [
    row("nkp", 10_554),
    row("judiciary_report", 35, [
      { bucket: "supreme-court-annual-report", count: 17 },
      { bucket: "judicial-council-annual-report", count: 12 },
      { bucket: "special-court-annual-report", count: 5 },
      { bucket: "unknown-kind", count: 1 },
    ]),
    row("legal_corpus", 758, [
      { bucket: "law-act", count: 369 },
      { bucket: "law-regulation", count: 321 },
      { bucket: "court-rules", count: 4 },
    ]),
    row("official_report", 235),
    row("dri", 160),
    row("ciaa_press_release", 3_576),
    row("brand_new_source", 7),
  ],
};

describe("archive folder tree", () => {
  it("files a source the tree does not know under Others, so it still appears", () => {
    const others = withUnfiled(catalogue).find((folder) => folder.slug === "others")!;
    expect(leavesUnder(others).map((leaf) => leaf.source)).toContain("brand_new_source");
    expect(nodeCount(others, catalogue)).toBe(7);
  });

  it("counts every document of a split source exactly once across its leaves", () => {
    const tree = withUnfiled(catalogue);
    const judiciaryReportLeaves = tree
      .flatMap(leavesUnder)
      .filter((leaf) => leaf.source === "judiciary_report");
    const sum = judiciaryReportLeaves.reduce(
      (total, leaf) => total + (nodeCount(leaf, catalogue) ?? 0),
      0,
    );
    // The Supreme Court leaf is the complement, so the unknown kind lands there.
    expect(sum).toBe(35);
    const laws = tree.flatMap(leavesUnder).filter((leaf) => leaf.source === "legal_corpus");
    expect(laws.reduce((total, leaf) => total + (nodeCount(leaf, catalogue) ?? 0), 0)).toBe(758);
  });

  it("sums a folder from its leaves, and shows no count until the catalogue is ready", () => {
    const tree = withUnfiled(catalogue);
    const judiciary = tree.find((folder) => folder.slug === "judiciary")!;
    expect(nodeCount(judiciary, catalogue)).toBe(10_554 + 35);
    expect(nodeCount(judiciary, { ...catalogue, ready: false })).toBeNull();
  });

  it("keeps the top-level folders in their fixed order in both languages", () => {
    // By tier of the state first: federal, provinces, local (API migration 0027).
    expect(withUnfiled(catalogue, "en").map((folder) => nodeName(folder, "en"))).toEqual([
      "Federal government",
      "Federal Parliament",
      "Provinces",
      "Local governments",
      "Judiciary",
      "Federal laws and gazette",
      "News and media",
      "International",
      "Non-Resident Nepali Association (NRNA)",
      "Others",
    ]);
    expect(withUnfiled(catalogue, "ne").map((folder) => nodeName(folder, "ne"))).toEqual([
      "संघीय सरकार",
      "संघीय संसद",
      "प्रदेश",
      "स्थानीय तह",
      "न्यायपालिका",
      "संघीय कानुन र राजपत्र",
      "समाचार तथा सञ्चार माध्यम",
      "अन्तर्राष्ट्रिय",
      "गैरआवासीय नेपाली संघ",
      "अन्य",
    ]);
  });

  it("sorts every level below the top alphabetically in the language shown, Other last", () => {
    const offices = childrenAt(withUnfiled(catalogue, "en"), ["government", "constitutional"]).map((node) => nodeName(node, "en"));
    expect(offices.length).toBeGreaterThan(1);
    expect(offices).toEqual([...offices].sort(new Intl.Collator("en").compare));
    const neOffices = childrenAt(withUnfiled(catalogue, "ne"), ["government", "constitutional"]).map((node) => nodeName(node, "ne"));
    expect(neOffices).toEqual([...neOffices].sort(new Intl.Collator("ne").compare));
    const oag = childrenAt(withUnfiled(catalogue, "en"), ["government", "constitutional", "auditor-general"]);
    expect(nodeName(oag.at(-1)!, "en")).toBe("Other publications");
  });

  it("gives every node a Nepali and an English name, with no abbreviation as a display name", () => {
    const walk = (nodes: readonly (typeof ARCHIVE_SHELVES)[number][]): void => {
      for (const node of nodes) {
        expect(node.name.ne).toMatch(/[ऀ-ॿ]/);
        expect(node.name.en.trim().length).toBeGreaterThan(0);
        expect(node.name.en).not.toMatch(/^(CIAA|OCCRP|SEBON|US|NRB|PPMO|DMLI|DRI)\b/);
        if (node.type === "branch") walk(node.children);
      }
    };
    walk(ARCHIVE_SHELVES);
  });

  it("resolves paths, drops stale segments, and finds a leaf's chain", () => {
    const tree = withUnfiled(catalogue);
    expect(validPath(tree, ["government", "nope", "x"])).toEqual(["government"]);
    const chain = findLeafChain(tree, (leaf) => leaf.slug === "supreme-court-precedents")!;
    expect(chain.map((node) => node.slug)).toEqual(["judiciary", "supreme-court", "supreme-court-precedents"]);
    const leaf = chain.at(-1)!;
    expect(leaf.type === "leaf" && leafSeries(leaf).source).toBe("nkp");
  });

  it("gives an auto-filed source with a slash in its token a path-safe slug that resolves", () => {
    const withSlash: DocumentSourcesResponse = {
      ready: true,
      folders: API_FOLDERS,
      sources: [{ ...row("province/bagmati", 3) }],
    };
    const tree = withUnfiled(withSlash);
    const slug = unfiledSlug("province/bagmati");
    expect(slug).not.toContain("/");
    expect(unfiledSlug("province/bagmati")).not.toBe(unfiledSlug("province_bagmati"));
    // ?path=others/<slug> must resolve all the way to the leaf.
    expect(validPath(tree, ["others", slug])).toEqual(["others", slug]);
    const chain = findLeafChain(tree, (leaf) => leaf.slug === slug)!;
    expect(chain.at(-1)?.type === "leaf" && chain.at(-1)!.slug).toBe(slug);
  });

  it("files the Nepal Rajpatra under Laws and Nepal Police under federal departments", () => {
    const tree = withUnfiled({
      ready: true,
      folders: API_FOLDERS,
      sources: [row("rajpatra", 120), row("nepal_police", 2)],
    });
    const chainOf = (source: string) =>
      findLeafChain(tree, (leaf) => leaf.source === source)!.map((node) => node.slug);
    expect(chainOf("rajpatra")).toEqual(["laws", "rajpatra"]);
    expect(chainOf("nepal_police")).toEqual(["government", "departments", "nepal-police", "nepal-police-press-releases"]);
    expect(nodeCount(tree.find((folder) => folder.slug === "others")!, { ready: true, folders: API_FOLDERS, sources: [row("rajpatra", 120), row("nepal_police", 2)] })).toBe(0);
  });
});

describe("the Parliament folder", () => {
  it("files the Public Accounts Committee under Parliament, one shelf per kind", () => {
    const catalogue = { ready: true, folders: API_FOLDERS, sources: [row("parliament_pac", 138)] };
    const tree = withUnfiled(catalogue);
    const committee = findLeafChain(tree, (leaf) => leaf.slug === "pac-meeting-decisions")!;
    expect(committee.map((node) => node.slug)).toEqual([
      "parliament",
      "house-of-representatives",
      "public-accounts-committee",
      "pac-meeting-decisions",
    ]);
    const shelf = committee[2];
    expect(shelf.type === "branch" && shelf.children.map((child) => child.slug).sort()).toEqual([
      "pac-annual-reports",
      "pac-attendance",
      "pac-meeting-decisions",
      "pac-other",
      "pac-subcommittee-reports",
    ]);
    expect(nodeCount(tree.find((folder) => folder.slug === "others")!, catalogue)).toBe(0);
  });

  it("draws Parliament right after Government bodies before the catalogue arrives", () => {
    const keys = DEFAULT_FOLDERS.map((folder) => folder.key);
    expect(keys.indexOf("parliament")).toBe(keys.indexOf("government") + 1);
  });
});

describe("Parliament committees get the standard sub-folders", () => {
  const HOUSE = { en: "House of Representatives, Federal Parliament", ne: "प्रतिनिधि सभा, संघीय संसद" };
  const NA = { en: "National Assembly, Federal Parliament", ne: "राष्ट्रिय सभा, संघीय संसद" };
  const committee = (
    source: string,
    count: number,
    name: { en: string; ne: string },
    publisher: { en: string; ne: string } | null,
    series?: { bucket: string; count: number }[],
  ) => ({ ...row(source, count, series), name, publisher, folder: "parliament", subfolder: null });
  const finance = committee("parliament_finance", 60, { en: "Finance Committee", ne: "अर्थ समिति" }, HOUSE, [
    { bucket: "committee-annual-report", count: 5 },
    { bucket: "committee-meeting-decisions", count: 40 },
    { bucket: "committee-bill-report", count: 3 },
    { bucket: "pac-annual-report", count: 2 },
  ]);
  const naLaw = committee(
    "parliament_na_legislation",
    9,
    { en: "Legislation Management Committee", ne: "विधायन व्यवस्थापन समिति" },
    NA,
  );
  const catalogue: DocumentSourcesResponse = {
    ready: true,
    folders: API_FOLDERS,
    sources: [
      committee("parliament_pac", 138, { en: "Public Accounts Committee", ne: "सार्वजनिक लेखा समिति" }, HOUSE, [
        { bucket: "pac-meeting-decisions", count: 100 },
      ]),
      finance,
      naLaw,
    ],
  };
  const tree = withUnfiled(catalogue, "en");
  const chainOf = (slug: string) => findLeafChain(tree, (leaf) => leaf.slug === slug)?.map((node) => node.slug);

  it("files each committee under its House, split by kind, with the PAC beside them", () => {
    expect(chainOf("parliament_finance--annual-reports")).toEqual([
      "parliament",
      "house-of-representatives",
      unfiledSlug("parliament_finance"),
      "parliament_finance--annual-reports",
    ]);
    expect(childrenAt(tree, ["parliament", "house-of-representatives"]).map((node) => nodeName(node, "en"))).toEqual([
      "Finance Committee",
      "Public Accounts Committee",
    ]);
    // The National Assembly opens its own office from the publisher.
    const na = officeSlug({ en: "National Assembly", ne: "राष्ट्रिय सभा" });
    expect(childrenAt(tree, ["parliament"]).map((node) => node.slug).sort()).toEqual(["house-of-representatives", na].sort());
    expect(chainOf("parliament_na_legislation--other")).toEqual([
      "parliament",
      na,
      unfiledSlug("parliament_na_legislation"),
      "parliament_na_legislation--other",
    ]);
  });

  it("draws only the sub-folders that hold documents, Other last, in both languages", () => {
    const path = ["parliament", "house-of-representatives", unfiledSlug("parliament_finance")];
    expect(childrenAt(tree, path).map((node) => nodeName(node, "en"))).toEqual([
      "Annual reports",
      "Meeting decisions and directives",
      "Reports on bills",
      "Other",
    ]);
    const nepali = withUnfiled(catalogue, "ne");
    expect(childrenAt(nepali, path).map((node) => nodeName(node, "ne"))).toEqual([
      "बैठकका निर्णय र निर्देशन",
      "वार्षिक प्रतिवेदन",
      "विधेयकसम्बन्धी प्रतिवेदन",
      "अन्य",
    ]);
  });

  it("counts every committee document exactly once; an unknown kind lands in Other", () => {
    const leaves = tree.flatMap(leavesUnder).filter((leaf) => leaf.source === "parliament_finance");
    expect(leaves.reduce((sum, leaf) => sum + (nodeCount(leaf, catalogue) ?? 0), 0)).toBe(60);
    expect(nodeCount(leafBy("parliament_finance--other"), catalogue)).toBe(12);
    expect(nodeCount(tree.find((folder) => folder.slug === "parliament")!, catalogue)).toBe(138 + 60 + 9);
  });

  it("calls a committee with no kinds yet \"All documents\", and draws every sub-folder before the counts", () => {
    const path = ["parliament", officeSlug({ en: "National Assembly", ne: "" }), unfiledSlug("parliament_na_legislation")];
    expect(childrenAt(tree, path).map((node) => [node.slug, nodeName(node, "en")])).toEqual([
      ["parliament_na_legislation--other", "All documents"],
    ]);
    const loading = withUnfiled({ ...catalogue, ready: false }, "en");
    const pathFinance = ["parliament", "house-of-representatives", unfiledSlug("parliament_finance")];
    expect(childrenAt(loading, pathFinance)).toHaveLength(COMMITTEE_TEMPLATE.length);
  });

  it("opens a sub-folder as a series scoped to its committee and kind, catalogue or not", () => {
    const entry = leafBy("parliament_finance--meeting-decisions");
    expect(leafHref(entry)).toBe("/search?type=material&series=parliament_finance--meeting-decisions");
    expect(archiveSeriesBySlug("parliament_finance--meeting-decisions")).toMatchObject({
      source: "parliament_finance",
      kind: "committee-meeting-decisions",
      name: { en: "Meeting decisions and directives" },
    });
    expect(archiveSeriesBySlug("parliament_finance--meeting-decisions", catalogue)?.name).toEqual({
      en: "Finance Committee · Meeting decisions and directives",
      ne: "अर्थ समिति · बैठकका निर्णय र निर्देशन",
    });
    expect(archiveSeriesBySlug("parliament_finance--other")).toMatchObject({ kindExclude: COMMITTEE_KINDS });
    expect(shelfLeafBySlug("parliament_finance--bill-reports")?.kind).toBe("committee-bill-report");
    // The PAC keeps its own leaves; unknown keys and odd tokens resolve to nothing.
    expect(committeeLeafBySlug("parliament_pac--annual-reports")).toBeUndefined();
    expect(archiveSeriesBySlug("parliament_finance--nope")).toBeUndefined();
    expect(archiveSeriesBySlug("parliament_Fin/x--other")).toBeUndefined();
  });

  it("gives every template sub-folder a bilingual name and a distinct kind, with one complement", () => {
    for (const entry of COMMITTEE_TEMPLATE) {
      expect(entry.name.en).toBeTruthy();
      expect(entry.name.ne).toMatch(/[\u0900-\u097F]/);
    }
    expect(new Set(COMMITTEE_KINDS).size).toBe(COMMITTEE_KINDS.length);
    expect(COMMITTEE_TEMPLATE.filter((entry) => !entry.kind)).toHaveLength(1);
  });

  function leafBy(slug: string) {
    const chain = findLeafChain(tree, (leaf) => leaf.slug === slug)!;
    return chain[chain.length - 1] as ReturnType<typeof leavesUnder>[number];
  }
});

describe("archive folders from the API (JAW-87)", () => {
  const folders = [
    { key: "judiciary", name: { en: "Judiciary", ne: "न्यायपालिका" } },
    {
      key: "government",
      name: { en: "Government bodies", ne: "सरकारी निकाय" },
      subfolders: [{ key: "regulators", name: { en: "Regulators", ne: "नियामक निकाय" } }],
    },
    { key: "laws", name: { en: "Laws", ne: "कानुन" } },
    { key: "others", name: { en: "Others", ne: "अन्य" } },
  ];
  const filed = (source: string, count: number, folder: string | null, subfolder: string | null = null) => ({
    ...row(source, count),
    folder,
    subfolder,
  });
  const chainOf = (tree: ReturnType<typeof withUnfiled>, source: string) =>
    findLeafChain(tree, (leaf) => leaf.source === source)?.map((node) => node.slug);

  it("files a new source in the folder the API gives it, not in Others", () => {
    const tree = withUnfiled({
      ready: true,
      folders,
      sources: [filed("judicial_council", 4, "judiciary"), filed("beema_samiti", 2, "government", "regulators")],
    });
    expect(chainOf(tree, "judicial_council")).toEqual(["judiciary", unfiledSlug("judicial_council")]);
    expect(chainOf(tree, "beema_samiti")).toEqual(["government", "regulators", unfiledSlug("beema_samiti")]);
    expect(nodeCount(tree.find((folder) => folder.slug === "others")!, { ready: true, folders: API_FOLDERS, sources: [] })).toBe(0);
  });

  it("moves a curated shelf when the API moves its source", () => {
    const tree = withUnfiled({ ready: true, folders, sources: [filed("dri", 160, "others")] });
    expect(chainOf(tree, "dri")).toEqual(["others", "dri", "dri-releases-reports"]);
  });

  it("puts the regulators in their sub-folder and drops an empty sub-folder", () => {
    const tree = withUnfiled({ ready: true, folders, sources: [filed("nrb", 160, "government", "regulators")] });
    expect(chainOf(tree, "nrb")).toEqual(["government", "regulators", "nrb", "nrb-annual-reports"]);
    const none = withUnfiled({ ready: true, folders, sources: [filed("dri", 1, "government")] });
    expect(childrenAt(none, ["government"]).map((node) => node.slug)).not.toContain("regulators");
  });

  it("takes the folders, their order and their names from the API", () => {
    const tree = withUnfiled({ ready: true, folders, sources: [] }, "ne");
    expect(tree.map((folder) => folder.slug)).toEqual(["judiciary", "government", "laws", "others"]);
    expect(nodeName(tree[1], "ne")).toBe("सरकारी निकाय");
  });

  it("sends a source with an unknown folder, or none, to Others", () => {
    const tree = withUnfiled({
      ready: true,
      folders,
      sources: [filed("mystery", 3, "ministries"), filed("legacy_token", 2, null)],
    });
    expect(chainOf(tree, "mystery")).toEqual(["others", unfiledSlug("mystery")]);
    expect(chainOf(tree, "legacy_token")).toEqual(["others", unfiledSlug("legacy_token")]);
  });

  it("does not draw a shelf none of whose sources is in the catalogue", () => {
    const tree = withUnfiled({ ready: true, folders, sources: [filed("nkp", 1, "judiciary")] });
    expect(chainOf(tree, "dri")).toBeUndefined();
    expect(chainOf(tree, "nkp")).toEqual(["judiciary", "supreme-court", "supreme-court-precedents"]);
  });

  it("resolves a shelf's series before the catalogue has loaded", () => {
    expect(shelfLeafBySlug("dri-releases-reports")?.source).toBe("dri");
    expect(shelfLeafBySlug("nope")).toBeUndefined();
  });
});

describe("every source under an office, with a short series name", () => {
  const chainOf = (tree: ReturnType<typeof withUnfiled>, source: string) =>
    findLeafChain(tree, (leaf) => leaf.source === source)?.map((node) => node.slug);
  const withPublisher = (
    source: string,
    count: number,
    name: { en: string; ne?: string },
    publisher: { en: string; ne?: string } | null,
    folder = "government",
    subfolder: string | null = null,
  ) => ({ ...row(source, count), name, publisher, folder, subfolder });

  it("files each source loaded in November under its office", () => {
    const sources = ["moha", "nhrc", "psc", "trc", "nea", "election_commission", "nta", "erc"];
    const tree = withUnfiled({ ready: true, folders: API_FOLDERS, sources: sources.map((source) => row(source, 5)) });
    expect(chainOf(tree, "moha")).toEqual(["government", "ministries", "home-ministry", "home-ministry-documents"]);
    expect(chainOf(tree, "nhrc")).toEqual(["government", "constitutional", "nhrc", "nhrc-reports-releases"]);
    expect(chainOf(tree, "election_commission")).toEqual([
      "government",
      "constitutional",
      "election-commission",
      "election-commission-documents",
    ]);
    expect(chainOf(tree, "nta")).toEqual(["government", "regulators", "nta", "nta-reports-directives"]);
    expect(chainOf(tree, "erc")).toEqual(["government", "regulators", "erc", "erc-reports-decisions"]);
    // Nothing loose: every child of the federal government is a sub-group, and
    // every child of a sub-group is an office.
    const government = childrenAt(tree, ["government"]);
    expect(government.filter((node) => node.type === "leaf")).toEqual([]);
    for (const group of ["constitutional", "ministries", "public_bodies"])
      expect(childrenAt(tree, ["government", group]).filter((node) => node.type === "leaf")).toEqual([]);
    expect(childrenAt(tree, ["government", "regulators"]).filter((node) => node.type === "leaf")).toEqual([]);
  });

  it("splits Nepal Rastra Bank by kind and counts each document once", () => {
    const nrb = row("nrb", 1_524, [
      { bucket: "enforcement-action", count: 71 },
      { bucket: "nrb-annual-report", count: 43 },
      { bucket: "bank-supervision-report", count: 26 },
      { bucket: "fiu-annual-report", count: 14 },
      { bucket: "fisd-supervision-report", count: 5 },
    ]);
    const catalogue = { ready: true, folders: API_FOLDERS, sources: [nrb] };
    const tree = withUnfiled(catalogue, "en");
    const leaves = childrenAt(tree, ["government", "regulators", "nrb"]);
    expect(leaves.map((leaf) => [nodeName(leaf, "en"), nodeCount(leaf, catalogue)])).toEqual([
      ["Annual reports", 43],
      ["Bank supervision reports", 26],
      ["Enforcement actions", 71],
      ["Financial Information Unit (FIU-Nepal) annual reports", 14],
      ["Financial institutions supervision reports", 5],
      ["Other reports", 1_524 - 71 - 43 - 26 - 14 - 5],
    ]);
    expect(leaves.reduce((sum, leaf) => sum + (nodeCount(leaf, catalogue) ?? 0), 0)).toBe(1_524);
  });

  it("opens an office from the API publisher for a source no shelf knows, and groups by it", () => {
    const tree = withUnfiled(
      {
        ready: true,
        folders: API_FOLDERS,
        sources: [
          withPublisher(
            "mof_budget",
            4,
            { en: "Ministry of Education reports", ne: "शिक्षा मन्त्रालयका प्रतिवेदन" },
            { en: "Ministry of Education, Government of Nepal", ne: "शिक्षा मन्त्रालय, नेपाल सरकार" },
          ),
          withPublisher(
            "moe_circulars",
            2,
            { en: "Circulars", ne: "परिपत्र" },
            { en: "Ministry of Education", ne: "शिक्षा मन्त्रालय" },
          ),
        ],
      },
      "en",
    );
    const office = officeSlug({ en: "Ministry of Education", ne: "" });
    expect(office).not.toContain("/");
    expect(chainOf(tree, "mof_budget")).toEqual(["government", office, unfiledSlug("mof_budget")]);
    expect(chainOf(tree, "moe_circulars")).toEqual(["government", office, unfiledSlug("moe_circulars")]);
    const branch = childrenAt(tree, ["government"]).find((node) => node.slug === office)!;
    expect(nodeName(branch, "en")).toBe("Ministry of Education");
    expect(nodeName(branch, "ne")).toBe("शिक्षा मन्त्रालय");
    expect(childrenAt(tree, ["government", office]).map((leaf) => [nodeName(leaf, "en"), nodeName(leaf, "ne")])).toEqual([
      ["Circulars", "परिपत्र"],
      ["Reports", "प्रतिवेदन"],
    ]);
  });

  it("puts a new source into its publisher's existing shelf, without changing the shelves", () => {
    const before = JSON.stringify(ARCHIVE_SHELVES);
    const catalogue = {
      ready: true,
      folders: API_FOLDERS,
      sources: [
        row("ppmo", 108),
        withPublisher(
          "ppmo_debarment",
          3,
          { en: "PPMO debarment notices" },
          { en: "Public Procurement Monitoring Office" },
          "government",
          "departments",
        ),
      ],
    };
    const tree = withUnfiled(catalogue);
    withUnfiled(catalogue);
    expect(chainOf(tree, "ppmo_debarment")).toEqual(["government", "departments", "ppmo", unfiledSlug("ppmo_debarment")]);
    expect(JSON.stringify(ARCHIVE_SHELVES)).toBe(before);
  });

  it("keeps a source with no publisher as a leaf of its folder", () => {
    const tree = withUnfiled({ ready: true, folders: API_FOLDERS, sources: [withPublisher("loose", 1, { en: "Loose papers" }, null)] });
    expect(chainOf(tree, "loose")).toEqual(["government", unfiledSlug("loose")]);
  });

  it("names a series in full when it does not start with its office", () => {
    expect(seriesName({ en: "Circulars", ne: "परिपत्र" }, { en: "Ministry of Education", ne: "शिक्षा मन्त्रालय" }, "x")).toEqual({
      en: "Circulars",
      ne: "परिपत्र",
    });
    expect(officeName({ en: "Truth and Reconciliation Commission, Nepal", ne: "सत्य निरुपण तथा मेलमिलाप आयोग, नेपाल" })).toEqual({
      en: "Truth and Reconciliation Commission",
      ne: "सत्य निरुपण तथा मेलमिलाप आयोग",
    });
    expect(officeName(null)).toBeNull();
  });
});

describe("a folder opens as the archive search", () => {
  it("sends a shelf leaf to /search with ?series=", () => {
    expect(leafHref(shelfLeafBySlug("acts")!)).toBe("/search?type=material&series=acts");
  });

  it("sends a source the shelves do not file to /search with ?source=", () => {
    expect(leafHref({ type: "leaf", slug: unfiledSlug("mystery"), source: "mystery", name: { ne: "", en: "Mystery" } })).toBe(
      "/search?type=material&source=mystery",
    );
  });

  it("resolves a non-curated leaf to its scope, named with its folder", () => {
    const acts = archiveSeriesBySlug("acts");
    expect(acts?.source).toBe("legal_corpus");
    expect(acts?.kind).toBe("law-act");
    expect(acts?.name.en).toMatch(/· Acts$/);
    expect(archiveSeriesBySlug("no-such-shelf")).toBeUndefined();
  });
});

describe("the Non-Resident Nepali Association folder", () => {
  const folders = [
    ...DEFAULT_FOLDERS.filter((folder) => folder.key !== "nrna" && folder.key !== "others"),
    { key: "nrna", name: { en: "Non-Resident Nepali Association (NRNA)", ne: "गैरआवासीय नेपाली संघ" } },
    { key: "others", name: { en: "Others", ne: "अन्य" } },
  ];
  const classified = [
    { bucket: "nrna-finance", count: 43 },
    { bucket: "nrna-election", count: 20 },
    { bucket: "nrna-statute", count: 9 },
  ];
  const nrna = (series?: { bucket: string; count: number }[], folder = "nrna") => ({
    source: "nrna",
    name: { en: "Non-Resident Nepali Association (NRNA)", ne: "गैरआवासीय नेपाली संघ" },
    publisher: { en: "Non-Resident Nepali Association", ne: "गैरआवासीय नेपाली संघ" },
    labelled: true,
    count: 105,
    folder,
    subfolder: null,
    ...(series ? { series } : {}),
  });
  const slugs = (nodes: readonly { slug: string }[]) => nodes.map((node) => node.slug);

  it("is a top-level folder holding the kinds directly, empty kinds hidden", () => {
    const tree = withUnfiled({ ready: true, folders, sources: [nrna(classified)] });
    const folder = tree.find((entry) => entry.slug === "nrna")!;
    expect(nodeName(folder, "ne")).toBe("गैरआवासीय नेपाली संघ");
    expect(nodeName(folder, "en")).toBe("Non-Resident Nepali Association (NRNA)");
    // No NCC documents yet, so no NCC sub-folder.
    expect(slugs(folder.children).sort()).toEqual(["nrna-elections", "nrna-finance", "nrna-reports", "nrna-statutes"]);
    expect(findLeafChain(tree, (leaf) => leaf.slug === "nrna-elections")!.map((node) => node.slug)).toEqual([
      "nrna",
      "nrna-elections",
    ]);
    expect(validPath(tree, ["nrna"])).toEqual(["nrna"]);
  });

  it("counts every NRNA document exactly once", () => {
    const catalogue = { ready: true, folders, sources: [nrna(classified)] };
    const folder = withUnfiled(catalogue).find((entry) => entry.slug === "nrna")!;
    expect(nodeCount(folder, catalogue)).toBe(105);
    const reports = folder.children.find((child) => child.slug === "nrna-reports")!;
    expect(nodeCount(reports, catalogue)).toBe(33);
    expect(nodeCount(withUnfiled(catalogue).find((entry) => entry.slug === "others")!, catalogue)).toBe(0);
  });

  it("shows one \"All documents\" sub-folder before the documents are classified", () => {
    const catalogue = { ready: true, folders, sources: [nrna()] };
    const folder = withUnfiled(catalogue).find((entry) => entry.slug === "nrna")!;
    expect(folder.children).toHaveLength(1);
    expect(folder.children[0].slug).toBe("nrna-reports");
    expect(nodeName(folder.children[0], "en")).toBe("All documents");
    expect(nodeCount(folder, catalogue)).toBe(105);
  });

  it("draws every sub-folder while the counts are loading", () => {
    const folder = withUnfiled({ ready: false, folders, sources: [nrna()] }).find((entry) => entry.slug === "nrna")!;
    expect(folder.children).toHaveLength(5);
  });

  it("is one office in Others while the API still files it there", () => {
    const catalogue = { ready: true, folders: folders.filter((folder) => folder.key !== "nrna"), sources: [nrna(classified, "others")] };
    const tree = withUnfiled(catalogue);
    expect(slugs(tree)).not.toContain("nrna");
    const chain = findLeafChain(tree, (leaf) => leaf.slug === "nrna-finance")!;
    expect(chain.map((node) => node.slug)).toEqual(["others", "nrna", "nrna-finance"]);
    expect(nodeCount(tree.find((entry) => entry.slug === "others")!, catalogue)).toBe(105);
  });

  it("opens each sub-folder as a series search, named with the association", () => {
    expect(leafHref(shelfLeafBySlug("nrna-elections")!)).toBe("/search?type=material&series=nrna-elections");
    expect(archiveSeriesBySlug("nrna-finance")!.name.en).toBe("Non-Resident Nepali Association (NRNA) · Audits and finance");
    expect(archiveSeriesBySlug("nrna-reports")!.kindExclude).toEqual(["nrna-statute", "nrna-election", "nrna-finance", "nrna-ncc"]);
  });

  it("leaves ARCHIVE_SHELVES untouched", () => {
    const before = JSON.stringify(ARCHIVE_SHELVES);
    withUnfiled({ ready: true, folders, sources: [nrna()] });
    withUnfiled({ ready: true, folders, sources: [nrna(classified)] });
    expect(JSON.stringify(ARCHIVE_SHELVES)).toBe(before);
  });
});

describe("the archive by tier of the state (API migration 0027)", () => {
  const filed = (source: string, count: number, series?: { bucket: string; count: number }[]) =>
    filedRow({ source, name: { en: `${source} name` }, publisher: null, labelled: true, count, ...(series ? { series } : {}) });
  const chainOf = (tree: ReturnType<typeof withUnfiled>, source: string) =>
    findLeafChain(tree, (leaf) => leaf.source === source)?.map((node) => node.slug);

  it("files a province's budget lines under that province, not the federal government", () => {
    const tree = withUnfiled({ ready: true, folders: API_FOLDERS, sources: [filed("province/koshi", 5)] });
    expect(chainOf(tree, "province/koshi")).toEqual(["provinces", "koshi", "koshi-province", "koshi-budget"]);
    expect(nodeCount(tree.find((folder) => folder.slug === "government")!, { ready: true, folders: API_FOLDERS, sources: [] })).toBe(0);
  });

  it("joins a provincial source to its provincial office, named without the province", () => {
    const tree = withUnfiled({
      ready: true,
      folders: API_FOLDERS,
      sources: [
        {
          source: "lumbini_cabinet",
          name: { en: "Lumbini Province Council of Ministers", ne: "लुम्बिनी प्रदेश मन्त्रिपरिषद्" },
          publisher: {
            en: "Office of the Chief Minister and Council of Ministers, Lumbini Province",
            ne: "मुख्यमन्त्री तथा मन्त्रिपरिषद्को कार्यालय, लुम्बिनी प्रदेश",
          },
          labelled: true,
          count: 300,
          folder: "provinces",
          subfolder: "lumbini",
        },
      ],
    });
    const office = childrenAt(tree, ["provinces", "lumbini"])[0];
    expect(nodeName(office, "en")).toBe("Office of the Chief Minister and Council of Ministers");
    expect(nodeName(office, "ne")).toBe("मुख्यमन्त्री तथा मन्त्रिपरिषद्को कार्यालय");
  });

  it("files local-government documents in their own top-level folder", () => {
    const tree = withUnfiled({ ready: true, folders: API_FOLDERS, sources: [filed("palika", 2_264)] });
    expect(chainOf(tree, "palika")?.[0]).toBe("local");
  });

  it("groups the one-report news outlets in one folder beside the articles", () => {
    const tree = withUnfiled({ ready: true, folders: API_FOLDERS, sources: ["news", "ratopati", "news_setopati", "news_shilaptra", "occrp"].map((s) => filed(s, 1)) });
    expect(childrenAt(tree, ["news"]).map((node) => node.slug)).toEqual(["news-articles", "news-outlets"]);
    expect(childrenAt(tree, ["news", "news-outlets"]).length).toBe(4);
  });

  it("has no '(case uploads)' shelves for the retired duplicate keys", () => {
    const slugs = ARCHIVE_SHELVES.flatMap((shelf) => leavesUnder(shelf)).map((leaf) => leaf.slug);
    expect(slugs).not.toContain("charge-sheets-uploads");
    expect(slugs).not.toContain("ciaa-press-releases-uploads");
  });

  it("strips an office that ends in a year before the possessive (\"…, २०८३ का कागजात\")", () => {
    const office = { en: "Property Investigation Commission, 2083", ne: "सम्पत्ति छानबिन आयोग, २०८३" };
    expect(seriesName({ en: "Property Investigation Commission, 2083 documents", ne: "सम्पत्ति छानबिन आयोग, २०८३ का कागजात" }, office, "pic")).toEqual({
      en: "Documents",
      ne: "कागजात",
    });
  });

  it("before the API's folder list arrives, a sub-grouped source still lands in its top-level folder", () => {
    const tree = withUnfiled({ ready: true, sources: [filed("province/koshi", 5), filed("ag", 9)] });
    expect(chainOf(tree, "province/koshi")?.[0]).toBe("provinces");
    expect(chainOf(tree, "ag")?.[0]).toBe("government");
  });
});
