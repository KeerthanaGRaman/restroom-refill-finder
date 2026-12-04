import {
  SAMPLE_ORIGIN, SAMPLE_PLACES, distanceMeters, fetchNearbyPlaces,
  fetchTravelRoute, getSampleRoute, getStraightLineRoute
} from './places.js';
import { createMap } from './map.js';

const paths = {
  signpost: '<path d="M12 2v3m0 5v4m0 5v3M4 5h13l3 2.5-3 2.5H4zM20 14H7l-3 2.5L7 19h13z"/>',
  compass: '<circle cx="12" cy="12" r="9"/><path d="m15.5 8.5-2 5-5 2 2-5z"/>',
  pin: '<path d="M19 10c0 5-7 10-7 10S5 15 5 10a7 7 0 1 1 14 0Z"/><circle cx="12" cy="10" r="2"/>',
  locate: '<circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/><path d="M12 2v4m0 12v4M2 12h4m12 0h4"/>',
  restroom: '<circle cx="7" cy="4" r="1.5"/><circle cx="17" cy="4" r="1.5"/><path d="M5 21l1-6H3l2-7h4l2 7H8l1 6M15 21v-6h-2V9l1-1h6l1 1v6h-2v6"/>',
  droplet: '<path d="M12 3c3 4 6 7 6 11a6 6 0 1 1-12 0c0-4 3-7 6-11Z"/><path d="M9 14c0 1.6.7 2.5 2 3"/>',
  quiet: '<path d="M3 11v4h4l5 4V7l-5 4zm13-1 5 6m0-6-5 6"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  wheelchair: '<circle cx="10" cy="4" r="1.5"/><path d="m10 8 1 6h6l3 4 2-1m-11-6h5M8 10a5 5 0 1 0 6 7"/>',
  layers: '<path d="m12 3 9 5-9 5-9-5zm-9 9 9 5 9-5m-18 4 9 5 9-5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  'arrow-right': '<path d="M4 12h15m-6-6 6 6-6 6"/>',
  external: '<path d="M13 5h6v6m0-6-8 8m7 0v6H5V6h6"/>',
  drive: '<path d="m5 11 1.5-4.3A1 1 0 0 1 7.4 6h9.2a1 1 0 0 1 .9.7L19 11m-14 0h14a1 1 0 0 1 1 1v5H4v-5a1 1 0 0 1 1-1Zm0 6v2m14-2v2M7 14h2m6 0h2"/>',
  walk: '<circle cx="13" cy="4" r="2"/><path d="m11 8-3 4 3 2-3 6m3-6 5 2 2 4m-7-12 2 4 4 1"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-8h.01"/>',
  close: '<path d="m6 6 12 12M6 18 18 6"/>'
};
const icons = Object.fromEntries(Object.entries(paths).map(([name, path]) => [
  name,
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + path + '</svg>'
]));

const CATEGORIES = {
  restroom: { key: 'restroom', title: 'Restrooms', singular: 'restroom', icon: 'restroom' },
  refill: { key: 'water', title: 'Water refills', singular: 'water refill', icon: 'droplet' },
  quiet: { key: 'quiet', title: 'Quiet spots', singular: 'quiet spot', icon: 'quiet' }
};
const AMENITIES = { restroom: 'Restroom', water: 'Water refill', quiet: 'Quiet spot', wifi: 'Wi-Fi', charging: 'Device charging' };
const AVAILABILITY = {
  working: 'Available according to visitor report',
  'out-of-order': 'Reported out of order',
  quiet: 'Reported quiet',
  busy: 'Reported busy'
};
const ACCESS = { public: 'Public access', customers: 'Customers only', restricted: 'Restricted access', unknown: 'Access unconfirmed' };
const FEES = { free: 'Free', paid: 'Fee required', unknown: 'Fee unconfirmed' };
const WHEELCHAIR = { yes: 'Wheelchair accessible', limited: 'Limited wheelchair access', no: 'Wheelchair access unavailable', unknown: 'Wheelchair access unconfirmed' };
const CONDITIONS = { working: 'Working', 'out-of-order': 'Out of order', quiet: 'Quiet', busy: 'Busy' };
const API_BASE = String(window.PITSTOP_API_BASE ?? '').replace(/\/+$/, '');
const TRAVEL = {
  walk: { action: 'Walk here', verb: 'Walk', kind: 'walking', pace: 'on foot' },
  drive: { action: 'Drive here', verb: 'Drive', kind: 'driving', pace: 'by car' }
};
const SHORTLIST_SIZE = 5;
const RESTROOM_PICK_LIMIT = 3;
const DAY = 86_400_000;
const state = {
  category: 'restroom',
  filters: new Set(['public']),
  includeUnknownFees: false,
  routeOpen: false,
  detailsView: null,
  travelMode: 'walk',
  origin: SAMPLE_ORIGIN,
  mode: 'sample',
  places: SAMPLE_PLACES,
  entries: [],
  selected: null,
  manualSelection: null,
  explanation: null,
  simulateRouterOutage: false,
  simulateBedrockOutage: false,
  reportsStatus: 'loading'
};
const $ = id => document.getElementById(id);
const results = $('results-content');
const routePanel = $('route-panel');
const mapDock = $('map-dock');
const feedbackDialog = $('feedback-dialog');
const feedbackForm = $('feedback-form');
const loadLiveButton = $('load-live');
const locationButton = $('use-location');
const mapCaption = $('map-caption');
let refreshController;
let lookupController;
let explanationController;
let restroomRatingsRequest;
let feedbackTarget;

