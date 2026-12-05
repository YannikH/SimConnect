// Maths nodes. Structural only: inputs, outputs and widgets so they can be wired up. Their values
// come from the host while a graph runs (window.dcs.setNodeValues).

import { NODE_TYPES } from "../../../Schema";
import { SingleValueNode } from "./CustomNode";

class TwoInputNode extends SingleValueNode {
  constructor() {
    super();
    this.addInput("A", "number");
    this.addInput("B", "number");
    this.addOutput("Out", "number");
  }
}

class NumberNode extends SingleValueNode {
  static title = "Number";
  title = "Number";
  constructor() {
    super();
    this.addWidget("number", "Value", this.properties["value"] ?? 0, (val: number) => this.setProperty("value", val), {
      property: "value",
    });
    this.addOutput("Out", "number");
  }
}

class AddNode extends TwoInputNode {
  static title = "Add";
  title = "Add";
}

class SubtractNode extends TwoInputNode {
  static title = "Subtract";
  title = "Subtract";
}

class MultiplyNode extends TwoInputNode {
  static title = "Multiply";
  title = "Multiply";
}

class DivideNode extends TwoInputNode {
  static title = "Divide";
  title = "Divide";
}

class ClampNode extends SingleValueNode {
  static title = "Clamp";
  title = "Clamp";
  constructor() {
    super();
    this.addInput("In", "number");
    this.addInput("Min", "number");
    this.addInput("Max", "number");
    this.addOutput("Out", "number");
  }
}

class FormulaNode extends SingleValueNode {
  static title = "Formula";
  title = "Formula";
  constructor() {
    super();
    this.addInput("A", "number");
    this.addInput("B", "number");
    this.addOutput("Out", "number");
    this.properties = { operation: "a * 2" };
    this.addWidget("text", "Formula", this.properties["operation"], (val: string) => this.setProperty("operation", val), {
      property: "operation",
    });
  }
}

export const MATHS_NODE_CLASSES = [
  [NODE_TYPES.number, NumberNode],
  [NODE_TYPES.add, AddNode],
  [NODE_TYPES.subtract, SubtractNode],
  [NODE_TYPES.multiply, MultiplyNode],
  [NODE_TYPES.divide, DivideNode],
  [NODE_TYPES.clamp, ClampNode],
  [NODE_TYPES.formula, FormulaNode],
] as const;
