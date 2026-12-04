const TILE_SIZE = 256;
const MIN_ZOOM = 11;
const MAX_ZOOM = 19;
const PIN_GAP = 46;

function project(lat, lon, zoom) {
  const worldSize = TILE_SIZE * 2 ** zoom;
  const sine = Math.sin(Math.max(-85, Math.min(85, lat)) * Math.PI / 180);
  return {
    x: (lon + 180) / 360 * worldSize,
    y: (0.5 - Math.log((1 + sine) / (1 - sine)) / (4 * Math.PI)) * worldSize
  };
}

function unproject(x, y, zoom) {
  const worldSize = TILE_SIZE * 2 ** zoom;
  return {
    lat: Math.atan(Math.sinh(Math.PI * (1 - 2 * y / worldSize))) * 180 / Math.PI,
    lon: x / worldSize * 360 - 180
  };
}

export function createMap({ element, canvas, tiles, pins, icons, onSelect }) {
  const context = canvas.getContext('2d');
  let origin;
  let center;
  let zoom = 15;
  let points = [];
  let route;
  let selected;
  let live = false;
  let width = 0;
  let height = 0;
  let drag;
  let positionKey = '';
  let tileNodes = new Map();

  function dimensions() {
    width = element.clientWidth;
    height = element.clientHeight;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.max(1, Math.round(width * ratio));
    canvas.height = Math.max(1, Math.round(height * ratio));
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
  }

  function forScreen(lat, lon) {
    const point = project(lat, lon, zoom);
    const middle = project(center.lat, center.lon, zoom);
    return [point.x - middle.x + width / 2, point.y - middle.y + height / 2];
  }

  function drawTiles() {
    const activeKeys = new Set();
    if (live) {
      const middle = project(center.lat, center.lon, zoom);
      const startX = middle.x - width / 2;
      const startY = middle.y - height / 2;
      const worldTiles = 2 ** zoom;
      for (let x = Math.floor(startX / TILE_SIZE); x <= Math.floor((startX + width) / TILE_SIZE); x++) {
        for (let y = Math.floor(startY / TILE_SIZE); y <= Math.floor((startY + height) / TILE_SIZE); y++) {
          if (y < 0 || y >= worldTiles) continue;
          const wrappedX = (x % worldTiles + worldTiles) % worldTiles;
          const key = [zoom, x, y].join('/');
          activeKeys.add(key);
          let tile = tileNodes.get(key);
          if (!tile) {
            tile = new Image();
            tile.alt = '';
            tile.decoding = 'async';
            tile.src = 'https://tile.openstreetmap.org/' + zoom + '/' + wrappedX + '/' + y + '.png';
            tileNodes.set(key, tile);
            tiles.append(tile);
          }
          tile.style.left = String(Math.round(x * TILE_SIZE - startX)) + 'px';
          tile.style.top = String(Math.round(y * TILE_SIZE - startY)) + 'px';
        }
      }
    }
    for (const [key, tile] of tileNodes) {
      if (!activeKeys.has(key)) {
        tile.remove();
        tileNodes.delete(key);
      }
    }
  }

  function stroke(pointsToDraw, color, widthToDraw) {
    context.beginPath();
    context.moveTo(...pointsToDraw[0]);
    for (const point of pointsToDraw.slice(1)) context.lineTo(...point);
    context.strokeStyle = color;
    context.lineWidth = widthToDraw;
    context.lineJoin = 'round';
    context.lineCap = 'round';
    context.stroke();
  }

  function samplePlan() {
    const base = forScreen(origin.lat, origin.lon);
    const scale = 2 ** (zoom - 15);
    context.fillStyle = '#e6eadf';
    context.fillRect(0, 0, width, height);
    context.save();
    context.translate(...base);
    context.scale(scale, scale);
    context.rotate(.54);
    for (let col = -19; col <= 19; col++) {
      for (let row = -18; row <= 18; row++) {
        const x = col * 66 + 3;
        const y = row * 48 + 3;
        const code = Math.abs(col * 31 + row * 17) % 11;
        if (code === 0 || code === 4) {
          context.fillStyle = code === 0 ? '#ceddc5' : '#dbe4d2';
          context.fillRect(x, y, 60, 42);
        }
        if (code !== 0) {
          context.fillStyle = code % 3 ? '#d9ded3' : '#d2d9ce';
          context.fillRect(x + 8, y + 6, 20 + code, 9 + code % 5);
          context.fillRect(x + 28, y + 19, 21 + code, 14 + code % 7);
          if (code % 4 === 2) context.fillRect(x + 8, y + 24, 13, 12);
        }
      }
    }
    for (let col = -19; col <= 19; col++) {
      const x = col * 66;
      const arterial = col === 1 || col % 6 === 0;
      stroke([[x, -960], [x, 960]], '#cdd5c9', arterial ? 12 : 6);
      stroke([[x, -960], [x, 960]], arterial ? '#fbfbf5' : '#f5f7ee', arterial ? 10 : 4);
    }
    for (let row = -18; row <= 18; row++) {
      const y = row * 48;
      const arterial = row === 0 || row % 5 === 0;
      stroke([[-1300, y], [1300, y]], '#cdd5c9', arterial ? 12 : 6);
      stroke([[-1300, y], [1300, y]], arterial ? '#fbfbf5' : '#f5f7ee', arterial ? 10 : 4);
    }
    const streetLabels = [
      { label: 'FREMONT ST', x: -135, y: 3 },
      { label: 'E CARSON AVE', x: -170, y: 51 },
      { label: 'E OGDEN AVE', x: 112, y: -45 },
      { label: 'E BRIDGER AVE', x: 115, y: 100 },
      { label: 'FREMONT ST', x: 137, y: 3 }
    ];
    context.font = '700 8px system-ui, sans-serif';
    context.textBaseline = 'middle';
    context.fillStyle = '#657264';
    if (zoom >= 15) {
      for (const label of streetLabels) context.fillText(label.label, label.x, label.y);
      context.save();
      context.rotate(-Math.PI / 2);
      context.fillText('LAS VEGAS BLVD', 56, 69);
      context.fillText('S 4TH ST', 20, -64);
      context.restore();
    }
    context.restore();
  }

  function drawCanvas(leaders) {
    context.clearRect(0, 0, width, height);
    if (!live) samplePlan();
    for (const leader of leaders) {
      stroke(leader, '#fafdf5', 4);
      stroke(leader, '#526b5b', 1.5);
    }
    if (!Array.isArray(route?.coordinates) || route.coordinates.length < 2) return;
    const screenCoordinates = route.coordinates.map(([lat, lon]) => forScreen(lat, lon));
    context.save();
    if (route.kind === 'straight-line') context.setLineDash([7, 6]);
    stroke(screenCoordinates, '#fafdf5', 8);
    stroke(screenCoordinates, '#337757', 4.5);
    context.restore();
  }

  function positionPin(marker, [left, top]) {
    marker.style.left = String(left) + 'px';
    marker.style.top = String(top) + 'px';
    marker.hidden = left < -25 || top < -25 || left > width + 25 || top > height + 25;
  }

  function spacedPin(point, occupied) {
    const isClear = ([x, y]) => occupied.every(([otherX, otherY]) =>
      Math.abs(x - otherX) >= PIN_GAP || Math.abs(y - otherY) >= PIN_GAP
    );
    const [x, y] = point;
    if (isClear(point) || x < 0 || y < 0 || x > width || y > height) return point;

    const directions = [[0, -1], [0, 1], [-1, 0], [1, 0], [-1, -1], [1, -1], [-1, 1], [1, 1]];
    for (const distance of [PIN_GAP, 2 * PIN_GAP, 3 * PIN_GAP]) {
      for (const [dx, dy] of directions) {
        const candidate = [x + dx * distance, y + dy * distance];
        if (candidate[0] < 22 || candidate[0] > width - 22 || candidate[1] < 22 || candidate[1] > height - 22) continue;
        if (isClear(candidate)) return candidate;
      }
    }
    return point;
  }

  function drawPins() {
    const newKey = [selected, ...points.map(place => place.id)].join('|');
    if (newKey !== positionKey || pins.children.length !== points.length + 1) {
      positionKey = newKey;
      pins.replaceChildren();
      const start = document.createElement('span');
      start.className = 'map-pin origin';
      start.title = 'Starting point';
      start.setAttribute('aria-hidden', 'true');
      pins.append(start);
      for (const [index, place] of points.entries()) {
        const marker = document.createElement('button');
        marker.type = 'button';
        marker.className = 'map-pin' + (place.id === selected ? ' selected' : '');
        marker.title = place.name;
        marker.setAttribute('aria-label', 'Show ' + place.name);
        marker.setAttribute('aria-pressed', String(place.id === selected));
        marker.innerHTML = place.id === selected ? icons.pin : String(index + 1);
        marker.addEventListener('click', () => onSelect(place.id));
        pins.append(marker);
      }
    }
    positionPin(pins.children[0], forScreen(origin.lat, origin.lon));
    const selectedIndex = points.findIndex(place => place.id === selected);
    const indexes = points.map((_, index) => index).filter(index => index !== selectedIndex);
    if (selectedIndex !== -1) indexes.unshift(selectedIndex);
    const occupied = [];
    const leaders = [];
    for (const index of indexes) {
      const { lat, lon } = points[index];
      const point = forScreen(lat, lon);
      const position = spacedPin(point, occupied);
      positionPin(pins.children[index + 1], position);
      occupied.push(position);
      if (position !== point) leaders.push([point, position]);
    }
    return leaders;
  }

  function draw() {
    if (!center || !width || !height) return;
    drawTiles();
    drawCanvas(drawPins());
  }

  function fit() {
    if (!origin) return;
    const target = points.find(place => place.id === selected);
    const scene = [origin, ...(live && target ? [target] : points)];
    const lats = scene.map(place => place.lat);
    const lons = scene.map(place => place.lon);
    center = {
      lat: (Math.min(...lats) + Math.max(...lats)) / 2,
      lon: (Math.min(...lons) + Math.max(...lons)) / 2
    };
    zoom = live ? 16 : 15;
    if (width > 0 && height > 0) {
      while (zoom > MIN_ZOOM && scene.some(place => {
        const [x, y] = forScreen(place.lat, place.lon);
        return x < 54 || x > width - 54 || y < 62 || y > height - 62;
      })) zoom--;
    }
    draw();
  }

  new ResizeObserver(() => {
    const firstLayout = width === 0;
    dimensions();
    if (firstLayout) fit();
    else draw();
  }).observe(element);

  element.addEventListener('pointerdown', event => {
    if (event.button !== 0 || !center || event.target.closest('button, a')) return;
    const projectedCenter = project(center.lat, center.lon, zoom);
    drag = { initialX: event.clientX, initialY: event.clientY, ...projectedCenter };
    element.setPointerCapture(event.pointerId);
    element.classList.add('dragging');
  });
  element.addEventListener('pointermove', event => {
    if (!drag) return;
    center = unproject(drag.x + drag.initialX - event.clientX, drag.y + drag.initialY - event.clientY, zoom);
    draw();
  });
  element.addEventListener('lostpointercapture', () => {
    drag = undefined;
    element.classList.remove('dragging');
  });

  return {
    setScene(next) {
      const changed = origin?.lat !== next.origin.lat || origin?.lon !== next.origin.lon || live !== next.live;
      ({ origin, points, route, selected, live } = next);
      if (changed || next.fit) fit();
      else draw();
    },
    zoom(step) {
      zoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, zoom + step));
      draw();
    },
    fit
  };
}
