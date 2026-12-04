const NORTH_AMERICA_OVERPASS = 'https://ovp.dresel.systems/api-na/interpreter';
const GLOBAL_OVERPASS = 'https://overpass.private.coffee/api/interpreter';
const VALHALLA_ENDPOINT = 'https://valhalla1.openstreetmap.de/route';
const SAMPLE_WALK_METERS_PER_SECOND = 1.32;
const TRAVEL_COSTING = { walk: 'pedestrian', drive: 'auto' };

export const SAMPLE_ORIGIN = {
  lat: 36.16993,
  lon: -115.14295,
  label: 'Fremont Street, Las Vegas',
};

const SAMPLE_POINTS = {
  eastPromenade: [36.16972, -115.14248],
  fourth: [36.16950, -115.14200],
  fifth: [36.16884, -115.14054],
  westPromenade: [36.17043, -115.14405],
  third: [36.17065, -115.14454],
  second: [36.17115, -115.14565],
};

const SAMPLE_DATA = [
  {
    id: 'fremont-coffee',
    name: 'Fremont Coffee Counter',
    category: 'Café',
    path: [
      [SAMPLE_POINTS.eastPromenade, 'Head southeast along Fremont Street.'],
      [[36.16985, -115.14239], 'Turn left toward the coffee counter.'],
    ],
    amenities: {
      restroom: ['customers', 'free', 'unknown', 'Customer restroom', false, 'Mo-Su 07:00-17:00'],
      water: ['public', 'free', 'yes', 'Public bottle filler outside the café entrance', false, '24/7'],
      wifi: ['customers', 'free', 'unknown', 'Wi-Fi included with a purchase', false, 'Mo-Su 07:00-17:00'],
    },
    access: 'customers',
    wheelchair: 'yes',
  },
  {
    id: 'fremont-refill',
    name: 'Fremont Bottle Refill',
    category: 'Water refill',
    path: [
      [SAMPLE_POINTS.eastPromenade, 'Head southeast along Fremont Street.'],
      [SAMPLE_POINTS.fourth, 'Continue toward Fourth Street.'],
      [[36.16934, -115.14213], 'Turn right toward the public refill station.'],
    ],
    amenities: {
      water: ['public', 'free', 'yes', 'Public bottle refill station', false, '24/7'],
    },
    access: 'public',
    fee: 'free',
    wheelchair: 'yes',
  },
  {
    id: 'fremont-restroom',
    name: 'Downtown Public Restroom',
    category: 'Public restroom',
    path: [
      [SAMPLE_POINTS.westPromenade, 'Head northwest along Fremont Street.'],
      [SAMPLE_POINTS.third, 'Continue toward Third Street.'],
      [[36.17085, -115.14444], 'Turn right toward the restroom entrance.'],
    ],
    amenities: {
      restroom: ['public', 'free', 'yes', 'Public restroom with a wheelchair-accessible stall', false, 'Mo-Su 07:00-22:00'],
    },
    access: 'public',
    fee: 'free',
    wheelchair: 'yes',
  },
  {
    id: 'fremont-reading-room',
    name: 'Downtown Reading Room',
    category: 'Library',
    path: [
      [SAMPLE_POINTS.westPromenade, 'Head northwest along Fremont Street.'],
      [SAMPLE_POINTS.third, 'Continue toward Third Street.'],
      [[36.17143, -115.14400], 'Turn right and follow Third Street northeast.'],
      [[36.17163, -115.14444], 'Turn left toward the reading room entrance.'],
    ],
    amenities: {
      restroom: ['public', 'free', 'yes', 'Public restroom with accessible facilities', false, 'Mo-Sa 10:00-18:00'],
      water: ['public', 'free', 'yes', 'Indoor drinking-water dispenser', false, 'Mo-Sa 10:00-18:00'],
      wifi: ['public', 'free', 'yes', 'Guest Wi-Fi', false, 'Mo-Sa 10:00-18:00'],
      charging: ['public', 'free', 'yes', 'Power outlets by public seating', false, 'Mo-Sa 10:00-18:00'],
      quiet: ['public', 'free', 'yes', 'Designated quiet reading area', false, 'Mo-Sa 10:00-18:00'],
    },
    access: 'public',
    fee: 'free',
    wheelchair: 'yes',
  },
  {
    id: 'fremont-charging',
    name: 'East Fremont Charging Hub',
    category: 'Device charging',
    path: [
      [SAMPLE_POINTS.fourth, 'Head southeast along Fremont Street.'],
      [SAMPLE_POINTS.fifth, 'Continue southeast toward Las Vegas Boulevard.'],
      [[36.16864, -115.14067], 'Turn right toward the public charging hub.'],
    ],
    amenities: {
      charging: ['public', 'free', 'limited', 'Public USB charging kiosk', false, '24/7'],
    },
    access: 'public',
    fee: 'free',
    wheelchair: 'limited',
  },
  {
    id: 'fremont-garden',
    name: 'Downtown Courtyard Garden',
    category: 'Garden',
    path: [
      [SAMPLE_POINTS.third, 'Head northwest along Fremont Street.'],
      [SAMPLE_POINTS.second, 'Continue northwest toward Second Street.'],
      [[36.17073, -115.14593], 'Turn left and follow Second Street southwest.'],
      [[36.17055, -115.14553], 'Turn left toward the garden entrance.'],
    ],
    amenities: {
      quiet: ['public', 'free', 'limited', 'Courtyard seating that may be quiet', true, 'Mo-Su 08:00-20:00'],
    },
    access: 'public',
    fee: 'free',
    wheelchair: 'limited',
  },
  {
    id: 'east-fremont-plaza',
    name: 'East Fremont Plaza',
    category: 'Public plaza',
    path: [
      [SAMPLE_POINTS.fourth, 'Head southeast along Fremont Street.'],
      [SAMPLE_POINTS.fifth, 'Continue toward Las Vegas Boulevard.'],
      [[36.16804, -115.13875], 'Continue southeast along Fremont Street.'],
      [[36.16827, -115.13861], 'Turn left into the plaza.'],
    ],
    amenities: {
      wifi: ['public', 'unknown', 'yes', 'Plaza hotspot'],
      water: ['public', 'free', 'yes', 'Outdoor drinking fountain', false, '24/7'],
    },
    access: 'public',
    wheelchair: 'yes',
  },
];

