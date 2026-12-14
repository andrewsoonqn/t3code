import { type DecisionBlock, initialDecision } from "@t3tools/contracts";
import { useState } from "react";
import { expect, it } from "vite-plus/test";
import { render } from "../../../../test/render";
import { Decisions } from "./Decisions";

const questionnaire: DecisionBlock = {
  type: "questionnaire",
  id: "delivery",
  title: "Delivery",
  fields: [
    {
      id: "method",
      kind: "select",
      required: true,
      label: "Method",
      options: [
        { id: "post", label: "Post" },
        { id: "collect", label: "Collect" },
      ],
    },
    {
      id: "address",
      kind: "text",
      label: "Street address",
      required: true,
      when: { field: "method", equals: "post" },
    },
    { id: "comments", kind: "multiline", label: "Comments" },
  ],
};
function Delivery() {
  const [value, setValue] = useState(initialDecision(questionnaire));
  return (
    <>
      <Decisions
        block={questionnaire}
        value={value}
        onChange={setValue}
        readOnly={false}
        focused={false}
      />
      <output>{JSON.stringify(value)}</output>
    </>
  );
}
it("keeps a backtracked address private until the user returns to the delivery branch", async () => {
  await using screen = await render(<Delivery />);
  const choose = (name: string) => screen.getByRole("button", { name, exact: true }).click();
  await choose("Post");
  const address = screen.getByRole("textbox", { name: "Street address" });
  await address.fill("12 Main St");
  await choose("Back");
  await choose("Collect");
  await choose("Skip");
  await expect
    .element(screen.getByRole("status"))
    .toHaveTextContent('{"method":"collect","comments":null}');
  await choose("Edit Method");
  await choose("Post");
  await expect.element(address).toHaveValue("12 Main St");
});
