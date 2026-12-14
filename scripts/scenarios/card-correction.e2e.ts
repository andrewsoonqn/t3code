/// <reference lib="dom" />
import { expect } from "e2e";
import { test, WEB } from "./t3.ts";

test(
  "A correction reaches the agent and shows only the latest answer",
  WEB,
  async ({ t3, app, screen }) => {
    const project = await t3.project("demo");
    // The question stays open until the browser supplies the answer.
    const thread = await t3.thread({
      project,
      title: "Release plan",
      messages: ["Help me choose a rollout strategy."],
      model: "show-ui-plan",
      waitForLastTurn: false,
    });
    await t3.open(thread);
    const button = (name: string) => screen.getByRole("button", name, { exact: false });
    await button("Pilot first").waitFor({ timeout: 60000 });
    await app.screenshot("rollout-choice");
    await screen.getByRole("button", "Dismiss", { exact: true }).tap();
    await screen.getByText("Dismissed", { exact: true }).waitFor();
    await app.screenshot("dismissed");
    await button("Undo").tap();
    await button("Pilot first").tap();
    await screen.getByText('"rollout":"pilot"', { exact: false }).waitFor();
    await app.screenshot("submitted");
    await button("Change answer").tap();
    await button("Launch to everyone").tap();
    await app.screenshot("correction");
    await button("Update answer").tap();
    await screen.getByText("Replay received the card follow-up.", { exact: false }).waitFor();
    await expect(screen.getByText("Original answer", { exact: true })).toHaveCount(0);
    await expect(screen.getByText("Pilot first", { exact: true })).toHaveCount(0);
    await expect(screen.getByText("Launch to everyone", { exact: true })).toBeVisible();
    await app.screenshot("corrected");
    await button("Change answer").tap();
    await expect(button("Launch to everyone")).toHaveAttribute("aria-pressed", "true");
  },
);

test(
  "An inline draft keeps edits across dismissal and reload",
  WEB,
  async ({ t3, app, screen }) => {
    const project = await t3.project("release");
    const thread = await t3.thread({
      project,
      title: "Announcement",
      messages: ["Draft a short release announcement."],
      model: "show-ui-workspace",
    });
    await t3.open(thread);
    const body = screen.getByRole("textbox", "Release announcement");
    const button = (name: string) => screen.getByRole("button", name, { exact: true });
    await button("Accept").waitFor({ timeout: 60000 });
    await app.screenshot("inline");
    await button("Accept").tap();
    const accepted = screen.getByText(
      "We're launching the new checkout this Friday. Pilot teams can try it from 9am.",
      { exact: true },
    );
    await accepted.waitFor();
    await app.screenshot("reviewed");
    await accepted.tap();
    await body.fill("Tuesday at 10am for pilot teams.");
    await app.screenshot("typing");
    await screen.getByRole("heading", "Release announcement", { exact: true }).tap();
    const edited = screen.getByText("Tuesday at 10am for pilot teams.", { exact: true });
    await edited.waitFor();
    await button("Dismiss").tap();
    await app.screenshot("hidden");
    await button("Reopen").tap();
    await expect(edited).toBeVisible();
    await t3.open(thread);
    await expect(edited).toBeVisible();
    await app.screenshot("saved");
    await button("Version history").tap();
    const earlier = screen.getByRole("button", "Pilot teams can try", { exact: false });
    await earlier.waitFor();
    await app.screenshot("history");
    await earlier.tap();
    await button("Show changes").tap();
    await app.screenshot("preview");
    await button("Restore version").tap();
    await expect(accepted).toBeVisible();
    await button("Version history").tap();
    await expect(screen.getByRole("button", "Tuesday at 10am", { exact: false })).toBeVisible();
    await app.screenshot("recoverable");
  },
);

test(
  "Dragging a priority changes the order received by the agent",
  WEB,
  async ({ t3, app, browser, screen }) => {
    const project = await t3.project("priorities");
    await t3.open(
      await t3.thread({
        project,
        title: "Priorities",
        messages: ["Prioritize checkout work."],
        model: "show-ui-ranking",
        waitForLastTurn: false,
      }),
    );
    const handle = (position: number) =>
      screen.getByRole("button", `Reorder Simplify the returns form, position ${position} of 3`);
    await handle(3).waitFor();
    const [first, last] = await browser.evaluate(() =>
      Array.from(
        document.querySelectorAll('[aria-label^="Reorder "][aria-label$=" of 3"]'),
        (node) => {
          const r = node.getBoundingClientRect();
          return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
        },
      ).filter((_, i) => i !== 1),
    );
    if (!first || !last) throw new Error("Missing priority handles");
    await browser.mouse.move(last.x, last.y);
    await browser.mouse.down();
    try {
      await browser.mouse.move(last.x, last.y - 10);
      await browser.mouse.move(first.x, first.y);
      await app.screenshot("dragging");
    } finally {
      await browser.mouse.up();
    }
    await handle(1).waitFor();
    await app.screenshot("ranked");
    await screen.getByRole("button", "Use this order", { exact: true }).tap();
    await screen
      .getByText('"priorities":["returns","mobile","search"]', { exact: false })
      .waitFor();
  },
);
