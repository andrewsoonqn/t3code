# ✳ Asterisk (WIP)

One workspace for every agent.

## Why I forked T3 Code

I use Pi, Grok Bot, ChatGPT, Codex, and a few other AI tools pretty regularly. There's usually something I like about each one that I wish I could use with the others.

I like how much Grok Bot experiments with interaction design. I can focus on what I'm working on without having to think much about where to click or what to type next. It feels a bit like Vim for the agent era.

I like ChatGPT's approach to intelligent UI, where the interface changes depending on what I'm doing. For example, when I'm drafting an email, I can edit it directly in a [writing block](https://help.openai.com/en/articles/20001246-working-with-writing-blocks-and-code-blocks-in-chatgpt).

I'd like to have the good parts of each interface across all the harnesses I use. T3 Code gives me a way to bring in the parts I like from each tool while keeping each provider's native harness.

Some of these features are specific to how I work. Others are things I want to use now while I wait for T3 Code to add them.

I've also been using the fork to learn more about harness development and how to design and build interfaces for agents. For example, how much help does an agent actually need? And when it needs input from me, what's the easiest way for me to give it?

## Features

### Review work in chat

- **Interactive replies.** Inspired by Grok Bot and ChatGPT. Agents can show comparisons, galleries, and forms directly in chat. You can answer several questions in one go without typing out each choice or waiting for the next question.

![Choosing who gets early access to search and adding a note](.github/readme/asterisk/replies.png)

- **Editable drafts.** Inspired by ChatGPT. Edit the text yourself or review the agent's suggested changes one at a time. The draft stays in the conversation while the agent works.

![Reviewing suggested edits to release notes](.github/readme/asterisk/draft.png)

- **Passage comments.** T3 Code lets you quote and comment on an agent's reply. Asterisk extends that to your own messages, files, diffs, PDFs, and terminal output. On desktop, select text in a reply and start typing. The comment box opens on the first keystroke, so you can skip clicking Cite in the toolbar.

- **Feedback.** I wanted a quick way to keep track of what models do well and where they struggle. I can mark a passage as helpful or unhelpful right as I'm reading it, then go back through those examples in the thread's Feedback tab to see what I should change in my harness. Ratings are saved locally.

![Feedback on two passages in the same reply](.github/readme/asterisk/feedback.png)

### Find and reuse context

- **Session search.** You and your agents can search T3 conversations by wording or, with indexing enabled, by meaning. You can jump straight to a matching message from the command palette. Agents can also search indexed sessions from other supported tools.
- **Snippet box.** I often want to keep a few useful parts of a conversation without having to scroll back through the whole thread. You can save a passage or a full message and rename it later.

![Three snippets saved in the same thread](.github/readme/asterisk/snippet.png)

- **Codeshape.** I find long replies easier to read when I can see how the clauses fit together. Codeshape breaks up the text and indents related clauses. Here's the same reply with Codeshape off and on.

![Search explanation in the standard reading view](.github/readme/asterisk/plain.png)

![The same explanation with Codeshape enabled](.github/readme/asterisk/codeshape.png)

### Share tools across providers

- **Per-tool MCP permissions.** In T3 Code, you can enable or disable an entire MCP server. Asterisk also lets you pick which tools an agent can use on each HTTP server. For example, I can let an agent search and read issues through a connector while keeping the tools for editing and closing issues disabled.
- **Classification.** I liked using a decision (System Zero) model in Pi for small tasks like triaging bug reports. I wanted that option across providers, so I added `t3_classify`. An agent can pass it a bug report and ask which team should handle it, how severe it is, and whether it includes steps to reproduce. It gets all three answers in one call, using T3 Code's text generation model by default.

### More Autonomous Agents (Look Ma, Hands Off!)

- **Thread timer.** You or the agent can set a time budget. The agent sees how much time remains and gets a reminder when time is up. The timer doesn't cut it off.
- **Goal watchdog.** If a thread goes idle with an unfinished goal, the watchdog can prompt it to continue. It waits when another agent is still working or the thread is watching a pull request.
- **Fusion.** Inspired by Devin's Fusion Mode. A smaller model checks long conversations for instructions the main agent may have missed after summarization. It shows you the relevant messages so you can decide whether to follow up.

Some of this overlaps with what providers are working on. Codex, for example, now has a Persistent option.

## Keeping up with upstream

I still want the changes the T3 Code team ships. As the fork grew, I was spending more time resolving conflicts and rebuilding the app to try small changes.

I now keep features on separate branches. A local updater combines them with upstream changes, builds the app, and runs checks in the background. I can keep using the current build until I'm ready to reload.

Thanks to the T3 Code team for making this possible. The source retains the [MIT license](./LICENSE). See the [trademark policy](./TRADEMARK.md) for terms covering T3's name and branding.
