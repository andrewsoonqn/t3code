import { imageMimeType } from "@t3tools/shared/image";
import {
  decisionFields,
  type ReviewAnswer,
  type AgentCardBlock,
  type AgentCardValues,
  type ChatAttachment,
  type ChatAttachmentId,
} from "@t3tools/contracts";
import type { Json } from "effect/Schema";
import { msg, type M } from "gt-i18n";

export type Control =
  | {
      type: "text";
      label: string;
      emphasis?: boolean;
      compact?: boolean;
      change?: "added" | "removed";
    }
  | {
      type: "button";
      label: string;
      press: () => void;
      selected?: boolean;
      disabled?: boolean;
      primary?: boolean;
      quiet?: boolean;
    }
  | {
      type: "field";
      disabled?: boolean;
      label: string;
      value: string;
      change: (text: string) => void;
      multiline?: boolean;
      kind?: string;
    }
  | {
      type: "image";
      label: string;
      attachmentId: ChatAttachmentId;
      images: readonly { attachmentId: ChatAttachmentId; alt: string }[];
    }
  | { type: "link"; label: string }
  | { type: "bar"; label: string; fraction: number };

export type WorkEntry = {
  taskId?: string;
  runId?: string;
  label: string;
  logs: readonly string[];
  action?: Control | undefined;
};
export type Row = { key: string; controls: Control[] };
export function keyedControls(row: Row) {
  const counts = new Map<string, number>();
  return row.controls.map((control) => {
    const id = JSON.stringify([control.type, control.type === "field" ? control.label : null]);
    const occurrence = counts.get(id) ?? 0;
    counts.set(id, occurrence + 1);
    return { control, key: `${id}:${occurrence}` };
  });
}
const toggle = (items: readonly string[], key: string) =>
  items.includes(key) ? items.filter((i) => i !== key) : [...items, key];
type Node = { id: string; name: string; parentId: string | null };
type Task = { id: string; owner: string; priority: string; dependsOn: readonly string[] };
type Grid = {
  rows: readonly { id: string; cells: readonly string[] }[];
  selected: readonly string[];
};
type Note = { id: string; resolved: boolean; comment: string };
type Mark = Note & { imageId: string; x: number; y: number; width: number; height: number };
type Range = Note & { start: number; end: number };

export function activeCardValues(
  blocks: readonly AgentCardBlock[],
  draft: AgentCardValues,
): AgentCardValues {
  const values = { ...draft };
  for (const block of blocks) {
    if (block.type !== "form" && block.type !== "questionnaire") continue;
    const answers = draft[block.id] as Record<string, string | null>;
    values[block.id] = Object.fromEntries(
      decisionFields(block.fields, answers)
        .filter((field) => Object.hasOwn(answers, field.id))
        .map((field) => [field.id, answers[field.id] ?? null]),
    );
  }
  return values;
}

