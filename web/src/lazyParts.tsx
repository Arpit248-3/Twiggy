// Code-split wrappers for the heavy parts that are not on screen at first paint:
// the three Leaflet maps, the "How it works" page and the Inspect Genie drawer.
// Each export keeps the name and props of the component it wraps, so a caller only
// changes its import path. The real module is fetched the first time it is rendered.
import { Component, lazy, Suspense, useState, type ComponentProps, type ReactNode } from "react";
import { tr } from "./i18n";
// The stylesheets stay in the first CSS file, at the place they always had in the
// cascade. Left to the lazy chunks they would load after themes.css and could win
// over the app's own overrides of the Leaflet defaults.
import "leaflet/dist/leaflet.css";
import "./orderTrack.css";

const MapLocationPickerLazy = lazy(() => import("./MapLocationPicker").then((m) => ({ default: m.MapLocationPicker })));
const OrderTrackMapLazy = lazy(() => import("./OrderTrackMap").then((m) => ({ default: m.OrderTrackMap })));
const OrderRouteDisclosureLazy = lazy(() => import("./OrderTrackMap").then((m) => ({ default: m.OrderRouteDisclosure })));
const CityKitchensMapLazy = lazy(() => import("./CityKitchensMap").then((m) => ({ default: m.CityKitchensMap })));
const HowItWorksLazy = lazy(() => import("./HowItWorks").then((m) => ({ default: m.HowItWorks })));
const AgentOpsDrawerLazy = lazy(() => import("./AgentOpsDrawer").then((m) => ({ default: m.AgentOpsDrawer })));

// A chunk can fail to load: the network drops, or a new deploy has replaced the
// hashed files while this tab was open. Without a boundary that error unmounts the
// whole app. Keep the failure inside the part that needed the chunk and offer a
// reload, which fetches the current build.
class ChunkBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="notice" role="alert">
        {tr("common.load_failed", "This part could not load. The app may have been updated.")}{" "}
        <button type="button" onClick={() => location.reload()}>
          {tr("common.reload", "Reload")}
        </button>
      </div>
    );
  }
}

// Holds the map's place while its chunk loads, so the panel does not jump.
function MapFallback({ height }: { height: number }) {
  return <div aria-busy="true" style={{ minHeight: height, borderRadius: 16, background: "var(--quiet)" }} />;
}

export function MapLocationPicker(props: ComponentProps<typeof MapLocationPickerLazy>) {
  return (
    <ChunkBoundary>
      <Suspense fallback={<MapFallback height={220} />}>
        <MapLocationPickerLazy {...props} />
      </Suspense>
    </ChunkBoundary>
  );
}

export function OrderTrackMap(props: ComponentProps<typeof OrderTrackMapLazy>) {
  return (
    <ChunkBoundary>
      <Suspense fallback={<MapFallback height={props.compact ? 200 : 240} />}>
        <OrderTrackMapLazy {...props} />
      </Suspense>
    </ChunkBoundary>
  );
}

export function OrderRouteDisclosure(props: ComponentProps<typeof OrderRouteDisclosureLazy>) {
  return (
    <ChunkBoundary>
      <Suspense fallback={null}>
        <OrderRouteDisclosureLazy {...props} />
      </Suspense>
    </ChunkBoundary>
  );
}

export function CityKitchensMap(props: ComponentProps<typeof CityKitchensMapLazy>) {
  return (
    <ChunkBoundary>
      <Suspense fallback={<MapFallback height={320} />}>
        <CityKitchensMapLazy {...props} />
      </Suspense>
    </ChunkBoundary>
  );
}

export function HowItWorks(props: ComponentProps<typeof HowItWorksLazy>) {
  return (
    <ChunkBoundary>
      <Suspense fallback={null}>
        <HowItWorksLazy {...props} />
      </Suspense>
    </ChunkBoundary>
  );
}

// The drawer renders nothing while closed, so its chunk is only fetched on the
// first open. After that it stays mounted, because it restores focus on close.
export function AgentOpsDrawer(props: ComponentProps<typeof AgentOpsDrawerLazy>) {
  const [wanted, setWanted] = useState(props.open);
  if (props.open && !wanted) setWanted(true);
  if (!wanted) return null;
  return (
    <ChunkBoundary>
      <Suspense fallback={null}>
        <AgentOpsDrawerLazy {...props} />
      </Suspense>
    </ChunkBoundary>
  );
}