function amenity(access, fee, wheelchair, evidence, candidate = false, openingHours = null) {
  return { access, fee, wheelchair, evidence, candidate, openingHours };
}

function emptyAmenities() {
  return { restroom: null, water: null, wifi: null, charging: null, quiet: null };
}

export const SAMPLE_PLACES = SAMPLE_DATA.map((entry) => {
  const [lat, lon] = entry.path.at(-1)[0];
  const amenities = emptyAmenities();
  for (const [key, value] of Object.entries(entry.amenities)) {
    amenities[key] = amenity(...value);
  }
  return {
    id: entry.id, name: entry.name, category: entry.category, lat, lon, amenities,
    access: entry.access, fee: entry.fee ?? 'unknown',
    wheelchair: entry.wheelchair, source: 'sample',
  };
});

function isCoordinate(point) {
  return Number.isFinite(point?.lat) && Math.abs(point.lat) <= 90 &&
    Number.isFinite(point?.lon) && Math.abs(point.lon) <= 180;
}

const radians = (degrees) => degrees * Math.PI / 180;

export function distanceMeters(a, b) {
  const latitudeDelta = radians(b.lat - a.lat);
  const longitudeDelta = radians(b.lon - a.lon);
  const haversine = Math.sin(latitudeDelta / 2) ** 2 +
    Math.cos(radians(a.lat)) * Math.cos(radians(b.lat)) * Math.sin(longitudeDelta / 2) ** 2;
  return 12_742_000 * Math.asin(Math.sqrt(Math.min(1, haversine)));
}

