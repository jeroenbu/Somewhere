// Browser tests only. Record calls that would go to Google.
window.calls = { libraries: 0, panoramas: 0, viewers: 0 };
export function setOptions() {}
export async function importLibrary() {
  window.calls.libraries++;
}
window.google = {
  maps: {
    StreetViewSource: { OUTDOOR: "outdoor" },
    StreetViewService: class {
      async getPanorama({ pano }) {
        window.calls.panoramas++;
        window.calls.requestedPano = pano;
        if (pano === "missing") throw Error("ZERO_RESULTS");
        if (pano === "unauthorized") window.gm_authFailure();
        return { data: { imageDate: "2018-05", location: {
          latLng: { toJSON: () => ({ lat: 52, lng: 4 }) }, pano: "test",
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
      setPano(pano) { this.pano = pano; }
      getPano() { return this.pano; }
      setPov(pov) { this.pov = pov; }
      getPov() { return this.pov; }
      setZoom(zoom) { this.zoom = zoom; }
      getZoom() { return this.zoom; }
      setVisible(visible) { this.visible = visible; }
      getVisible() { return this.visible; }
    },
    Map: class {
      constructor(element) {
        this.element = element;
      }
      addListener(event, listener) {
        this.element.addEventListener(event, () =>
          listener({ latLng: { toJSON: () => ({ lat: 0, lng: 0 }) } }),
        );
      }
      setCenter() {}
      setZoom() {}
      fitBounds() {}
    },
    Marker: class { setMap() {} },
    Circle: class {
      constructor({ radius }) { window.calls.radius = radius; }
      setMap() { window.calls.radius = 0; }
    },
    LatLngBounds: class { extend() { return this; } },
  },
};
