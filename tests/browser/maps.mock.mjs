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
        if (location && window.failSearches > 0) {
          window.failSearches--;
          throw Error(window.searchFailure ?? "ZERO_RESULTS");
        }
        if (pano === "missing") throw Error("ZERO_RESULTS");
        if (pano === "unauthorized") window.gm_authFailure();
        const regional = preference === "nearest";
        const outside = window.outside > 0;
        if (outside) window.outside--;
        const isolated = window.isolated > 0;
        if (isolated) window.isolated--;
        return { data: { links: isolated ? [] : [{ pano: "adjacent" }], location: {
          latLng: { toJSON: () => outside ? { lat: 52.09057, lng: 5.09694 } : regional || window.useSearch ? location : window.testActual ?? { lat: 52, lng: 4 } },
          pano: regional ? JSON.stringify(location) : "test",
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
          listener({ latLng: { toJSON: () => ({ lat: 0, lng: 0 }) } }),
        );
      }
      setCenter() {}
      setZoom() {}
      fitBounds() { window.calls.fits++; }
    },
    Marker: class {
      constructor({ label }) { window.calls.labels.push(label); }
      setMap() {}
    },
    Circle: class {
      constructor({ radius }) { window.calls.radius = radius; }
      setMap() { window.calls.radius = 0; }
    },
    LatLngBounds: class { extend() { return this; } },
  },
};