for (const element of document.querySelectorAll('[data-icon]')) element.innerHTML = icons[element.dataset.icon] || '';

const map = createMap({
  element: $('map'), canvas: $('map-canvas'), tiles: $('map-tiles'), pins: $('map-pins'),
  icons, onSelect: id => selectPlace(id, true, 'map')
});

function escapeHTML(value) {
  return String(value ?? '').replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[char]);
}

function setStatus(message) {
  const status = $('live-status');
  status.textContent = message;
  status.hidden = !message;
}

function feeLabel(amenity) {
  return amenity.fee === 'free' && amenity.access !== 'public' ? 'No separate fee' : FEES[amenity.fee];
}

function hoursLabel(amenity) {
  if (amenity.openingHours === '24/7') return 'Mapped hours · Open 24 hours';
  return amenity.openingHours ? 'Mapped hours · ' + amenity.openingHours : 'Hours unconfirmed';
}

function distanceLabel(distance) {
  if (distance >= 1000) return (distance / 1000).toFixed(1) + ' km';
  return Math.max(1, Math.round(distance / 5) * 5) + ' m';
}

function routeMinutes(route) {
  return Number.isFinite(route.duration) ? Math.max(1, Math.ceil(route.duration / 60)) : null;
}

const reviewDateFormat = new Intl.DateTimeFormat(undefined, {
  month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short'
});
const reviewNumberFormat = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 });

function reviewTimestamp(value) {
  return '<time datetime="' + escapeHTML(value) + '">' + reviewDateFormat.format(new Date(value)) + '</time>';
}

function reviewCountLabel(count) {
  return count < 1000
    ? reviewNumberFormat.format(count)
    : reviewNumberFormat.format(Math.floor(count / 1000) * 1000) + '+';
}

function validReport(report, category, now) {
  const created = Date.parse(report.createdAt);
  if (report.category !== category || !Number.isFinite(created) || created > now + 60_000) return false;
  if (report.expiresAt && !(Date.parse(report.expiresAt) > now)) return false;
  if (category !== 'restroom') return Boolean(CONDITIONS[report.condition]);
  return now - created <= 30 * DAY && [report.cleanliness, report.safety].every(
    rating => Number.isInteger(rating) && rating >= 1 && rating <= 5
  );
}

function summarize(reports, category) {
  const now = Date.now();
  const recent = reports.filter(report => validReport(report, category, now))
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  const latest = recent[0];
  const summary = { count: recent.length, cleanliness: null, safety: null, condition: latest?.condition || null };
  if (category === 'restroom' && recent.length) {
    let weightTotal = 0;
    let cleanlinessTotal = 0;
    let safetyTotal = 0;
    for (const report of recent) {
      const age = Math.max(0, now - Date.parse(report.createdAt));
      const weight = 2 ** (-age / (14 * DAY));
      cleanlinessTotal += report.cleanliness * weight;
      safetyTotal += report.safety * weight;
      weightTotal += weight;
    }
    summary.cleanliness = Math.round(cleanlinessTotal / weightTotal * 10) / 10;
    summary.safety = Math.round(safetyTotal / weightTotal * 10) / 10;
  }
  return { summary, recent };
}

function setReports(entry, reports, category) {
  const result = summarize(reports, category);
  entry.summary = result.summary;
  entry.recent = result.recent;
  entry.amenityConditions = {
    water: summarize(reports, 'refill').summary.condition,
    quiet: summarize(reports, 'quiet').summary.condition
  };
}

function getEligible() {
  const category = CATEGORIES[state.category];
  return state.places.flatMap(place => {
    const amenity = place.amenities[category.key];
    if (!amenity || (state.filters.has('public') && amenity.access !== 'public')
        || (state.filters.has('wheelchair') && amenity.wheelchair !== 'yes')) return [];
    const qualifiedFee = amenity.access === 'public' &&
      (amenity.fee === 'free' || (state.includeUnknownFees && amenity.fee === 'unknown'));
    if (state.filters.has('free') && !qualifiedFee) return [];
    return [{ place, amenity, direct: distanceMeters(state.origin, place) }];
  }).sort((a, b) => a.direct - b.direct);
}

function rankScore(entry) {
  const { route, summary } = entry;
  const travel = Number.isFinite(route.duration) ? route.duration / 60 : route.distance / 72 + .45;
  let adjustment = 0;
  if (summary.condition === 'out-of-order' || summary.condition === 'busy') adjustment += 1.1;
  if (summary.condition === 'working' || summary.condition === 'quiet') adjustment -= .25;
  return travel + adjustment;
}

function selectedEntry() {
  return state.entries.find(entry => entry.place.id === state.selected);
}

async function requestAPI(path, options = {}) {
  const response = await fetch(API_BASE + path, options);
  if (!response.ok) {
    let details;
    try { details = await response.json(); } catch { /* Use general status message. */ }
    throw new Error(details?.message || (typeof details?.error === 'string' && details.error) || 'Request failed (' + response.status + ').');
  }
  return response.json();
}

function postAPI(path, payload, signal) {
  return requestAPI(path, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload), signal
  });
}

async function loadReports(ids, signal) {
  const query = new URLSearchParams();
  for (const id of ids) query.append('placeId', id);
  const result = await requestAPI('/api/reports?' + query, { signal });
  if (!Array.isArray(result.reports)) throw new Error('The feedback service returned an unexpected response.');
  return result.reports;
}

function clearRestroomRatings() {
  restroomRatingsRequest?.controller.abort();
  restroomRatingsRequest = null;
}

