import type { DataBlock } from "./cardData.ts";

const rows = [
  ["Jan", "350", "290"],
  ["Feb", "326", "245"],
  ["Mar", "401", "309"],
  ["Apr", "312", "224"],
  ["May", "284", "231"],
  ["Jun", "269", "182"],
].map((cells) => ({ id: cells[0]!, cells }));
export const dataExamples: readonly DataBlock[] = [
  {
    type: "grid",
    id: "latency",
    title: "Response times (ms)",
    columns: ["Month", "Search", "Checkout"],
    rows,
  },
  {
    type: "results",
    id: "references",
    title: "Performance guides",
    items: [
      {
        id: "timing",
        title: "Navigation Timing API",
        source: "https://developer.mozilla.org/en-US/docs/Web/API/Navigation_Timing_API",
        summary: "Measure each stage of a navigation.",
        preview:
          "Compare connection setup, time to first byte, and document processing in the browser.",
        facts: [{ label: "Scope", value: "Page load" }],
      },
      {
        id: "vitals",
        title: "Web Vitals",
        source: "https://web.dev/articles/vitals",
        summary: "Track the user experience in the field.",
        preview: "Compare loading, responsiveness, and visual stability across visits.",
        facts: [{ label: "Scope", value: "Full session" }],
      },
    ],
  },
  {
    type: "chart",
    id: "trend",
    title: "Median latency",
    gridId: "latency",
    labelColumn: 0,
    series: [
      { id: "search", label: "Search", column: 1, unit: "ms" },
      { id: "checkout", label: "Checkout", column: 2, unit: "ms" },
    ],
  },
  {
    type: "metrics",
    id: "summary",
    title: "June performance",
    items: [
      {
        id: "search",
        label: "Search",
        value: 269,
        unit: "ms",
        baseline: 350,
        baselineLabel: "January",
        history: rows.map(({ cells }) => ({ label: cells[0]!, value: Number(cells[1]) })),
      },
    ],
  },
  {
    type: "artifacts",
    id: "exports",
    title: "Benchmark outputs",
    items: [
      {
        id: "raw",
        title: "Measurements",
        filename: "latency.csv",
        group: "June",
        content: ["Month,Search,Checkout", ...rows.map((row) => row.cells.join(","))].join("\n"),
      },
      {
        id: "notes",
        title: "Findings",
        filename: "findings.md",
        group: "June",
        content: "Search improved by 81 ms between January and June.",
      },
    ],
  },
  {
    type: "timeline",
    id: "events",
    title: "Investigation",
    items: [
      {
        id: "load",
        title: "Recorded navigation timings",
        group: "Measurement",
        time: "9:15am",
        detail: "Captured the initial request and response on a cold connection.",
        source: "https://developer.mozilla.org/en-US/docs/Web/API/Navigation_Timing_API",
      },
      {
        id: "check",
        title: "Checked field data",
        group: "Analysis",
        time: "10:30am",
        detail: "Compared real visits against the lab sample.",
        source: "https://web.dev/articles/vitals",
      },
    ],
  },
];
