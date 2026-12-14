import { type DataBlock, initialData } from "@t3tools/contracts";
import { useState } from "react";
import { expect, it } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";
import { render } from "../../../../test/render";
import { Data } from "./Data";
const grid: DataBlock = {
  type: "grid",
  id: "sales",
  title: "Sales",
  columns: ["Month", "Total"],
  rows: [
    { id: "jan", cells: ["Jan", "30"] },
    { id: "feb", cells: ["Feb", "10"] },
  ],
};
const chart: DataBlock = {
  type: "chart",
  id: "trend",
  title: "Trend",
  gridId: "sales",
  labelColumn: 0,
  series: [{ id: "total", label: "Total", column: 1, unit: "USD" }],
};
function Sales() {
  const [sales, update] = useState(initialData(grid));
  const props = {
    values: { sales, trend: null },
    onChange: update,
    readOnly: false,
    focused: false,
  };
  return (
    <>
      <Data {...props} block={grid} value={sales} />
      <Data {...props} block={chart} value={null} />
    </>
  );
}
it("edits the sorted row by identity and keeps linked chart data in source order", async () => {
  await using screen = await render(<Sales />);
  const inspect = screen.getByRole("slider", { name: "Inspect chart" });
  await screen.getByRole("button", { name: "Total", exact: true }).click();
  const first = screen.getByRole("textbox", { name: "Total, row 1" });
  await expect.element(first).toHaveValue("10");
  await first.fill("45");
  await expect.element(inspect).toHaveAttribute("aria-valuetext", "Jan, Total: 30 USD");
  await screen.getByRole("button", { name: "Total", exact: true }).click();
  await expect.element(first).toHaveValue("45");
  await expect.element(screen.getByRole("textbox", { name: "Month, row 1" })).toHaveValue("Feb");
  await inspect.click();
  await userEvent.keyboard("{End}");
  await expect.element(inspect).toHaveAttribute("aria-valuetext", "Feb, Total: 45 USD");
});
