import type { WorkBlock } from "./cardWork.ts";

export const workExamples = [
  {
    type: "board",
    id: "release-plan",
    title: "Release plan",
    tasks: [
      {
        id: "migration",
        title: "Verify the migration on a copy of production data",
        priority: "high",
        owner: "Priya",
        dependsOn: [],
      },
      {
        id: "clients",
        title: "Check reconnect on desktop and mobile",
        priority: "normal",
        owner: "Sam",
        dependsOn: ["migration"],
      },
      {
        id: "notes",
        title: "Publish the release notes",
        priority: "low",
        owner: "",
        dependsOn: ["migration", "clients"],
      },
    ],
  },
  { type: "progress", id: "agent-work", title: "Tasks in this thread" },
] as const satisfies readonly WorkBlock[];
