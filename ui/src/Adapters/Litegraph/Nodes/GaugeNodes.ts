// Gauge nodes: one per TRC gauge type. Each picks its gauge from the connected ones; the choice
// is stored as `properties.gaugeId` (the USB product ID), which is what the host reads.
// They compute nothing - the graph only ever runs on the host (GraphRunner).

import type { IWidget } from "litegraph.js";
import { NODE_TYPES } from "../../../Schema";
import type { GaugeChoice } from "../../../Services/Ports/GraphEnginePort";
import { LOOK } from "../Look";
import { CustomNode } from "./CustomNode";

// The gauges to offer, set by LitegraphEngineAdapter. Shared by all gauge nodes, like litegraph's
// own node registry.
let gaugeChoices: GaugeChoice[] = [];

export const SetGaugeChoices = (choices: GaugeChoice[]): void => {
  gaugeChoices = choices;
};

const missingLabel = (gaugeId: number) => `ID ${gaugeId} (not connected)`;

// Wide enough for "Gauge" plus a label like "Heading indicator · 4002".
const MIN_WIDTH = 300;

export abstract class GaugeNode extends CustomNode {
  abstract readonly gaugeType: string;
  private gaugeWidget?: IWidget;

  protected addGaugePicker() {
    this.color = LOOK.title.gauge;
    this.addProperty("gaugeId", 0, "number");
    this.gaugeWidget = this.addWidget(
      "combo",
      "Gauge",
      this.currentLabel(),
      (label: string) => {
        const choice = this.choices().find((c) => c.label === label);
        if (choice) this.setProperty("gaugeId", choice.gaugeId);
      },
      { values: () => this.pickerValues() },
    );
  }

  override computeSize(): [number, number] {
    const [width, height] = super.computeSize();
    return [Math.max(width, MIN_WIDTH), height];
  }

  private gaugeId(): number {
    return Math.round(Number(this.properties["gaugeId"] ?? 0));
  }

  private choices(): GaugeChoice[] {
    return gaugeChoices.filter((c) => c.gaugeType === this.gaugeType);
  }

  private currentLabel(): string {
    return this.choices().find((c) => c.gaugeId === this.gaugeId())?.label ?? missingLabel(this.gaugeId());
  }

  private pickerValues(): string[] {
    const labels = this.choices().map((c) => c.label);
    return labels.includes(this.currentLabel()) ? labels : [this.currentLabel(), ...labels];
  }

  /** Shows the label for the stored gauge ID, e.g. after loading or when gauges come and go. */
  refreshGaugeLabel() {
    if (this.gaugeWidget) this.gaugeWidget.value = this.currentLabel();
    // Graphs saved before the picker existed have narrower gauge nodes.
    if (this.size[0] < MIN_WIDTH) this.size = [MIN_WIDTH, Math.max(this.size[1], this.computeSize()[1])];
    this.setDirtyCanvas(true, false);
  }

  /** Picks the first connected gauge of this type; used for nodes people add, not loaded ones. */
  pickDefaultGauge() {
    const first = this.choices()[0];
    if (first) this.properties["gaugeId"] = first.gaugeId;
    this.refreshGaugeLabel();
  }

  override onConfigure(): void {
    this.refreshGaugeLabel();
  }
}

export class GeneralGaugeNode extends GaugeNode {
  static title = "General gauge";
  title = "General gauge";
  readonly gaugeType = "General";
  constructor() {
    super();
    this.addGaugePicker();
    this.addInput("Servo1", "number");
    this.addInput("Servo2", "number");
    this.addInput("Light", "number");
  }
}

export class AltimeterNode extends GaugeNode {
  static title = "Altimeter";
  title = "Altimeter";
  readonly gaugeType = "Altimeter";
  constructor() {
    super();
    this.addGaugePicker();
    this.addInput("Altitude (ft)", "number");
    this.addInput("Light", "number");
    this.addWidget("button", "+1000 ft", undefined, () => this.sendAdjust(1));
    this.addWidget("button", "−1000 ft", undefined, () => this.sendAdjust(-1));
  }

  /** Set by the engine: sends a one-off altimeter adjustment to the host. */
  static onAdjust: (gaugeId: number, altitude: number, light: number, adjust: number) => void = () => {};

  // A manual one-off action, independent of graph execution (which only ever runs on the host).
  private sendAdjust(adjust: number) {
    AltimeterNode.onAdjust(
      Math.round(Number(this.properties["gaugeId"] ?? 0)),
      Math.round(this.getInputData(0, true) ?? 0),
      Math.round(this.getInputData(1, true) ?? 0),
      adjust,
    );
  }
}

export class HeadingIndicatorNode extends GaugeNode {
  static title = "Heading indicator";
  title = "Heading indicator";
  readonly gaugeType = "HeadingIndicator";
  constructor() {
    super();
    this.addGaugePicker();
    this.addInput("Direction", "number");
    this.addInput("Light", "number");
  }
}

export const GAUGE_NODE_CLASSES = [
  [NODE_TYPES.generalGauge, GeneralGaugeNode],
  [NODE_TYPES.altimeter, AltimeterNode],
  [NODE_TYPES.headingIndicator, HeadingIndicatorNode],
] as const;
