// Ambient globals injected by the htmlwidgets framework at render time. They are
// used as globals, never bundled (see esbuild.js).
declare const HTMLWidgets: {
  widget: (w: unknown) => void;
  shinyMode?: boolean; // true only inside a live Shiny app (gates the Shiny.* calls)
  // Resolve a mounted widget instance (the object its factory returned) by CSS
  // selector; used by the server->client proxy to find the widget to drive.
  find?: (selector: string) => import("./types").WidgetInstance | null;
};

// true in the test bundle (tests/bundle), false in the shipped one: esbuild's
// `define` sets it, so the test seams are dropped from the shipped bundle.
declare const __VW_TEST__: boolean;

// earcut (bundled; ships no types): polygon triangulation for the WebGL
// painter's fills.
declare module "earcut" {
  export default function earcut(data: ArrayLike<number>, holeIndices?: ArrayLike<number>, dim?: number): number[];
}
