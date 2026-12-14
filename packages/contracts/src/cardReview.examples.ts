import type { ReviewBlock } from "./cardReview.ts";
const image = { id: "front", attachmentId: "cover-front", alt: "Front cover" };
export const reviewExamples = [
  {
    id: "copy",
    type: "draft",
    title: "Review the invitation",
    body: "Hi Sam,\n\nWe would like to invite you to the opening this Friday. Please arrive at 6pm.\n\nBest,\nLee",
    suggestions: [
      { id: "tone", before: "We would like to invite you to", after: "Join us for" },
      { id: "time", before: "Please arrive at 6pm.", after: "Doors open at 6pm." },
    ],
    revisions: [{ id: "first", title: "First draft", body: "Hi Sam, see you Friday at 6pm!" }],
  },
  {
    id: "edits",
    type: "diff",
    title: "Review catalogue changes",
    changes: [
      {
        id: "hours",
        title: "Hours",
        file: "guide.md",
        section: "Plan your visit",
        before: "Open daily",
        after: "Open Tuesday through Sunday",
      },
      {
        id: "entry",
        title: "Admission",
        file: "guide.md",
        section: "Tickets",
        before: "Tickets required",
        after: "Free admission",
      },
    ],
  },
  {
    id: "notes",
    type: "annotation",
    title: "Mark up the exhibition guide",
    text: "Follow the river from the mountains to the sea. Begin on the upper floor and finish in the courtyard.",
    image,
  },
  {
    id: "covers",
    type: "gallery",
    title: "Select cover photographs",
    images: [image, { id: "back", attachmentId: "cover-back", alt: "Back cover" }],
  },
  {
    id: "structure",
    type: "tree",
    title: "Organize the guide",
    nodes: [
      { id: "main", name: "Exhibition", parentId: null },
      { id: "river", name: "River", parentId: "main" },
      { id: "mountains", name: "Mountains", parentId: "main" },
      { id: "other", name: "Visitor information", parentId: null },
    ],
  },
  {
    id: "layout",
    type: "canvas",
    title: "Arrange the visitor route",
    nodes: [
      { id: "a", title: "Entrance", detail: "Street level", x: 0.2, y: 0.2 },
      { id: "b", title: "Gallery", x: 0.75, y: 0.5 },
      { id: "c", title: "Courtyard", x: 0.28, y: 0.8 },
    ],
    edges: [
      { from: "a", to: "b", label: "Lift" },
      { from: "b", to: "c" },
    ],
  },
] satisfies ReviewBlock[];