/** Both native renderers use the same edits and paging, but own their input and layout primitives. */
export function mobileCardRows(
  block: AgentCardBlock,
  values: AgentCardValues,
  update: (value: Json, immediate?: boolean) => void,
  m: M,
  local: Readonly<Record<string, string>>,
  setLocal: (key: string, value: string) => void,
  editable: boolean,
  work: readonly WorkEntry[],
  messages?: readonly { attachments?: readonly ChatAttachment[] | undefined }[],
): Row[] {
  const value = values[block.id];
  const rows: Row[] = [];
  let current: Control[] = [];
  const section = (key: string) => {
    current = [];
    rows.push({ key: `item:${key}`, controls: current });
  };
  const text = (label?: string, emphasis = false) => {
    if (label) current.push({ type: "text", label, emphasis });
  };
  const button = (label: string, press: () => void, selected?: boolean, disabled = false) => {
    if (editable || selected !== undefined)
      current.push({ type: "button", label, press, selected, disabled: disabled || !editable });
  };
  const action = (label: string, press: () => void) =>
    current.push({ type: "button", label, press });
  const field = (
    label: string,
    value: string,
    change: (s: string) => void,
    multiline = false,
    kind?: string,
  ) => {
    if (editable) current.push({ type: "field", label, value, change, multiline, kind });
    else text(value ? `${label}: ${value}` : label);
  };
  const difference = (before: string, after: string) => {
    if (before)
      current.push({
        type: "text",
        change: "removed",
        label: `- ${before.replaceAll("\n", "\n- ")}`,
      });
    if (after)
      current.push({ type: "text", change: "added", label: `+ ${after.replaceAll("\n", "\n+ ")}` });
  };
  const source = (url?: string) => {
    if (url) current.push({ type: "link", label: url });
  };
  const page = <T>(items: readonly T[], size = 8) => {
    const start = Math.max(
      0,
      Math.min(Number(local.page ?? 0), Math.floor((items.length - 1) / size) * size),
    );
    if (!items.length) text(m(msg("No results")));
    if (start) action(m(msg("Previous")), () => setLocal("page", String(start - size)));
    if (items.length > size)
      text(`${start + 1}-${Math.min(start + size, items.length)} / ${items.length}`);
    if (start + size < items.length)
      action(m(msg("Next")), () => setLocal("page", String(start + size)));
    return items.slice(start, start + size);
  };
  const filter = <T>(items: readonly T[], label: (row: T) => string) => {
    if (items.length <= 5 && !local.search) return items;
    const query = local.search ?? "";
    current.push({
      type: "field",
      label: m(msg("Search")),
      value: query,
      change: (s) => setLocal("search", s),
    });
    return items.filter((item) => label(item).toLowerCase().includes(query.toLowerCase()));
  };
  section("header");
  rows[0]!.key = "header";
  switch (block.type) {
    case "choice": {
      for (const option of block.options) {
        section(`option:${option.id}`);
        button(
          option.recommended ? m(msg`${{ label: option.label }} (recommended)`) : option.label,
          () => update(option.id, true),
          value === option.id,
        );
        text(option.description);
        text(option.tradeoff);
      }
      if (block.allowCustom) {
        section("custom");
        field(
          m(msg("Other")),
          typeof value === "object" && value && "custom" in value ? String(value.custom) : "",
          (custom) => update({ custom }),
        );
      }
      break;
    }
    case "checklist": {
      const selected = value as readonly string[];
      const max = block.max ?? block.items.length;
      text(m(msg`Choose ${{ min: block.min ?? 1 }} to ${{ max }}`));
      if (max === block.items.length)
        button(m(msg("Select all")), () => update(block.items.map((i) => i.id)));
      button(m(msg("Clear")), () => update([]));
      for (const item of block.items) {
        section(item.id);
        text(item.group);
        const missing = item.requires?.filter((id) => !selected.includes(id)) ?? [];
        const checked = selected.includes(item.id);
        button(
          item.label,
          () => {
            const next = new Set(toggle(selected, item.id));
            while (true) {
              const size = next.size;
              for (const i of block.items)
                if (i.requires?.some((id) => !next.has(id))) next.delete(i.id);
              if (next.size === size) break;
            }
            update([...next]);
          },
          checked,
          !checked && (selected.length >= max || missing.length > 0),
        );
        text(item.description);
        if (missing.length && editable)
          text(
            m(
              msg`Requires: ${{ names: missing.map((id) => block.items.find((i) => i.id === id)?.label).join(", ") }}`,
            ),
          );
      }
      break;
    }
    case "ranking": {
      const order = value as readonly string[];
      order.forEach((id, index) => {
        const item = block.items.find((i) => i.id === id)!;
        section(id);
        text(`${index + 1}. ${item.label}`, true);
        text(item.group);
        text(item.description);
        const move = (to: number) => {
          const next = [...order];
          next.splice(index, 1);
          next.splice(to, 0, id);
          update(next);
        };
        button(m(msg("Move up")), () => move(index - 1), undefined, index === 0);
        button(m(msg("Move down")), () => move(index + 1), undefined, index === order.length - 1);
      });
      break;
    }
    case "form":
    case "questionnaire": {
      const answers = value as Record<string, string | null>;
      for (const f of decisionFields(block.fields, answers)) {
        section(f.id);
        const change = (s: string | null) => {
          const next = { ...answers, [f.id]: s };
          for (const item of block.fields) {
            if (!Object.hasOwn(next, item.id) && item.default !== undefined)
              next[item.id] = item.default;
          }
          update(next);
        };
        const label = f.required ? `${f.label} *` : f.label;
        text(f.description);
        if (f.kind === "select") {
          text(label, true);
          for (const o of f.options ?? [])
            button(o.label, () => change(o.id), answers[f.id] === o.id);
        } else field(label, answers[f.id] ?? "", change, f.kind === "multiline", f.kind);
        if (f.min !== undefined) text(m(msg`Minimum: ${{ min: f.min }}`));
        if (f.max !== undefined) text(m(msg`Maximum: ${{ max: f.max }}`));
        if (!f.required && block.type === "questionnaire")
          button(m(msg("Skip")), () => change(null), answers[f.id] === null);
      }
      break;
    }
    case "comparison": {
      const selected = value as Record<string, string>;
      for (const row of page(block.criteria)) {
        section(row.id);
        text(row.label, true);
        block.options.forEach((o, i) =>
          button(
            `${o.label}: ${row.values[i]}`,
            () => update({ ...selected, [row.id]: o.id }),
            selected[row.id] === o.id,
          ),
        );
      }
      break;
    }
    case "draft": {
      const draft = value as {
        body: string;
        decisions: readonly { id: string; decision: string }[];
      };
      if (editable)
        field(block.title, draft.body, (body) => update({ ...draft, body }), true, "document");
      else text(draft.body, true);
      if (
        editable &&
        (draft.body !== block.body || block.revisions?.length || draft.decisions.length)
      ) {
        action(local.versions ? m(msg("Hide versions")) : m(msg("Versions")), () =>
          setLocal("versions", local.versions ? "" : "1"),
        );
        if (local.versions) {
          const versions = [
            { title: m(msg("Original")), body: block.body },
            ...(block.revisions ?? []),
          ];
          for (const [index, version] of versions.entries()) {
            section(`version:${index}`);
            action(version.title, () =>
              setLocal("preview", local.preview === String(index) ? "" : String(index)),
            );
            if (local.preview === String(index)) {
              text(version.body);
              button(m(msg("Restore version")), () => {
                update({ body: version.body, decisions: [] });
                setLocal("versions", "");
              });
            }
          }
        }
      }
      for (const s of block.suggestions ?? []) {
        section(`suggestion:${s.id}`);
        difference(s.before, s.after);
        const decided = draft.decisions.find((d) => d.id === s.id);
        if (decided?.decision === "reviewed") {
          text(m(msg("Reviewed")));
          continue;
        }
        const decide = (decision: string) =>
          update({
            body: decision === "accept" ? draft.body.replace(s.before, () => s.after) : draft.body,
            decisions: [...draft.decisions, { id: s.id, decision }],
          });
        button(
          m(msg("Accept")),
          () => decide("accept"),
          decided?.decision === "accept",
          !!decided ||
            !draft.body.includes(s.before) ||
            draft.body.indexOf(s.before) !== draft.body.lastIndexOf(s.before),
        );
        button(m(msg("Reject")), () => decide("reject"), decided?.decision === "reject", !!decided);
      }
      break;
    }
    case "diff": {
      const { changes } = value as ReviewAnswer["diff"];
      const batch = (decision: string) =>
        update({ changes: changes.map((c) => (c.decision ? c : { ...c, decision })) });
      text(
        m(
          msg`${{ reviewed: changes.filter((item) => item.decision).length }} of ${{ total: changes.length }} reviewed`,
        ),
      );
      if (changes.some((c) => !c.decision)) {
        button(m(msg("Accept remaining")), () => batch("accept"));
        button(m(msg("Reject remaining")), () => batch("reject"));
      }
      action(local.unresolved ? m(msg("Show all")) : m(msg("Unresolved only")), () =>
        setLocal("unresolved", local.unresolved ? "" : "1"),
      );
      for (const c of page(
        block.changes.filter(
          (c) => !local.unresolved || !changes.find((i) => i.id === c.id)?.decision,
        ),
      )) {
        section(c.id);
        text(c.title, true);
        difference(c.before, c.after);
        const item = changes.find((i) => i.id === c.id)!;
        const edit = (patch: Partial<typeof item>) =>
          update({ changes: changes.map((i) => (i.id === c.id ? { ...i, ...patch } : i)) });
        button(m(msg("Accept")), () => edit({ decision: "accept" }), item.decision === "accept");
        button(m(msg("Reject")), () => edit({ decision: "reject" }), item.decision === "reject");
        for (const note of item.lineComments ?? []) {
          const lines = note.start === note.end ? note.start : `${note.start}-${note.end}`;
          text(`${note.side === "after" ? "+" : "-"}${lines}: ${note.comment}`);
        }
        const commentKey = `comment:${c.id}`;
        if (editable && !item.comment && !local[commentKey])
          action(m(msg("Add comment")), () => setLocal(commentKey, "1"));
        else if (editable || item.comment)
          field(m(msg("Comment")), item.comment, (comment) => edit({ comment }), true);
      }
      break;
    }
    case "grid": {
      const grid = value as Grid;
      const sorted = Number(local.sort ?? -1);
      for (const [i, col] of block.columns.entries())
        action(`${col}${sorted === i ? " ↑" : ""}`, () =>
          setLocal("sort", String(sorted === i ? -1 : i)),
        );
      const list = filter(grid.rows, (r) => r.cells.join(" "));
      for (const row of page(
        sorted < 0
          ? list
          : [...list].sort((a, b) =>
              a.cells[sorted]!.localeCompare(b.cells[sorted]!, undefined, { numeric: true }),
            ),
        4,
      )) {
        section(row.id);
        button(
          row.id,
          () => update({ ...grid, selected: toggle(grid.selected, row.id) }),
          grid.selected.includes(row.id),
        );
        row.cells.forEach((cell, index) =>
          field(block.columns[index]!, cell, (s) =>
            update({
              ...grid,
              rows: grid.rows.map((r) =>
                r === row ? { ...r, cells: r.cells.map((v, i) => (index === i ? s : v)) } : r,
              ),
            }),
          ),
        );
      }
      break;
    }
    case "results":
    case "artifacts":
    case "timeline": {
      const selected = value as readonly string[];
      for (const item of page(
        filter<(typeof block.items)[number]>(
          block.items,
          (i) => i.title + " " + ("summary" in i ? i.summary : "group" in i ? i.group : ""),
        ),
      )) {
        section(item.id);
        if ("time" in item) {
          text(`${item.time} / ${item.group}`);
          text(item.title, true);
          text(item.detail);
        } else {
          button(item.title, () => update(toggle(selected, item.id)), selected.includes(item.id));

          if ("summary" in item) {
            text(item.summary);
            if (item.preview) text(item.preview);
            for (const f of item.facts ?? []) text(`${f.label}: ${f.value}`);
          } else {
            text(item.filename);
            action(local.preview === item.id ? m(msg("Hide preview")) : m(msg("Preview")), () =>
              setLocal("preview", local.preview === item.id ? "" : item.id),
            );
            if (local.preview === item.id) text(item.content);
          }
        }
        source(item.source);
      }
      break;
    }
    case "chart": {
      const data = block.rows ?? (values[block.gridId!] as Grid).rows;
      const series = block.series.filter((s) => !local.series || s.id === local.series);
      for (const s of block.series)
        action(s.label, () => setLocal("series", local.series === s.id ? "" : s.id));
      const magnitude = (s: string | undefined) =>
        Number.isFinite(Number(s)) ? Math.abs(Number(s)) : 0;
      const max = data.reduce(
        (max, row) => Math.max(max, ...series.map((s) => magnitude(row.cells[s.column]))),
        0,
      );
      for (const row of page(data)) {
        section(row.id);
        text(row.cells[block.labelColumn], true);
        for (const s of series) {
          const v = row.cells[s.column]!;
          current.push({
            type: "bar",
            label: `${s.label}: ${v} ${s.unit ?? ""}`,
            fraction: magnitude(v) / max || 0,
          });
        }
      }
      break;
    }
    case "metrics": {
      for (const item of page(block.items)) {
        section(item.id);
        text(`${item.label}: ${item.value} ${item.unit ?? ""}`, true);
        if (item.baseline !== undefined)
          text(
            `${item.baselineLabel ?? m(msg("Baseline"))}: ${item.baseline} (${item.value - item.baseline})`,
          );
        source(item.source);
        if (item.history.length) {
          action(m(msg("History")), () =>
            setLocal("history", local.history === item.id ? "" : item.id),
          );
          if (local.history === item.id)
            text(item.history.map((h) => `${h.label}: ${h.value}`).join("\n"));
        }
      }
      break;
    }
    case "board": {
      const plan = value as readonly Task[];
      text(m(msg("Plan only. Changes do not start or reassign work.")));
      for (const task of page(plan)) {
        const spec = block.tasks.find((t) => t.id === task.id)!;
        section(task.id);
        text(spec.title, true);
        if (spec.taskId)
          text(work.find((t) => t.taskId === spec.taskId)?.label ?? m(msg("Status unavailable")));
        const index = plan.indexOf(task);
        const move = (to: number) => {
          const next = [...plan];
          next.splice(index, 1);
          next.splice(to, 0, task);
          update(next);
        };
        button(m(msg("Move up")), () => move(index - 1), undefined, index === 0);
        button(m(msg("Move down")), () => move(index + 1), undefined, index === plan.length - 1);
        const edit = (patch: Partial<Task>) =>
          update(plan.map((t) => (t === task ? { ...t, ...patch } : t)));
        field(m(msg("Owner")), task.owner, (owner) => edit({ owner }));
        for (const [priority, label] of [
          ["high", m(msg("High"))],
          ["normal", m(msg("Normal"))],
          ["low", m(msg("Low"))],
        ] as const)
          button(label, () => edit({ priority }), task.priority === priority);
        if (block.tasks.length > 1) {
          if (editable)
            action(m(msg("Dependencies")), () =>
              setLocal("deps", local.deps === task.id ? "" : task.id),
            );
          for (const t of block.tasks)
            if (t.id !== task.id && (task.dependsOn.includes(t.id) || local.deps === task.id))
              button(
                t.title,
                () => edit({ dependsOn: toggle(task.dependsOn, t.id) }),
                task.dependsOn.includes(t.id),
              );
        }
      }
      break;
    }
    case "progress": {
      const tasks = work.filter((t) =>
        t.taskId
          ? (block.taskIds?.includes(t.taskId) ?? !block.runIds)
          : t.runId && block.runIds?.includes(t.runId),
      );
      for (const task of page(tasks)) {
        const key = task.taskId ? `task:${task.taskId}` : `run:${task.runId}`;
        section(key);
        text(task.label, true);
        if (editable && task.action) current.push(task.action);
        if (task.logs.length) {
          const expanded = local.logs === key;
          action(expanded ? m(msg("Hide logs")) : m(msg("Show logs")), () =>
            setLocal("logs", expanded ? "" : key),
          );
          if (expanded) text(task.logs.join("\n\n"));
        }
      }
      break;
    }
    case "tree": {
      const tree = value as { nodes: readonly Node[]; selected: readonly string[] };
      for (const n of page(filter(tree.nodes, (n) => n.name))) {
        section(n.id);
        const parent = tree.nodes.find((i) => i.id === n.parentId);
        text(parent?.name);
        button(
          n.name,
          () => update({ ...tree, selected: toggle(tree.selected, n.id) }),
          tree.selected.includes(n.id),
        );

        const edit = (patch: Partial<Node>) =>
          update({ ...tree, nodes: tree.nodes.map((i) => (i === n ? { ...n, ...patch } : i)) });
        if (editable && tree.selected.includes(n.id)) {
          field(m(msg("Name")), n.name, (name) => edit({ name }));
          button(m(msg("Move to root")), () => edit({ parentId: null }));
          for (const id of tree.selected)
            if (id !== n.id)
              button(
                m(msg`Move under ${{ name: tree.nodes.find((i) => i.id === id)!.name }}`),
                () => edit({ parentId: id }),
              );
        }
      }
      break;
    }
    case "canvas": {
      const canvas = value as {
        nodes: readonly { id: string; x: number; y: number; comment: string }[];
      };
      for (const n of page(canvas.nodes)) {
        section(n.id);
        const spec = block.nodes.find((i) => i.id === n.id)!;
        text(spec.title, true);
        text(spec.detail);
        for (const edge of block.edges.filter((e) => e.from === n.id))
          text(`${edge.label ?? ""} → ${block.nodes.find((i) => i.id === edge.to)?.title}`);
        const edit = (patch: Partial<typeof n>) =>
          update({ nodes: canvas.nodes.map((i) => (i === n ? { ...n, ...patch } : i)) });
        for (const axis of ["x", "y"] as const) {
          text(`${axis}: ${Math.round(n[axis] * 100)}%`);
          for (const d of [-1, 1])
            button(`${axis} ${d === 1 ? "+" : "-"}5%`, () =>
              edit({ [axis]: Math.max(0, Math.min(1, n[axis] + d * 0.05)) }),
            );
        }
        field(m(msg("Comment")), n.comment, (comment) => edit({ comment }));
      }
      break;
    }
    case "annotation":
    case "gallery": {
      const data = value as {
        favorites?: readonly string[];
        ranges?: readonly Range[];
        marks: readonly Mark[];
      };
      const nextId = (list: readonly Note[]) => {
        let i = 1;
        while (list.some((n) => n.id === `note-${i}`)) i++;
        return `note-${i}`;
      };
      const note = {
        id: nextId([...(data.ranges ?? []), ...data.marks]),
        resolved: false,
        comment: "",
      };
      if (block.type === "annotation" && block.text) {
        text(block.text);
        button(m(msg("Add text range")), () =>
          update({
            ...data,
            ranges: [...data.ranges!, { ...note, start: 0, end: block.text!.length }],
          }),
        );
        for (const r of data.ranges!) {
          section(`range:${r.id}`);
          const edit = (patch: Partial<Range>) =>
            update({
              ...data,
              ranges: data.ranges!.map((i) => (i === r ? { ...r, ...patch } : i)),
            });
          text(block.text.slice(r.start, r.end), true);
          for (const key of ["start", "end"] as const)
            field(key === "start" ? m(msg("Start")) : m(msg("End")), String(r[key]), (s) => {
              if (/^\d*$/.test(s)) edit({ [key]: Number(s) });
            });
          field(m(msg("Comment")), r.comment, (comment) => edit({ comment }));
          button(m(msg("Resolved")), () => edit({ resolved: !r.resolved }), r.resolved);
          button(m(msg("Remove")), () =>
            update({ ...data, ranges: data.ranges!.filter((i) => i !== r) }),
          );
        }
      }
      const images = block.type === "gallery" ? block.images : block.image ? [block.image] : [];
      const trusted = images.filter((image) =>
        messages?.some((message) =>
          message.attachments?.some(
            (a) =>
              a.id === image.attachmentId &&
              (a.type === "image" || (a.type === "file" && imageMimeType(a) !== null)),
          ),
        ),
      );
      if (data.favorites && images.length) {
        text(m(msg`${{ count: data.favorites.length }} of ${{ total: images.length }} selected`));
        if (data.favorites.length || local.selected)
          action(local.selected ? m(msg("Show all")) : m(msg("Selected only")), () =>
            setLocal("selected", local.selected ? "" : "1"),
          );
      }
      const visible = local.selected
        ? images.filter((i) => data.favorites?.includes(i.id))
        : images;
      for (const image of images.length ? page(visible, 3) : []) {
        section(`image:${image.id}`);
        if (trusted.includes(image))
          current.push({
            type: "image",
            attachmentId: image.attachmentId,
            label: image.alt,
            images: trusted,
          });
        else {
          text(image.alt);
          text(messages ? m(msg("Image unavailable")) : m(msg("Loading image…")));
        }
        if (data.favorites)
          button(
            data.favorites.includes(image.id) ? m(msg("Selected")) : m(msg("Select")),
            () => update({ ...data, favorites: toggle(data.favorites!, image.id) }),
            data.favorites.includes(image.id),
          );
        if (trusted.includes(image))
          button(m(msg("Add pin")), () =>
            update({
              ...data,
              marks: [
                ...data.marks,
                { ...note, imageId: image.id, x: 0.5, y: 0.5, width: 0, height: 0 },
              ],
            }),
          );
        for (const mark of data.marks.filter((i) => i.imageId === image.id)) {
          section(`mark:${mark.id}`);
          const edit = (patch: Partial<Mark>) =>
            update({
              ...data,
              marks: data.marks.map((i) => (i === mark ? { ...mark, ...patch } : i)),
            });
          for (const key of ["x", "y", "width", "height"] as const)
            field(`${key} (%)`, String(Math.round(mark[key] * 100)), (s) => {
              if (/^\d*$/.test(s)) edit({ [key]: Number(s) / 100 });
            });
          field(m(msg("Comment")), mark.comment, (comment) => edit({ comment }));
          button(m(msg("Resolved")), () => edit({ resolved: !mark.resolved }), mark.resolved);
          button(m(msg("Remove")), () =>
            update({ ...data, marks: data.marks.filter((i) => i !== mark) }),
          );
        }
      }
      break;
    }
  }
  return rows.filter((row) => row.controls.length);
}