async function loadRestroomRatings(placeId) {
  clearRestroomRatings();
  const request = { placeId, controller: new AbortController() };
  restroomRatingsRequest = request;
  try {
    request.data = await requestAPI('/api/restroom-ratings?' + new URLSearchParams({ placeId }), {
      signal: request.controller.signal
    });
  } catch {
    request.failed = true;
  }
  if (restroomRatingsRequest === request) renderDetails(selectedEntry());
}

function baseRoute(origin, place, mode, travelMode) {
  const sample = mode === 'sample' && travelMode === 'walk' && !state.simulateRouterOutage
    ? getSampleRoute(origin, place) : null;
  if (sample) return { ...sample, kind: 'walking', travelMode };
  return { ...getStraightLineRoute(origin, place), kind: 'straight-line', travelMode };
}

async function resolveRoute(origin, entry, travelMode, signal) {
  try {
    const route = await fetchTravelRoute(origin, entry.place, { signal, mode: travelMode });
    return { ...route, kind: TRAVEL[travelMode].kind, travelMode };
  } catch {
    return entry.route;
  }
}

function applyRanking(entries) {
  state.entries = [...entries].sort((a, b) => {
    if (state.category === 'restroom') {
      const cleanliness = (b.summary.cleanliness ?? 0) - (a.summary.cleanliness ?? 0);
      if (cleanliness) return cleanliness;
    }
    return rankScore(a) - rankScore(b) || a.direct - b.direct;
  });
  state.selected = state.entries.some(entry => entry.place.id === state.manualSelection)
    ? state.manualSelection : state.entries[0]?.place.id || null;
  state.explanation = null;
}

async function refresh({ preserveSelection = false } = {}) {
  refreshController?.abort();
  explanationController?.abort();
  const controller = new AbortController();
  refreshController = controller;
  if (!preserveSelection) state.manualSelection = null;
  const { category, origin, mode, travelMode } = state;
  const eligible = getEligible();
  const entries = eligible.slice(0, SHORTLIST_SIZE).map(entry => ({
    ...entry, route: baseRoute(origin, entry.place, mode, travelMode), ...summarize([], category)
  }));
  state.eligibleCount = eligible.length;
  state.reportsStatus = entries.length ? 'loading' : 'ready';
  state.routesPending = (mode === 'live' || travelMode === 'drive') && !state.simulateRouterOutage && entries.length > 0;
  applyRanking(entries);
  render(true);
  if (!entries.length) return;

  const reportsTask = loadReports(entries.map(entry => entry.place.id), controller.signal);
  const routesTask = state.routesPending
    ? Promise.all(entries.map(entry => resolveRoute(origin, entry, travelMode, controller.signal)))
    : Promise.resolve(entries.map(entry => entry.route));

  const reportsSettled = reportsTask.then(reports => {
    if (controller.signal.aborted) return;
    state.reportsStatus = 'ready';
    for (const entry of entries) {
      setReports(entry, reports.filter(report => report.placeId === entry.place.id), category);
    }
    applyRanking(entries);
    render();
  }, () => {
    if (controller.signal.aborted) return;
    state.reportsStatus = 'unavailable';
    render();
  });
  const routesSettled = routesTask.then(routes => {
    if (controller.signal.aborted) return;
    state.routesPending = false;
    entries.forEach((entry, index) => { entry.route = routes[index]; });
    applyRanking(entries);
    render(true);
  });
  await Promise.all([reportsSettled, routesSettled]);
  if (!controller.signal.aborted) getExplanation();
}

function explainLocally(entry, recommended) {
  const { summary, amenity, route } = entry;
  const minutes = routeMinutes(route);
  const travel = TRAVEL[route.travelMode];
  const access = {
    public: 'has public access',
    customers: 'is available to customers',
    restricted: 'has restricted access',
    unknown: 'has unconfirmed access'
  }[amenity.access];
  const fee = {
    free: amenity.access === 'public' ? ' at no charge' : ' with no separate fee',
    paid: ' with a fee',
    unknown: ' with an unconfirmed fee'
  }[amenity.fee];
  const trip = minutes === null
    ? 'is ' + distanceLabel(route.distance) + ' away in a straight line' +
      (state.routesPending ? ' while we look up the ' + travel.kind + ' route' : ' with ' + travel.kind + ' time unavailable')
    : 'is about ' + minutes + ' min ' + travel.pace + ' (' + distanceLabel(route.distance) + ')';
  const details = [trip, access + fee];
  if (summary.condition) {
    details.push('was most recently reported as ' + CONDITIONS[summary.condition].toLowerCase());
  } else if (summary.count) {
    details.push('has recent visitor averages of ' + summary.cleanliness + '/5 for cleanliness and ' +
      summary.safety + '/5 for how safe people felt');
  } else if (state.reportsStatus === 'ready') {
    details.push('has no recent visitor reports');
  }
  return (recommended ? 'This top match ' : 'This option ') +
    new Intl.ListFormat('en', { type: 'conjunction' }).format(details) + '.';
}

