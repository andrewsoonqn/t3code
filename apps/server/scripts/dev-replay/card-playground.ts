import type { ShowUiInput } from "@t3tools/contracts";
import { decisionExamples } from "../../../../packages/contracts/src/cardDecisions.examples.ts";
import { reviewExamples } from "../../../../packages/contracts/src/cardReview.examples.ts";

type View = ShowUiInput["view"];
const examples: readonly View["blocks"][number][] = [
  ...decisionExamples,
  ...reviewExamples.filter(
    (block) => block.type === "draft" || block.type === "diff" || block.type === "gallery",
  ),
];
export const cardKinds = examples.map((block) => block.type);
export function playgroundView(prompt: string): View | undefined {
  const images = Array.from(
    prompt.matchAll(/(?:^|\s)image:([a-z0-9_-]{1,128})(?=\s|$)/gi),
    ([, attachmentId], index) => ({
      id: `image-${index + 1}`,
      attachmentId: attachmentId!,
      alt: `Image ${index + 1}`,
    }),
  ).slice(0, 100);
  const words = prompt
    .replace(/image:\S+/gi, "")
    .toLowerCase()
    .split(/[^a-z]+/);
  let block = examples.find((example) => words.includes(example.type));
  if (!block) return;
  if (block.type === "gallery" && images.length) block = { ...block, images };
  const mode = words.includes("display")
    ? "display"
    : words.includes("workspace")
      ? "workspace"
      : words.includes("question")
        ? "question"
        : decisionExamples.some((example) => example.type === block.type)
          ? "question"
          : "workspace";
  return {
    type: "card",
    version: 1,
    title: block.title,
    mode,
    ...(mode !== "display" && block.type === "form" ? { actionLabel: "Use visit details" } : {}),
    blocks: [block],
  };
}
