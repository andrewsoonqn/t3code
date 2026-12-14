import type { DecisionBlock } from "./cardDecisions.ts";
export const decisionExamples = [
  {
    type: "choice",
    id: "opening",
    title: "When should we open the exhibition?",
    allowCustom: true,
    options: [
      {
        id: "friday",
        label: "Friday evening",
        description: "Guests can come straight from work.",
        recommended: true,
        tradeoff: "Overtime for the gallery team.",
      },
      { id: "saturday", label: "Saturday morning", description: "A quieter start for families." },
    ],
  },
  {
    type: "checklist",
    id: "setup",
    title: "What should we prepare?",
    min: 1,
    max: 3,
    items: [
      { id: "lights", label: "Track lighting", group: "Gallery" },
      { id: "projector", label: "Projector", requires: ["lights"], group: "Gallery" },
      { id: "guides", label: "Printed guides", group: "Entrance" },
      { id: "signs", label: "Wayfinding signs", group: "Entrance" },
    ],
  },
  {
    type: "ranking",
    id: "priorities",
    title: "Set installation priorities",
    items: [
      { id: "river", label: "River photographs", group: "First day" },
      { id: "map", label: "Wall map", group: "First day" },
      { id: "audio", label: "Audio tour", group: "Second day" },
      { id: "prints", label: "Mountain prints", group: "Second day" },
    ],
  },
  {
    type: "form",
    id: "visit",
    title: "Plan the group visit",
    fields: [
      {
        id: "size",
        label: "Group size",
        kind: "number",
        default: "8",
        min: 1,
        max: 30,
        required: true,
      },
      {
        id: "tour",
        label: "Tour",
        kind: "select",
        default: "self",
        options: [
          { id: "self", label: "Self-guided" },
          { id: "guided", label: "With a guide" },
        ],
      },
      {
        id: "language",
        label: "Preferred language",
        kind: "text",
        when: { field: "tour", equals: "guided" },
        required: true,
      },
    ],
  },
  {
    type: "questionnaire",
    id: "guests",
    title: "Guest arrangements",
    fields: [
      {
        id: "invite",
        kind: "select",
        label: "How will guests receive invitations?",
        required: true,
        options: [
          { id: "email", label: "Email" },
          { id: "paper", label: "Printed invitation" },
        ],
      },
      {
        id: "reply",
        label: "Reply address",
        kind: "email",
        required: true,
        when: { field: "invite", equals: "email" },
      },
      { id: "notes", label: "Anything else to include?", kind: "multiline" },
    ],
  },
  {
    type: "comparison",
    id: "venue",
    title: "Choose the best of each proposal",
    options: [
      { id: "north", label: "North Studio" },
      { id: "south", label: "South Studio" },
    ],
    criteria: [
      { id: "print", label: "Printing", values: ["Recycled stock", "Cotton paper"] },
      { id: "binding", label: "Binding", values: ["Saddle stitch", "Perfect bound"] },
      { id: "quantity", label: "Edition", values: ["500 copies", "500 copies"] },
    ],
  },
] satisfies DecisionBlock[];