async function getExplanation() {
  explanationController?.abort();
  const entry = selectedEntry();
  if (!entry || state.simulateBedrockOutage || state.routesPending || state.reportsStatus !== 'ready') return;
  const controller = new AbortController();
  explanationController = controller;
  const payload = {
    category: state.category,
    route: {
      durationMinutes: routeMinutes(entry.route), distanceMeters: Math.round(entry.route.distance),
      kind: entry.route.kind, travelMode: entry.route.travelMode
    },
    access: entry.amenity.access,
    fee: entry.amenity.fee,
    summary: entry.summary
  };
  try {
    const result = await postAPI('/api/recommendation', payload, controller.signal);
    if (controller.signal.aborted || typeof result.explanation !== 'string' || !result.explanation.trim()) return;
    state.explanation = result;
    const body = $('explanation-text');
    const source = $('explanation-source');
    if (body && source) {
      body.textContent = result.explanation;
      source.textContent = result.source === 'bedrock' ? 'AI-generated · Amazon Bedrock' : 'Rules-based explanation';
    }
  } catch { /* The locally derived explanation is already visible. */ }
}

function rawEvidence(entry) {
  const tags = Object.entries(entry.place.amenities).filter(([, amenity]) => amenity);
  const rows = tags.map(([key, amenity]) => {
    const condition = entry.amenityConditions?.[key];
    const label = key === 'quiet' && condition !== 'quiet' ? 'Potential quiet spot' : AMENITIES[key];
    return '<li><strong>' + label + '</strong> · ' + escapeHTML(ACCESS[amenity.access]) +
      ' · ' + escapeHTML(feeLabel(amenity)) + ' · ' + escapeHTML(WHEELCHAIR[amenity.wheelchair]) +
      '<br>' + escapeHTML(hoursLabel(amenity)) + (condition ? ' · ' + AVAILABILITY[condition] : '') +
      '<br>' + escapeHTML(amenity.evidence) + '</li>';
  }).join('');
  const osm = entry.place.osmUrl
    ? '<a href="' + escapeHTML(entry.place.osmUrl) + '" target="_blank" rel="noopener">OpenStreetMap listing</a>'
    : '';
  return '<details class="amenities-details"><summary>All amenities and access</summary><ul>' + rows + '</ul>' + osm + '</details>';
}

function restroomCommunity() {
  const { data, failed } = restroomRatingsRequest;
  if (failed) return communityWrapper('<p>Ratings are temporarily unavailable.</p>');
  if (!data) return communityWrapper('<p>Loading ratings…</p>');
  if (!data.count) return communityWrapper('<p>No reviews yet.</p>');

  const wholeStars = Math.floor(data.average);
  const stars = wholeStars + (data.average > wholeStars ? '+' : '') + (data.average === 1 ? ' star' : ' stars');
  const reviewCount = reviewCountLabel(data.count);
  const description = reviewNumberFormat.format(data.average) + ' out of 5 stars from ' +
    reviewNumberFormat.format(data.count) + (data.count === 1 ? ' review' : ' reviews');
  const overview = '<div class="rating-overview"><span class="rating-stars" aria-hidden="true" style="--rating-fill:' +
    data.average * 20 + '%">★★★★★</span><strong role="img" aria-label="' + description + '" title="' + description +
    '">' + stars + ' (' + reviewCount + ')</strong></div>';
  const metrics = '<div class="rating-summary"><span>Cleanliness <strong>' + data.cleanliness.toFixed(1) +
    '/5</strong></span><span>Felt safety <strong>' + data.safety.toFixed(1) + '/5</strong></span></div>';
  const reviews = data.reviews.map(review => {
    const average = (review.cleanliness + review.safety) / 2;
    return '<li><div class="review-header"><strong>' + average + (average === 1 ? ' star' : ' stars') + '</strong>' +
      reviewTimestamp(review.createdAt) + '</div><p>Cleanliness ' + review.cleanliness + '/5 · Felt safety ' +
      review.safety + '/5</p></li>';
  }).join('');
  return communityWrapper(overview + metrics + '<ul class="review-list" aria-label="Latest reviews">' + reviews + '</ul>');
}

function community(entry) {
  if (state.category === 'restroom') return restroomCommunity();

  const { summary, recent } = entry;
  let content = '<p>No recent visitor reports.</p>';
  if (state.reportsStatus === 'loading') content = '<p>Checking for recent reports…</p>';
  else if (state.reportsStatus === 'unavailable') content = '<p>Recent reports are temporarily unavailable.</p>';
  if (!summary.count) return communityWrapper(content);

  const reportLabel = summary.count + (summary.count === 1 ? ' report' : ' reports');
  const metrics = '<span class="rating-summary"><span>Latest condition <strong>' + CONDITIONS[summary.condition] +
    '</strong></span></span>';
  const latest = recent[0];
  const history = recent.slice(0, 5).map(report =>
    '<li>' + escapeHTML(CONDITIONS[report.condition]) + ' · ' + reviewTimestamp(report.createdAt) + '</li>'
  ).join('');
  content = metrics + '<p>' + reportLabel + ' · Latest ' + reviewTimestamp(latest.createdAt) + '</p>' +
    '<details class="feedback-history"><summary>Recent reports</summary><ul>' + history + '</ul></details>';
  return communityWrapper(content);
}

function communityWrapper(content) {
  return '<div class="community" id="selected-reviews" tabindex="-1"><div class="community-heading"><strong>Community feedback</strong>' +
    '<button class="text-button" type="button" data-feedback>Add feedback ' + icons['arrow-right'] +
    '</button></div>' + content + '</div>';
}

