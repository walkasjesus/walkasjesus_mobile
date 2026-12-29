import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';

const template = readFileSync(new URL('../backend/core/templates/core/group_map.html', import.meta.url), 'utf8');
const scripts = [...template.matchAll(/<script nonce="{{ nonce }}">([\s\S]*?)<\/script>/g)].map(match => match[1]);

function renderMap({ groups = [], clusterPlugin = true } = {}) {
  const messages = [];
  const markers = [];
  const elements = {
    groups: { textContent: JSON.stringify(groups) },
    copy: { textContent: JSON.stringify({
      cluster: '{count} groepen, zoom in of klap uit',
      error: 'Kaart niet beschikbaar', open: 'Toon groep',
    }) },
    'tile-url': { textContent: JSON.stringify('https://example.test/{z}/{x}/{y}') },
    status: { hidden: true },
  };
  const document = {
    getElementById: id => elements[id],
    createElement: () => ({
      children: [], attributes: {},
      append(...children) { this.children.push(...children); },
      setAttribute(name, value) { this.attributes[name] = value; },
    }),
  };
  const map = { attributionControl: { addAttribution() {} }, fitBounds() {}, setView() {} };
  const leaflet = {
    map: () => map,
    control: { zoom: () => ({ addTo() {} }) },
    tileLayer: () => ({ addTo() { return this; }, on() {} }),
    divIcon: options => options,
    marker: (coordinates, options) => ({
      options, events: {},
      bindPopup(popup) { this.popup = popup; return this; },
      on(event, handler) { this.events[event] = handler; return this; },
    }),
  };
  let clusterOptions;
  if (clusterPlugin) leaflet.markerClusterGroup = options => {
    clusterOptions = options;
    return { addLayer: marker => markers.push(marker), addTo() {} };
  };
  const window = { L: leaflet, ReactNativeWebView: { postMessage: value => messages.push(JSON.parse(value)) } };
  const context = { window, document, L: leaflet };
  runInNewContext(scripts.join('\n'), context);
  return { clusterOptions, markers, messages, status: elements.status };
}

test('cluster counts groups at shared and nearby locations and preserves selection', () => {
  const groups = [
    { id: 1, name: 'First', city: 'Town', map_latitude: 52, map_longitude: 5 },
    { id: 2, name: 'Second', city: 'Town', map_latitude: 52, map_longitude: 5 },
    { id: 3, name: 'Nearby', city: 'Other', map_latitude: 52.01, map_longitude: 5 },
  ];
  const { clusterOptions, markers, messages } = renderMap({ groups });
  assert.equal(markers.length, 2);
  const icon = clusterOptions.iconCreateFunction({ getAllChildMarkers: () => markers });
  assert.equal(clusterOptions.maxClusterRadius, markers[0].options.icon.iconSize[0] / 2);
  assert.equal(icon.html.children[0].textContent, '3');
  assert.equal(icon.html.children[1].textContent, '3 groepen, zoom in of klap uit');
  markers[0].popup.children[2].onclick();
  assert.deepEqual(messages.at(-1), { type: 'group', id: 2 });
  markers[1].events.click();
  assert.deepEqual(messages.at(-1), { type: 'group', id: 3 });
});

test('missing cluster plugin displays and reports the map error', () => {
  const { status, messages } = renderMap({ clusterPlugin: false });
  assert.equal(status.hidden, false);
  assert.equal(status.textContent, 'Kaart niet beschikbaar');
  assert.deepEqual(messages.at(-1), { type: 'error' });
});
