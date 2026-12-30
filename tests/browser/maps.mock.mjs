// Browser tests only. Record calls that would go to Google.
window.calls = { libraries: 0, panoramas: 0, viewers: 0, maps: 0, labels: [], fits: 0 };
export function setOptions() {}
export async function importLibrary() {
  window.calls.libraries++;
}
window.google = {
  maps: {
    SymbolPath: { CIRCLE: 0 },
    StreetViewSource: { GOOGLE: "google", OUTDOOR: "outdoor" },
    StreetViewService: class {
      async getPanorama({ pano, location, sources, preference }) {
        window.calls.panoramas++;
        window.calls.search = location;
        if (location) (window.calls.searches ??= []).push({ location, sources, preference });
        window.calls.requestedPano = pano;
        if (location && window.searchPlan?.length) {
          const step = window.searchPlan.shift();
          if (step === "hang") await new Promise(() => {});
          if (step) throw Error(step);
        }
        if (location && window.failSearches > 0) {
          window.failSearches--;
          throw Error(window.searchFailure ?? "ZERO_RESULTS");
        }
        if (pano === "missing") throw Error("ZERO_RESULTS");
        if (pano === "unauthorized") window.gm_authFailure();
        if (window.delayJump) {
          window.delayJump = false;
          await new Promise(resolve => { window.completeJump = resolve; });
        }
        // An ID made below leads back to its place, also for a guest who only got the ID.
        if (pano?.startsWith("{")) location = JSON.parse(pano);
        const regional = preference === "nearest";
        const outside = window.outside > 0;
        if (outside) window.outside--;
        const isolated = window.isolated > 0;
        if (isolated) window.isolated--;
        return { data: { links: isolated ? [] : [{ pano: "adjacent" }], location: {
          latLng: { toJSON: () => outside ? { lat: 52.09057, lng: 5.09694 } : regional || window.useSearch || pano?.startsWith("{") ? location : window.testActual ?? { lat: 52, lng: 4 } },
          // Every place has its own ID, as at Google.
          pano: window.testPano ?? (regional || window.useSearch || pano?.startsWith("{") ? JSON.stringify(location) : "test"),
        } } };
      }
    },
    StreetViewPanorama: class {
      constructor(element, options) {
        window.calls.viewers++;
        window.calls.movement = [options.clickToGo, options.linksControl];
        this.setPano(options.pano);
        this.setPov(options.pov);
        this.setZoom(options.zoom);
        this.setVisible(options.visible);
        window.mockStreet = this;
      }
      addListener(event, callback) {
        if (event === "pano_changed") this.onPano = callback;
        return { remove: () => { this.onPano = undefined; } };
      }
      setPano(pano) { this.pano = pano; this.onPano?.(); }
      getPano() { return this.pano; }
      getPosition() { return { toJSON: () => this.pano.startsWith("{") ? JSON.parse(this.pano) : { lat: 52, lng: 4 } }; }
      setPov(pov) { this.pov = pov; }
      getPov() { return this.pov; }
      setZoom(zoom) { this.zoom = zoom; }
      getZoom() { return this.zoom; }
      setVisible(visible) { this.visible = visible; }
      getVisible() { return this.visible; }
    },
    Map: class {
      constructor(element, options) {
        window.calls.maps++;
        window.calls.mapOptions = options;
        this.element = element;
      }
      addListener(event, listener) {
        this.element.addEventListener(event, () =>
          listener({ latLng: { toJSON: () => window.testMapClick ?? { lat: 0, lng: 0 } } }),
        );
      }
      getBounds() { return window.testView && { toJSON: () => window.testView }; }
      setCenter() {}
      setZoom() {}
      fitBounds(bounds) { window.calls.fits++; window.calls.fitted = [this.element.clientWidth, this.element.clientHeight]; window.calls.bounds = bounds.points ?? bounds; }
    },
    Marker: class {
      constructor({ label, position }) {
        window.calls.labels.push(label?.text ?? label);
        (window.calls.markers ??= new Map()).set(this, position);
      }
      setMap(map) { if (!map) window.calls.markers.delete(this); }
    },
    Polyline: class {
      constructor({ path }) { (window.calls.lines ??= new Map()).set(this, path); }
      setMap(map) { if (!map) window.calls.lines.delete(this); }
    },
    Circle: class {
      constructor({ radius }) { window.calls.radius = radius; }
      setMap() { window.calls.radius = 0; }
    },
    LatLngBounds: class { points = []; extend(point) { this.points.push(point); return this; } },
  },
};