function renderPlace(entry, index) {
  const { amenity, place, route, summary } = entry;
  const selected = place.id === state.selected;
  const recommended = index === 0;
  const minutes = routeMinutes(route);
  const type = CATEGORIES[state.category];
  const eta = minutes === null
    ? distanceLabel(route.distance) + '<small>straight line</small>'
    : minutes + ' min<small>' + (state.mode === 'sample' ? 'sample ' + route.travelMode : TRAVEL[route.travelMode].pace) + '</small>';
  return '<article class="place-card' + (recommended ? ' best' : '') + (selected ? ' selected' : '') + '">' +
    '<button type="button" class="place-select" data-place-id="' + escapeHTML(place.id) + '" aria-pressed="' + selected + '">' +
    '<span class="place-icon">' + icons[type.icon] + '</span><span>' +
    (recommended ? '<span class="best-label">' + (state.routesPending ? 'Checking routes' : 'Recommended') + '</span>' : '') +
    '<span class="place-name">' + escapeHTML(place.name) + '</span>' +
    '<small>' + escapeHTML(place.category) + ' · ' + escapeHTML(ACCESS[amenity.access]) + '</small></span>' +
    '<span class="place-eta">' + eta + '</span></button>' +
    '</article>';
}

function whyThisStop(entry) {
  const recommended = entry === state.entries[0];
  const source = state.explanation?.source === 'bedrock' ? 'AI-generated · Amazon Bedrock' :
    state.simulateBedrockOutage ? 'Rules-based explanation · Simulated Bedrock outage' : 'Rules-based explanation';
  return '<div class="explanation"><p id="explanation-text">' +
    escapeHTML(state.explanation?.explanation || explainLocally(entry, recommended)) +
    '</p><div class="exp-source" id="explanation-source">' + source + '</div></div>' + rawEvidence(entry);
}

function renderDetails(entry) {
  const view = state.detailsView;
  if (entry && view === 'reviews' && state.category === 'restroom') {
    if (restroomRatingsRequest?.placeId !== entry.place.id) loadRestroomRatings(entry.place.id);
  } else {
    clearRestroomRatings();
  }
  $('nearby-places').hidden = !entry || !view;
  if (!entry || !view) {
    results.replaceChildren();
    return;
  }
  $('result-heading').textContent = { alternatives: 'Alternatives', reviews: 'Reviews', why: 'Why this stop' }[view];
  if (view === 'alternatives') {
    results.innerHTML = state.entries.map((item, index) => item === entry
      ? '' : renderPlace(item, index)).join('') || '<p class="empty-state">No other stops match your filters.</p>';
    return;
  }
  results.innerHTML = '<p class="detail-place-name">' + escapeHTML(entry.place.name) + '</p>' +
    (view === 'reviews' ? community(entry) : whyThisStop(entry));
}

const FILTER_NAMES = { public: 'Public access', free: 'Free, no purchase', wheelchair: 'Wheelchair access' };
const FILTER_HELP = {
  public: 'Shows amenities listed as open to the public. A fee may still apply.',
  free: 'Shows public amenities with no fee and no purchase required.'
};

function directionsURL(place, travelMode) {
  return 'https://www.google.com/maps/dir/?api=1&travelmode=' + TRAVEL[travelMode].kind + '&origin=' +
    encodeURIComponent(state.origin.lat + ',' + state.origin.lon) +
    '&destination=' + encodeURIComponent(place.lat + ',' + place.lon);
}

function emptyMessage() {
  const subject = 'No nearby ' + CATEGORIES[state.category].title.toLowerCase();
  const filters = Array.from(state.filters, key => key === 'free' && state.includeUnknownFees
    ? 'Free or unknown fees' : FILTER_NAMES[key]);
  return filters.length
    ? subject + ' match ' + new Intl.ListFormat('en', { type: 'conjunction' }).format(filters) + '.'
    : subject + ' were found.';
}

function restroomCleanlinessLabel(entry) {
  const score = entry.summary.cleanliness;
  if (score !== null) return score.toFixed(1) + '/5 cleanliness';
  if (state.reportsStatus === 'loading') return '';
  return state.reportsStatus === 'unavailable' ? 'Ratings unavailable' : 'No recent cleanliness rating';
}

function renderRestroomPicks(selected) {
  if (state.category !== 'restroom') return '';
  const picks = state.entries.slice(0, RESTROOM_PICK_LIMIT).map((entry, index) => {
    if (entry === selected) return '';
    const minutes = routeMinutes(entry.route);
    const travel = minutes === null ? distanceLabel(entry.route.distance) + ' straight line' :
      minutes + ' min ' + TRAVEL[entry.route.travelMode].pace;
    const cleanliness = restroomCleanlinessLabel(entry);
    return '<li value="' + (index + 1) + '"><button type="button" class="restroom-pick" data-map-action="pick" data-pick-id="' +
      escapeHTML(entry.place.id) + '"><strong>' + escapeHTML(entry.place.name) + '</strong><span>' +
      (cleanliness ? cleanliness + ' · ' : '') + travel + '</span></button></li>';
  }).filter(Boolean);
  return picks.length ? '<section class="restroom-picks" aria-label="More restroom picks"><h2>More restroom picks</h2>' +
    '<ol>' + picks.join('') + '</ol></section>' : '';
}