function distanceBetweenPairs([latA, lonA], [latB, lonB]) {
  return distanceMeters({ lat: latA, lon: lonA }, { lat: latB, lon: lonB });
}

export function getSampleRoute(origin, place, { mode = 'walk' } = {}) {
  if (mode !== 'walk') return null;
  const entry = SAMPLE_DATA.find(({ id }) => id === place.id);
  if (!entry || !isCoordinate(origin) || distanceMeters(origin, SAMPLE_ORIGIN) > 1) return null;

  const coordinates = [[origin.lat, origin.lon]];
  const steps = entry.path.map(([point, instruction]) => {
    const distance = distanceBetweenPairs(coordinates.at(-1), point);
    coordinates.push(point);
    return { instruction, distance, duration: distance / SAMPLE_WALK_METERS_PER_SECOND };
  });
  steps.push({ instruction: 'Arrive at ' + place.name + '.', distance: 0, duration: 0 });

  const distance = steps.reduce((total, step) => total + step.distance, 0);
  return { coordinates, distance, duration: distance / SAMPLE_WALK_METERS_PER_SECOND, steps, source: 'sample', mode };
}

export function getStraightLineRoute(origin, place, { mode = 'walk' } = {}) {
  if (!isCoordinate(origin) || !isCoordinate(place)) return null;

  return {
    coordinates: [[origin.lat, origin.lon], [place.lat, place.lon]],
    distance: distanceMeters(origin, place),
    duration: null,
    steps: [],
    source: 'straight-line',
    mode,
  };
}

const CATEGORY_LABELS = {
  cafe: 'Café', restaurant: 'Restaurant', fast_food: 'Fast food', food_court: 'Food court',
  pub: 'Pub', bar: 'Bar', ice_cream: 'Ice cream shop', library: 'Library', park: 'Park', garden: 'Garden',
  nature_reserve: 'Nature reserve', bench: 'Bench', picnic_site: 'Picnic area', toilets: 'Restroom',
  drinking_water: 'Water refill', device_charging_station: 'Device charging', shelter: 'Shelter',
  hotel: 'Hotel', community_centre: 'Community center', townhall: 'Town hall',
  marketplace: 'Market', museum: 'Museum', ferry_terminal: 'Ferry terminal',
  bus_station: 'Bus station', station: 'Station', supermarket: 'Supermarket',
  convenience: 'Convenience store', mall: 'Shopping center',
};

function mayRequirePurchase(tags) {
  return ['cafe', 'restaurant', 'fast_food', 'pub', 'bar', 'food_court', 'ice_cream', 'biergarten'].includes(tags.amenity) ||
    ['hotel', 'motel', 'hostel', 'guest_house'].includes(tags.tourism) ||
    Boolean(tags.shop && tags.shop !== 'no');
}

function normalizeAccess(value, fallback = 'unknown') {
  if (['yes', 'public', 'permissive', 'designated'].includes(value)) return 'public';
  if (['customers', 'customer', 'guests'].includes(value)) return 'customers';
  if (!value) return fallback;
  if (value === 'unknown') return 'unknown';
  return 'restricted';
}

function normalizeFee(value) {
  if (value === 'no' || value === 'free' || value === 'customers') return 'free';
  if (value === 'yes' || value === 'paid' || /^\d+(?:[.,]\d+)?\s+[A-Z]{3}$/.test(value ?? '')) return 'paid';
  return 'unknown';
}

function normalizeWheelchair(value) {
  return ['yes', 'limited', 'no'].includes(value) ? value : 'unknown';
}

