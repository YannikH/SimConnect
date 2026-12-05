// Connected TRC gauges: the list the host reports, manual test values, simulated disconnects and
// rescans. Also keeps the gauge picker on gauge nodes in step with what is connected.

import { GaugeChoiceLabel } from "../Core/Gauges";
import type { GaugeList } from "../Schema";
import { Store } from "../Util/Store";
import type { GraphEnginePort } from "./Ports/GraphEnginePort";
import type { HostPort } from "./Ports/HostPort";

export type GaugesState = {
  /** Undefined until the host has reported the gauges once. */
  gauges: GaugeList | undefined;
};

export class GaugeService {
  readonly store = new Store<GaugesState>({ gauges: undefined });
  private readonly host: HostPort;

  constructor(host: HostPort, engine: GraphEnginePort) {
    this.host = host;
    host.On("gauges", (gauges) => {
      this.store.update({ gauges });
      engine.SetGaugeChoices(
        gauges.map((g) => ({ gaugeId: g.productID, gaugeType: g.gaugeType, label: GaugeChoiceLabel(g.gaugeType, g.productID, true) })),
      );
    });
  }

  /** Sends values straight to a gauge, bypassing any graph. */
  SendTest(gaugeType: string, gaugeId: number, values: Record<string, number>): void {
    this.host.Send({ type: "GaugeChanged", data: { ...values, gaugeType, gaugeId } });
  }

  /** Closes the gauge as if it was unplugged; a rescan finds it again. */
  SimulateDisconnect(gaugeId: number): void {
    this.host.Send({ type: "DropGauge", data: { gaugeId } });
  }

  Rescan(): void {
    this.host.Send({ type: "RescanGauges" });
  }
}
