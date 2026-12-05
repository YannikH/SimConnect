// Base class of every node in the editor: reports widget edits as graph changes and draws live
// values as small chips beside the node's outputs.

import { LGraphNode, LiteGraph } from "litegraph.js";
import { LOOK } from "../Look";

export class CustomNode extends LGraphNode {
  // Not part of litegraph's typed API, but it calls this by duck-typed convention whenever any
  // widget's value changes (typing/dragging/toggling). Bubbling it up to graph.afterChange()
  // lets the engine report the edit, so a running graph is re-sent to the host.
  onWidgetChanged(): void {
    this.graph?.afterChange();
  }

  /** Draws `value` in a chip to the right of output `slot`. */
  writeOutputText(ctx: CanvasRenderingContext2D, slot: number, value: string) {
    const initialFill = ctx.fillStyle;
    const padding = 4;
    const lineHeight = LiteGraph.NODE_SLOT_HEIGHT;
    const x = this.size[0] + 8;
    const y = lineHeight * slot + 2;
    const width = ctx.measureText(value).width + padding * 2;
    ctx.fillStyle = LOOK.valueChip;
    ctx.beginPath();
    ctx.roundRect(x, y, width, lineHeight - 4, 3);
    ctx.fill();
    ctx.fillStyle = LOOK.valueText;
    ctx.fillText(value, x + padding, y + lineHeight - 8);
    ctx.fillStyle = initialFill;
  }
}

/** Draws output 0 as a number with four decimals; shared by nodes with one numeric output. */
export class SingleValueNode extends CustomNode {
  override onDrawForeground(ctx: CanvasRenderingContext2D): void {
    const value = this.getOutputData(0) ?? 0;
    this.writeOutputText(ctx, 0, Number(value).toFixed(4));
  }
}
