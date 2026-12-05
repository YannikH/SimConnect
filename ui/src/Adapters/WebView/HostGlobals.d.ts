// The globals the WebView2 host calls into (ExecuteScriptAsync) and posts through.
// Only Adapters/WebView may use them (eslint no-restricted-properties).

export {};

declare global {
  interface Window {
    chrome: {
      webview: { postMessage: (content: unknown) => void } | undefined;
    };
    dcs: {
      setData: (address: number, data: number) => void;
      onBiosConfig: (name: string, data: unknown) => void;
      setGraphList: (names: unknown) => void;
      onGraphLoaded: (name: unknown, data: unknown) => void;
      onGraphSaved: (name: unknown) => void;
      onGraphActivated: (name: unknown) => void;
      onGraphDeactivated: () => void;
      setNodeValues: (values: unknown) => void;
      onBiosFeed: (data: unknown) => void;
    };
    trc: {
      setGauges: (data: unknown) => void;
      onGaugeUpdate: (data: unknown) => void;
      onDebugLog: (data: unknown) => void;
    };
    dcsBios: {
      onState: (data: unknown) => void;
      onSetup: (data: unknown) => void;
      setPorts: (data: unknown) => void;
      onLog: (data: unknown) => void;
      onLogCleared: () => void;
      onCaptures: (data: unknown) => void;
      onOutputs: (data: unknown) => void;
      onNotice: (data: unknown) => void;
      onCapturePicked: (data: unknown) => void;
      onCommand: (data: unknown) => void;
    };
    appWindow: {
      onState: (data: unknown) => void;
    };
  }
}