function amenityFromTags(tags, prefix, evidence, { dedicated = false, accessDefault = 'unknown', candidate = false } = {}) {
  const accessTag = prefix ? tags[prefix + ':access'] : undefined;
  const feeTag = (prefix && tags[prefix + ':fee']) || (dedicated && tags.fee) || undefined;
  const conditionalFee = (prefix && tags[prefix + ':fee:conditional']) || (dedicated && tags['fee:conditional']);
  const conditionalAccess = (prefix && tags[prefix + ':access:conditional']) || tags['access:conditional'];
  const wheelchairTag = (prefix && tags[prefix + ':wheelchair']) || (dedicated && tags.wheelchair);
  const openingHours = (prefix && tags[prefix + ':opening_hours']) ||
    (prefix === 'quiet' && tags['quiet_area:opening_hours']) ||
    (dedicated && prefix !== 'quiet' && tags.opening_hours) || null;
  const placeAccess = normalizeAccess(tags.access || tags.foot, accessDefault);
  let access = normalizeAccess(accessTag, placeAccess);
  if (feeTag === 'customers' && access !== 'restricted') access = 'customers';
  if (conditionalAccess && access === 'public') access = 'unknown';

  return amenity(
    access,
    conditionalFee ? 'unknown' : normalizeFee(feeTag),
    normalizeWheelchair(wheelchairTag),
    evidence,
    candidate,
    openingHours,
  );
}

function quietEvidence(tags) {
  if (tags.quiet === 'no' || tags['quiet_area'] === 'no') return null;
  if (tags.quiet === 'yes' || tags['quiet_area'] === 'yes') return 'Mapped as a quiet area';
  if (tags.amenity === 'library') return 'Library, a possible quiet indoor spot';
  if (['park', 'garden', 'nature_reserve'].includes(tags.leisure)) return 'Green space, noise can vary';
  if (tags.tourism === 'picnic_site') return 'Picnic area, noise can vary';
  if (tags.amenity === 'bench' && tags.covered === 'yes') return 'Covered seating, noise can vary';
  return null;
}

function categoryFor(tags, amenities) {
  for (const value of [tags.amenity, tags.leisure, tags.tourism, tags.shop, tags.railway]) {
    if (value && Object.hasOwn(CATEGORY_LABELS, value)) return CATEGORY_LABELS[value];
  }
  if (amenities.restroom) return 'Restroom';
  if (amenities.water) return 'Water refill';
  if (amenities.charging) return 'Device charging';
  if (amenities.wifi) return 'Wi-Fi hotspot';
  return 'Quiet spot';
}

export function normalizeOsmPlace(element) {
  const point = element.type === 'node' ? element : element.center;
  if (!isCoordinate(point)) return null;

  const tags = element.tags ?? {};
  const amenities = emptyAmenities();
  const purchaseDefault = mayRequirePurchase(tags) ? 'customers' : 'unknown';

  if (tags.amenity === 'toilets') {
    amenities.restroom = amenityFromTags(tags, '', 'Mapped restroom', { dedicated: true, accessDefault: 'public' });
  } else if (tags.toilets !== 'no' && (tags.toilets === 'yes' || tags['toilets:access'] || tags['toilets:wheelchair'] === 'yes')) {
    amenities.restroom = amenityFromTags(tags, 'toilets', 'Restroom tagged at this venue', { accessDefault: purchaseDefault });
  }

  const drinkingWater = tags.amenity === 'drinking_water';
  if (drinkingWater || tags.drinking_water === 'yes' || tags['drinking_water:refill'] === 'yes') {
    if (tags.drinking_water !== 'no') {
      amenities.water = amenityFromTags(tags, 'drinking_water', 'Mapped drinking water', {
        dedicated: drinkingWater,
        accessDefault: drinkingWater ? 'public' : purchaseDefault,
      });
    }
  }

  if (tags.internet_access?.split(';').some((value) => ['wlan', 'wifi'].includes(value.trim())) ||
    (tags.internet_access !== 'no' && tags.wifi === 'yes')) {
    amenities.wifi = amenityFromTags(tags, 'internet_access', 'Wireless internet tagged at this location', {
      accessDefault: purchaseDefault === 'customers' && tags['internet_access:fee'] !== 'no' ? 'customers' : 'public',
    });
  }

  const deviceStation = tags.amenity === 'device_charging_station';
  if (deviceStation || tags.device_charging === 'yes' || tags['charging:phone'] === 'yes') {
    amenities.charging = amenityFromTags(tags, 'device_charging', 'Mapped mobile-device charging', {
      dedicated: deviceStation,
      accessDefault: deviceStation ? 'public' : purchaseDefault,
    });
  }

  const quiet = quietEvidence(tags);
  if (quiet) {
    const candidate = tags.quiet !== 'yes' && tags.quiet_area !== 'yes';
    amenities.quiet = amenityFromTags(tags, 'quiet', quiet, { dedicated: true, candidate, accessDefault: purchaseDefault });
  }

  if (!Object.values(amenities).some(Boolean)) return null;

  const category = categoryFor(tags, amenities);
  const venueAccess = normalizeAccess(tags.access || tags.foot, purchaseDefault);
  return {
    id: 'osm-' + element.type + '-' + element.id,
    name: tags.name || tags['name:en'] || category,
    lat: point.lat,
    lon: point.lon,
    category,
    amenities,
    access: tags['access:conditional'] && venueAccess === 'public' ? 'unknown' : venueAccess,
    fee: tags['fee:conditional'] ? 'unknown' : normalizeFee(tags.fee),
    wheelchair: normalizeWheelchair(tags.wheelchair),
    openingHours: tags.opening_hours ?? null,
    osmUrl: 'https://www.openstreetmap.org/' + element.type + '/' + element.id,
    source: 'osm',
  };
}