function renderMapDock(entry) {
  const focusedAction = document.activeElement?.dataset.mapAction;
  const selector = '<div class="travel-modes" role="group" aria-label="Travel mode">' +
    Object.entries(TRAVEL).map(([mode, travel]) => '<button type="button" class="travel-mode" data-travel-mode="' +
      mode + '" data-map-action="mode-' + mode + '" aria-pressed="' + (state.travelMode === mode) + '">' +
      icons[mode] + travel.verb + '</button>').join('') + '</div>';
  if (!entry) {
    const expand = state.filters.has('free') && !state.includeUnknownFees
      ? '<button class="dock-secondary" type="button" data-map-action="unknown-fees">Show places with unknown fees</button>'
      : '';
    mapDock.innerHTML = '<div class="dock-empty"><strong>' + escapeHTML(emptyMessage()) + '</strong>' + expand + '</div>';
    return;
  }
  const { place, amenity, route } = entry;
  const isTop = state.entries[0] === entry;
  const minutes = routeMinutes(route);
  const travel = minutes === null ? distanceLabel(route.distance) : minutes + ' min';
  const travelMode = route.travelMode;
  const routeCopy = TRAVEL[travelMode];
  const mode = minutes === null ? 'straight line' : state.mode === 'sample' ? 'sample ' + travelMode : travelMode;
  const access = amenity.access === 'public' && amenity.fee === 'free'
    ? 'Free · No purchase needed' : feeLabel(amenity) + ' · ' + ACCESS[amenity.access];
  const cleanliness = state.category === 'restroom' ? restroomCleanlinessLabel(entry) : '';
  const outage = state.category === 'refill' && entry.summary.condition === 'out-of-order'
    ? '<span class="dock-outage">Reported out of order</span>' : '';
  const canOpenExternal = state.mode === 'live' || travelMode === 'drive';
  const action = canOpenExternal && minutes === null
    ? '<a class="walk-button" data-map-action="walk" href="' + escapeHTML(directionsURL(place, travelMode)) +
      '" target="_blank" rel="noopener">' + routeCopy.action + ' ' + icons.external + '</a>'
    : '<button type="button" class="walk-button" data-map-action="walk" aria-controls="route-panel" aria-expanded="' +
      state.routeOpen + '">' + (minutes === null ? 'Route details' : routeCopy.action) + ' ' + icons['arrow-right'] + '</button>';
  const alternatives = state.entries.length > 1
    ? '<button class="dock-secondary" type="button" data-map-action="alternatives">Alternatives</button>' : '';
  mapDock.innerHTML = '<div class="dock-top"><div class="dock-trip"><strong>' + travel + '</strong><span>' + mode +
    '</span></div><div class="dock-place"><span class="dock-label">' +
    (isTop ? (state.routesPending ? 'Checking routes' : 'Recommended') : 'Selected stop') +
    '</span><strong>' + escapeHTML(place.name) + '</strong><span class="dock-access">' + escapeHTML(access) +
    '</span>' + (cleanliness ? '<span class="dock-access">' + cleanliness + '</span>' : '') +
    outage + '</div>' + action + '</div><div class="dock-links">' + selector + '<button class="dock-secondary" type="button" ' +
    'data-map-action="reviews">Reviews' + (state.category !== 'restroom' && entry.summary.count ? ' (' + entry.summary.count + ')' : '') +
    '</button>' + alternatives +
    '<button class="dock-secondary why-button" type="button" data-map-action="why" aria-label="Why this stop" title="Why this stop">' +
    icons.info + '<span>Why this stop</span></button></div>' + renderRestroomPicks(entry);
  if (focusedAction && focusedAction !== 'pick') {
    mapDock.querySelector('[data-map-action="' + focusedAction + '"]')?.focus({ preventScroll: true });
  }
}

function reveal(target) {
  if (!target) return;
  target.focus({ preventScroll: true });
  target.scrollIntoView({ block: 'nearest' });
}

function renderRoute(entry) {
  const { route, place } = entry;
  const minutes = routeMinutes(route);
  const isSample = state.mode === 'sample';
  const travelMode = route.travelMode;
  const routeCopy = TRAVEL[travelMode];
  const heading = minutes === null ? 'Straight-line distance' :
    (isSample ? 'Sample ' + routeCopy.kind : routeCopy.kind[0].toUpperCase() + routeCopy.kind.slice(1)) + ' route';
  const trip = minutes === null ? distanceLabel(route.distance) : minutes + ' min · ' + distanceLabel(route.distance);
  const steps = route.steps ?? [];
  const stepList = steps.map(step => (
    '<li>' + escapeHTML(step.instruction) + (step.distance > 25 ? ' <small>· ' + distanceLabel(step.distance) + '</small>' : '') + '</li>'
  )).join('');
  const external = isSample && travelMode === 'walk' ? '' :
    '<a class="directions-link" href="' + escapeHTML(directionsURL(place, travelMode)) +
    '" target="_blank" rel="noopener">Open ' + routeCopy.kind + ' directions ' + icons.external + '</a>';
  const drivingNote = travelMode === 'drive' && minutes !== null
    ? '<p class="route-details">The drive ends on a nearby road. Parking and any walk to the entrance are separate.</p>' : '';
  const directions = stepList
    ? '<details class="route-details" id="directions-steps"><summary>' + routeCopy.verb + ' to ' + escapeHTML(place.name) +
      ' · ' + steps.length + ' steps</summary><ol>' + stepList + '</ol></details>'
    : '<div class="route-details">' + (state.routesPending ? 'Looking up ' + routeCopy.kind + ' directions…' :
      (state.simulateRouterOutage ? 'Simulated routing outage · ' : '') +
      (travelMode === 'drive' ? 'Driving' : 'Walking') + ' time and turn-by-turn directions are unavailable.') + '</div>';
  const detailsWereOpen = $('directions-steps')?.open;
  routePanel.innerHTML = '<div class="route-card"><div class="route-top">' + icons[travelMode] + '<strong>' + heading +
    '</strong><small>' + trip + '</small>' + external + '</div>' + drivingNote + directions + '</div>';
  if ($('directions-steps') && (detailsWereOpen || state.routeOpen)) $('directions-steps').open = true;
}

