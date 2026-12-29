// Alleen voor smoke.mjs. Houd bij wanneer de app Google zou aanroepen.
window.calls = { libraries: 0, panoramas: 0 };
export function setOptions() {}
export async function importLibrary() {
  window.calls.libraries++;
}
window.google = {
  maps: {
    StreetViewSource: { OUTDOOR: "outdoor" },
    StreetViewService: class {
      async getPanorama({ location }) {
        window.calls.panoramas++;
        return { data: { imageDate: "2018-05", location: { latLng: { toJSON: () => location }, pano: "test" } } };
      }
    },
    StreetViewPanorama: class {
      constructor(element, options) {
        window.calls.movement = [options.clickToGo, options.linksControl];
      }
      setPano() {}
      setPov() {}
      setZoom() {}
      setVisible() {}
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