async function fetchJson(url, init, signal, timeoutMs) {
  signal?.throwIfAborted();
  const controller = new AbortController();
  const abortRequest = () => controller.abort(signal.reason);
  signal?.addEventListener('abort', abortRequest, { once: true });
  const timer = setTimeout(() => controller.abort(new Error('The request timed out.')), timeoutMs);

  try {
    const response = await fetch(url, { ...init, signal: controller.signal });
    if (!response.ok) throw new Error('The provider returned HTTP ' + response.status + '.');
    return await response.json();
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', abortRequest);
  }
}

function nearbyQuery({ lat, lon }, radius) {
  const latDelta = radius / 110_000;
  const south = Math.max(-90, lat - latDelta);
  const north = Math.min(90, lat + latDelta);
  const lonDelta = latDelta / Math.cos(radians(Math.max(Math.abs(south), Math.abs(north))));
  const west = lon - lonDelta;
  const east = lon + lonDelta;
  const needsAround = west <= -180 || east >= 180;
  const bounds = needsAround ? '' : '[bbox:' + [south, west, north, east].map((value) => value.toFixed(7)).join(',') + ']';
  const around = needsAround ? '(around:' + radius + ',' + lat + ',' + lon + ')' : '';
  const filters = [
    '["amenity"~"^(toilets|drinking_water|device_charging_station|library)$"]',
    '["toilets"="yes"]',
    '["toilets:access"]',
    '["toilets:wheelchair"="yes"]',
    '["drinking_water"="yes"]',
    '["drinking_water:refill"="yes"]',
    '["internet_access"~"(^|;)[ ]*(wlan|wifi)[ ]*(;|$)"]',
    '["wifi"="yes"]',
    '["device_charging"="yes"]',
    '["charging:phone"="yes"]',
    '["leisure"~"^(park|garden|nature_reserve)$"]',
    '["tourism"="picnic_site"]',
    '["amenity"="bench"]["covered"="yes"]',
    '["quiet"="yes"]',
    '["quiet_area"="yes"]',
  ];
  const selectors = filters.map((filter) => 'nwr' + filter + around + ';').join('\n');
  return '[out:json][timeout:9]' + bounds + ';\n(\n' + selectors + '\n);\nout center;';
}

function nearbyProviders({ lat, lon }) {
  // This region covers the contiguous United States and adjacent parts of Canada.
  if (lat >= 24 && lat <= 61 && lon >= -126 && lon <= -65) {
    return [NORTH_AMERICA_OVERPASS, GLOBAL_OVERPASS];
  }
  return [GLOBAL_OVERPASS];
}