function render(fit = false) {
  const entry = selectedEntry();
  const activePlaceId = document.activeElement?.dataset.placeId;
  $('area-name').textContent = state.origin === SAMPLE_ORIGIN ? 'Downtown Las Vegas' : state.origin.label;
  $('data-mode').innerHTML = '<span class="mode-dot' + (state.mode === 'live' ? ' live' : '') + '"></span> ' +
    (state.mode === 'live' ? 'Live OpenStreetMap' : 'Sample map');
  mapCaption.textContent = state.mode === 'live' ? 'Live · OpenStreetMap' : 'Sample · Las Vegas schematic';
  loadLiveButton.innerHTML = (state.mode === 'live' ? 'Use sample map ' : 'Find live places ') + icons['arrow-right'];
  $('remove-unknown-fees').hidden = !state.includeUnknownFees;
  renderDetails(entry);
  if (activePlaceId) {
    [...results.querySelectorAll('[data-place-id]')].find(button => button.dataset.placeId === activePlaceId)?.focus({ preventScroll: true });
  }

  map.setScene({
    origin: state.origin, points: state.entries.map(item => item.place), route: entry?.route,
    selected: state.selected, live: state.mode === 'live', fit
  });
  $('route-key').textContent = entry?.route.kind === 'straight-line' ? 'Straight line' :
    state.travelMode === 'drive' ? 'Driving route' : 'Walking route';
  document.querySelector('.line-swatch').classList.toggle('dashed', entry?.route.kind === 'straight-line');
  document.querySelector('.map-key').hidden = !entry;
  renderMapDock(entry);
  routePanel.hidden = !entry || !state.routeOpen;
  if (entry) renderRoute(entry);
  else routePanel.replaceChildren();
}

function selectPlace(id, userSelected, from) {
  if (!state.entries.some(entry => entry.place.id === id)) return;
  if (userSelected) state.manualSelection = id;
  if (state.selected === id) return;
  state.selected = id;
  state.explanation = null;
  render(true);
  if (from === 'results' && window.matchMedia('(max-width: 750px)').matches) {
    reveal(mapDock.querySelector('[data-map-action="walk"]'));
  }
  if (from === 'map') {
    const chosenMarker = [...$('map-pins').children].find(marker => marker.getAttribute('aria-pressed') === 'true');
    chosenMarker?.focus({ preventScroll: true });
  }
  getExplanation();
}

function changeControls(button, group, active) {
  for (const item of group.querySelectorAll('button[aria-pressed]')) {
    const selected = item === button ? active : item.getAttribute('aria-pressed') === 'true';
    item.classList.toggle('active', selected);
    item.setAttribute('aria-pressed', String(selected));
  }
}

$('category-tabs').addEventListener('click', event => {
  const button = event.target.closest('[data-category]');
  if (!button || button.dataset.category === state.category) return;
  const oldButton = $('category-tabs').querySelector('[aria-pressed="true"]');
  changeControls(oldButton, $('category-tabs'), false);
  changeControls(button, $('category-tabs'), true);
  state.category = button.dataset.category;
  state.detailsView = null;
  refresh();
});

document.querySelector('.filters').addEventListener('click', event => {
  const info = event.target.closest('[data-filter-info]');
  if (info) {
    const showHelp = info.getAttribute('aria-expanded') !== 'true';
    for (const trigger of event.currentTarget.querySelectorAll('[data-filter-info]')) {
      trigger.setAttribute('aria-expanded', String(showHelp && trigger === info));
    }
    const help = $('filter-help');
    help.textContent = showHelp ? FILTER_HELP[info.dataset.filterInfo] : '';
    help.hidden = !showHelp;
    return;
  }

  const button = event.target.closest('[data-filter]');
  if (!button) return;
  const key = button.dataset.filter;
  const active = !state.filters.has(key);
  if (key === 'free') state.includeUnknownFees = false;
  if (active) state.filters.add(key);
  else state.filters.delete(key);
  changeControls(button, event.currentTarget, active);
  refresh();
});

$('remove-unknown-fees').addEventListener('click', () => {
  state.includeUnknownFees = false;
  document.querySelector('[data-filter="free"]').focus();
  refresh();
});

mapDock.addEventListener('click', event => {
  const button = event.target.closest('button[data-map-action]');
  if (!button) return;
  const travelMode = button.dataset.travelMode;
  if (travelMode) {
    if (state.travelMode !== travelMode) {
      state.manualSelection = state.selected;
      state.travelMode = travelMode;
      refresh({ preserveSelection: true });
    }
    return;
  }
  switch (button.dataset.mapAction) {
    case 'walk':
      state.routeOpen = !state.routeOpen;
      render();
      if (state.routeOpen) reveal(routePanel);
      break;
    case 'alternatives':
    case 'reviews':
    case 'why':
      state.detailsView = button.dataset.mapAction;
      render();
      reveal($('result-heading'));
      break;
    case 'unknown-fees':
      state.includeUnknownFees = true;
      refresh();
      document.querySelector('[data-filter="free"]').focus({ preventScroll: true });
      break;
    case 'pick':
      selectPlace(button.dataset.pickId, true, 'picks');
      reveal(mapDock.querySelector('[data-map-action="walk"]'));
      break;
  }
});

$('close-results').addEventListener('click', () => {
  const view = state.detailsView;
  state.detailsView = null;
  render();
  reveal(mapDock.querySelector('[data-map-action="' + view + '"]'));
});

