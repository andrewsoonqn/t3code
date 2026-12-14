import { diffWordsWithSpace } from "diff";

export function wordChanges(before: string, after: string, maxEditLength = 128) {
  const parts = diffWordsWithSpace(before, after, { maxEditLength }) ?? [
    { removed: true, added: false, value: before },
    { removed: false, added: true, value: after },
  ];
  let offset = 0;
  return parts.map((part) => {
    offset += part.value.length;
    return { ...part, offset };
  });
}