export async function fetchNearbyPlaces(origin, { signal, radius = 1600 } = {}) {
  if (!isCoordinate(origin)) throw new TypeError('A valid location is required.');
  if (!Number.isFinite(radius) || radius < 1 || radius > 15000) {
    throw new RangeError('Search radius must be between 1 and 15,000 meters.');
  }

  const body = new URLSearchParams({ data: nearbyQuery(origin, radius) });
  let lastError;
  for (const endpoint of nearbyProviders(origin)) {
    try {
      const response = await fetchJson(endpoint, { method: 'POST', body }, signal, 10_000);
      if (!Array.isArray(response.elements) || response.remark) {
        throw new Error('OpenStreetMap returned an incomplete search.');
      }
      return response.elements
        .map(normalizeOsmPlace)
        .filter(Boolean)
        .map((place) => ({ ...place, distance: distanceMeters(origin, place) }))
        .filter((place) => place.distance <= radius)
        .sort((a, b) => a.distance - b.distance);
    } catch (error) {
      signal?.throwIfAborted();
      lastError = error;
    }
  }

  throw new Error('Nearby places could not be loaded from OpenStreetMap.', { cause: lastError });
}

function decodeValhallaShape(encoded) {
  const coordinates = [];
  const point = [0, 0];
  let index = 0;
  while (index < encoded.length) {
    for (let axis = 0; axis < 2; axis += 1) {
      let value = 0;
      let shift = 0;
      let digit;
      do {
        if (index >= encoded.length || shift > 30) throw new Error('The route shape is invalid.');
        digit = encoded.charCodeAt(index++) - 63;
        if (digit < 0 || digit > 63) throw new Error('The route shape is invalid.');
        value |= (digit & 31) << shift;
        shift += 5;
      } while (digit >= 32);
      point[axis] += value & 1 ? ~(value >> 1) : value >> 1;
    }
    coordinates.push(point.map((value) => value / 1_000_000));
  }
  return coordinates;
}

export async function fetchTravelRoute(origin, place, { signal, mode = 'walk' } = {}) {
  if (!isCoordinate(origin) || !isCoordinate(place)) throw new TypeError('Two valid locations are required.');
  if (!Object.hasOwn(TRAVEL_COSTING, mode)) throw new TypeError('Choose walking or driving directions.');

  const routeLabel = mode === 'drive' ? 'driving' : 'walking';
  const input = {
    locations: [origin, place].map(({ lat, lon }) => ({ lat, lon, radius: 150 })),
    costing: TRAVEL_COSTING[mode],
    units: 'kilometers',
  };
  const query = new URLSearchParams({ json: JSON.stringify(input) });
  const result = await fetchJson(VALHALLA_ENDPOINT + '?' + query, {}, signal, 8500);
  const trip = result.trip;
  if (trip?.status !== 0 || !Number.isFinite(trip.summary?.length) ||
    !Number.isFinite(trip.summary?.time) || !trip.legs?.length) {
    throw new Error('Valhalla did not find a ' + routeLabel + ' route.');
  }

  const coordinates = trip.legs.flatMap((leg) => decodeValhallaShape(leg.shape ?? ''));
  if (coordinates.length < 2) throw new Error('The ' + routeLabel + ' route did not include a path.');
  const steps = trip.legs.flatMap((leg) => (leg.maneuvers ?? []).map((step) => ({
    instruction: step.instruction,
    distance: step.length * 1000,
    duration: step.time,
  }))).filter((step) => step.instruction);

  return {
    coordinates,
    distance: trip.summary.length * 1000,
    duration: trip.summary.time,
    steps,
    source: 'Valhalla',
    mode,
  };
}

export function fetchWalkingRoute(origin, place, { signal } = {}) {
  return fetchTravelRoute(origin, place, { signal, mode: 'walk' });
}