results.addEventListener('click', event => {
  const place = event.target.closest('[data-place-id]');
  if (place) selectPlace(place.dataset.placeId, true, 'results');
  if (event.target.closest('[data-feedback]')) openFeedback();
});

async function loadLive(origin) {
  lookupController?.abort();
  const controller = new AbortController();
  lookupController = controller;
  loadLiveButton.disabled = true;
  locationButton.disabled = true;
  setStatus('Looking up nearby amenities in OpenStreetMap…');
  try {
    const places = await fetchNearbyPlaces(origin, { signal: controller.signal });
    if (controller.signal.aborted) return;
    state.mode = 'live';
    state.origin = origin;
    state.places = places;
    setStatus('');
    refresh();
  } catch {
    if (!controller.signal.aborted) {
      setStatus(state.mode === 'sample'
        ? 'Live places are temporarily unavailable. The Las Vegas sample is still displayed.'
        : 'Live places could not be refreshed. The previous results are still displayed.');
    }
  } finally {
    if (!controller.signal.aborted) {
      loadLiveButton.disabled = false;
      locationButton.disabled = false;
    }
  }
}

loadLiveButton.addEventListener('click', () => {
  if (state.mode === 'sample') {
    loadLive(SAMPLE_ORIGIN);
    return;
  }
  setStatus('');
  state.mode = 'sample';
  state.origin = SAMPLE_ORIGIN;
  state.places = SAMPLE_PLACES;
  refresh();
});
locationButton.addEventListener('click', () => {
  if (!navigator.geolocation) {
    setStatus('Location is unavailable in this browser. Use the displayed starting point.');
    return;
  }
  locationButton.disabled = true;
  setStatus('Waiting for your location…');
  navigator.geolocation.getCurrentPosition(position => {
    const { latitude: lat, longitude: lon } = position.coords;
    loadLive({ lat, lon, label: 'Your current location' });
  }, error => {
    locationButton.disabled = false;
    setStatus(error.code === 1
      ? 'Location permission was denied. You can keep using the displayed starting point.'
      : 'Your location could not be determined. You can keep using the displayed starting point.');
  }, { enableHighAccuracy: false, timeout: 9000, maximumAge: 60_000 });
});

function options(name, question, choices, scale) {
  return '<fieldset><legend>' + question + '</legend><div class="rating-options">' +
    choices.map(([value, text]) => '<label class="rating-option"><input type="radio" required name="' +
      name + '" value="' + value + '"><span>' + text + '</span></label>').join('') +
    '</div>' + (scale ? '<p class="rating-labels">' + scale + '</p>' : '') + '</fieldset>';
}

function openFeedback() {
  const entry = selectedEntry();
  if (!entry) return;
  const { category } = state;
  feedbackTarget = { placeId: entry.place.id, category };
  feedbackForm.reset();
  $('feedback-error').hidden = true;
  $('feedback-place').textContent = entry.place.name + (state.mode === 'sample' ? ' · Sample place' : '');
  const choices = [1, 2, 3, 4, 5].map(value => [value, value]);
  $('feedback-fields').innerHTML = category === 'restroom'
    ? options('cleanliness', 'How clean was the restroom?', choices, '1 · Very dirty / 5 · Very clean')
      + options('safety', 'How safe did you feel during your visit?', choices, '1 · Very unsafe / 5 · Very safe')
    : options('condition', category === 'refill' ? 'How was the refill station?' : 'How quiet was the spot?',
      category === 'refill' ? [['working', 'Working'], ['out-of-order', 'Out of order']] : [['quiet', 'Quiet'], ['busy', 'Busy']]);
  feedbackDialog.showModal();
}

$('close-feedback').addEventListener('click', () => feedbackDialog.close());
feedbackForm.addEventListener('submit', async event => {
  event.preventDefault();
  if (!feedbackTarget) return;
  const button = $('feedback-submit');
  const error = $('feedback-error');
  const form = new FormData(feedbackForm);
  const payload = { ...feedbackTarget };
  if (payload.category === 'restroom') {
    payload.cleanliness = Number(form.get('cleanliness'));
    payload.safety = Number(form.get('safety'));
  } else {
    payload.condition = form.get('condition');
  }
  button.disabled = true;
  $('close-feedback').disabled = true;
  error.hidden = true;
  try {
    const result = await postAPI('/api/reports', payload);
    if (!result.report) throw new Error('The feedback service returned an unexpected response.');
    feedbackDialog.close();
    if (payload.category === 'restroom' && restroomRatingsRequest?.placeId === payload.placeId) clearRestroomRatings();
    state.manualSelection = payload.placeId;
    setStatus('Feedback saved.');
    await refresh({ preserveSelection: true });
    results.querySelector('[data-feedback]')?.focus({ preventScroll: true });
  } catch (failure) {
    error.textContent = 'Feedback could not be saved. ' + failure.message;
    error.hidden = false;
  } finally {
    button.disabled = false;
    $('close-feedback').disabled = false;
  }
});

feedbackDialog.addEventListener('cancel', event => {
  if ($('feedback-submit').disabled) event.preventDefault();
});
$('zoom-in').addEventListener('click', () => map.zoom(1));
$('zoom-out').addEventListener('click', () => map.zoom(-1));
$('recenter').addEventListener('click', () => map.fit());
$('demo-router').addEventListener('change', event => {
  state.simulateRouterOutage = event.target.checked;
  refresh({ preserveSelection: true });
});
$('demo-bedrock').addEventListener('change', event => {
  state.simulateBedrockOutage = event.target.checked;
  explanationController?.abort();
  state.explanation = null;
  render();
  getExplanation();
});

refresh();
