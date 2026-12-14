import { DataGridValue, type AgentCardValues, type DataBlock } from "@t3tools/contracts";
import * as Schema from "effect/Schema";
import { T } from "gt-react";
import { DataChart, Metrics } from "./DataChart";
import { DataGrid } from "./DataGrid";
import { DataList } from "./DataList";

const isGrid = Schema.is(DataGridValue);
const isSelection = Schema.is(Schema.Array(Schema.String));
type Props = {
  block: DataBlock;
  value: Schema.Json;
  values: AgentCardValues;
  onChange: (value: Schema.Json) => void;
  focused: boolean;
  readOnly: boolean;
};

export function Data(props: Props) {
  return (
    <div className="min-w-0 px-4 py-3 text-sm leading-5 wrap-anywhere">
      <Content {...props} />
    </div>
  );
}
function Content({ block, value, values, focused, onChange, readOnly }: Props) {
  switch (block.type) {
    case "grid":
      if (isGrid(value))
        return (
          <DataGrid
            block={block}
            value={value}
            onChange={onChange}
            focused={focused}
            readOnly={readOnly}
          />
        );
      break;
    case "chart": {
      const linked = block.gridId === undefined ? undefined : values[block.gridId];
      const rows = block.rows ?? (isGrid(linked) ? linked.rows : undefined);
      if (rows) return <DataChart block={block} rows={rows} focused={focused} />;
      break;
    }
    case "metrics":
      return <Metrics block={block} />;
    case "results":
    case "timeline":
    case "artifacts":
      if (block.type === "timeline" || isSelection(value))
        return (
          <DataList
            block={block}
            selected={isSelection(value) ? value : []}
            onChange={onChange}
            readOnly={readOnly}
            focused={focused}
          />
        );
      break;
  }
  return (
    <p role="alert">
      <T>Card data is unavailable.</T>
    </p>
  );
}
