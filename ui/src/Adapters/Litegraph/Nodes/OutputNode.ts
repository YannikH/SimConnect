// DCS-BIOS output nodes: one node type per integer output of each aircraft, registered as
// DCS/<aircraft>/<category>/<identifier>. They show the live value from DCS-BIOS, or the value the
// host computed while a graph using them runs.

import { LiteGraph } from "litegraph.js";
import { OutputNodeType, type BiosAircraftV1, type IntegerOutputV1 } from "../../../Schema";
import { LOOK } from "../Look";
import { CustomNode } from "./CustomNode";

export class OutputNode extends CustomNode {
  aircraft!: string;
  category!: string;
  biosOutput!: IntegerOutputV1;

  initOutputs() {
    this.color = LOOK.title.dcs;
    this.addOutput("Raw value", "number");
    this.addOutput(`Max value (${this.biosOutput.max_value})`, "number");
    this.addOutput("Value", "number");
    this.size = this.computeSize();
  }

  override onAdded(): void {
    this.size = this.computeSize();
    this.setDirtyCanvas(true, true);
  }

  /** Sets the outputs from a raw DCS-BIOS value at this node's address. */
  showBiosValue(value: number) {
    const output = this.biosOutput;
    // Same formula as GraphRunner.ApplyOutputValue on the host (shift_by is not applied there
    // either); change both together.
    const raw = value & output.mask;
    this.setOutputData(0, raw);
    this.setOutputData(1, output.max_value);
    this.setOutputData(2, output.max_value !== 0 ? raw / output.max_value : 0);
  }

  // Reads via getOutputData() so it shows whichever source set the outputs last: live DCS-BIOS
  // data or values pushed by the host while a graph using this node runs.
  override onDrawForeground(ctx: CanvasRenderingContext2D): void {
    this.writeOutputText(ctx, 0, `${this.getOutputData(0) ?? 0}`);
    this.writeOutputText(ctx, 2, Number(this.getOutputData(2) ?? 0).toFixed(4));
  }
}

const registerOutputNode = (aircraft: string, category: string, output: IntegerOutputV1) => {
  if (!output.address_identifier) return;
  const identifier: string = output.address_identifier;
  const type = OutputNodeType(aircraft, category, identifier);
  if (LiteGraph.registered_node_types[type]) return;
  const NewNode = class extends OutputNode {
    title = identifier;
    aircraft = aircraft;
    category = category;
    biosOutput = output;
    constructor() {
      super();
      this.properties = { category, output };
      this.initOutputs();
    }
  };
  NewNode.title = identifier;
  LiteGraph.registerNodeType(type, NewNode);
};

/** Registers a node type for every integer output of an aircraft that has an identifier. */
export const RegisterOutputNodes = (aircraft: string, config: BiosAircraftV1): void => {
  for (const [category, controls] of Object.entries(config)) {
    for (const control of Object.values(controls)) {
      for (const output of control.outputs) {
        if (output.type === "integer") registerOutputNode(aircraft, category, output);
      }
    }
  }
};
