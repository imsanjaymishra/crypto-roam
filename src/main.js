import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import {
  CRYPTOS,
  TRANSPORT_MODES,
  US_HUBS,
  HOMES,
  GEAR,
  formatMoney,
} from './data.js';
import { EconomyEngine } from './economy.js';
import { SoundEngine } from './audio.js';
import { WeatherFxOverlay } from './fx.js';
import { CharacterRig } from './character.js';

const TIME_PRESETS = [
  {
    name: 'NOON',
    label: '☀️ TIME: NOON',
    sky: {
      'sky-color': '#2b7de9',
      'sky-horizon-blend': 0.55,
      'horizon-color': '#cbe8ff',
      'horizon-fog-blend': 0.75,
      'fog-color': '#cbe8ff',
      'fog-ground-blend': 0.6,
    },
  },
  {
    name: 'GOLDEN',
    label: '🌅 TIME: GOLDEN HOUR',
    sky: {
      'sky-color': '#324a88',
      'sky-horizon-blend': 0.65,
      'horizon-color': '#ff9e64',
      'horizon-fog-blend': 0.8,
      'fog-color': '#f5a978',
      'fog-ground-blend': 0.65,
    },
  },
  {
    name: 'NIGHT',
    label: '🌙 TIME: NEON NIGHT',
    sky: {
      'sky-color': '#070f24',
      'sky-horizon-blend': 0.5,
      'horizon-color': '#182b52',
      'horizon-fog-blend': 0.85,
      'fog-color': '#0f1c38',
      'fog-ground-blend': 0.72,
    },
  },
];

// Build real-world 3D USA MapLibre style: Esri Satellite + AWS Terrarium 3D Elevation + OpenFreeMap 3D Buildings & Roads
function createUsaStyle() {
  return {
    version: 8,
    glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
    sources: {
      satellite: {
        type: 'raster',
        tiles: [
          'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
        ],
        tileSize: 256,
        maxzoom: 19,
        attribution: 'Esri World Imagery',
      },
      terrainDem: {
        type: 'raster-dem',
        tiles: ['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'],
        tileSize: 256,
        encoding: 'terrarium',
        maxzoom: 15,
      },
      openmaptiles: {
        type: 'vector',
        url: 'https://tiles.openfreemap.org/planet',
      },
    },
    terrain: {
      source: 'terrainDem',
      exaggeration: 1.35,
    },
    sky: TIME_PRESETS[0].sky,
    layers: [
      {
        id: 'satellite-base',
        type: 'raster',
        source: 'satellite',
        paint: { 'raster-saturation': 0.14, 'raster-contrast': 0.08 },
      },
      {
        id: 'real-roads-glow',
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'transportation',
        filter: ['in', ['get', 'class'], ['literal', ['motorway', 'trunk', 'primary', 'secondary']]],
        paint: {
          'line-color': '#ffd166',
          'line-opacity': 0.22,
          'line-width': ['interpolate', ['linear'], ['zoom'], 8, 1, 16, 4.5],
        },
      },
      {
        id: 'real-3d-buildings',
        type: 'fill-extrusion',
        source: 'openmaptiles',
        'source-layer': 'building',
        minzoom: 13.2,
        paint: {
          'fill-extrusion-color': [
            'interpolate',
            ['linear'],
            ['coalesce', ['get', 'render_height'], 12],
            0, '#cfd8e6',
            30, '#a6bdd9',
            90, '#7ba4d4',
            220, '#5a88c4',
          ],
          'fill-extrusion-height': ['coalesce', ['get', 'render_height'], 12],
          'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0],
          'fill-extrusion-opacity': 0.84,
        },
      },
      {
        id: 'us-place-labels',
        type: 'symbol',
        source: 'openmaptiles',
        'source-layer': 'place',
        filter: ['in', ['get', 'class'], ['literal', ['city', 'town', 'state']]],
        layout: {
          'text-field': ['coalesce', ['get', 'name:en'], ['get', 'name']],
          'text-font': ['Noto Sans Bold'],
          'text-size': ['interpolate', ['linear'], ['zoom'], 4, 11, 12, 16],
        },
        paint: {
          'text-color': '#ffffff',
          'text-halo-color': 'rgba(8, 15, 28, 0.85)',
          'text-halo-width': 1.8,
        },
      },
    ],
  };
}

function haversineMeters(lat1, lng1, lat2, lng2) {
  const R = 6371000;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function boot() {
  const economy = new EconomyEngine();
  const sound = new SoundEngine();
  const fx = new WeatherFxOverlay(document.getElementById('fx-canvas'));
  const characterRig = new CharacterRig(document.getElementById('player-canvas'));

  // Player live GPS & movement state (starts right at Googleplex, Mountain View CA!)
  const player = {
    lat: US_HUBS[0].lat,
    lng: US_HUBS[0].lng,
    heading: 18, // degrees clockwise from North
    speedKmh: 0,
    speedMultiplier: 1,
    autoCruise: false,
    modeId: 'walk',
    currentHub: US_HUBS[0],
    biome: US_HUBS[0].biome,
    timeIdx: 0,
    activeShopTab: 'vehicles',
  };

  const keys = new Set();

  // Initialize MapLibre 3D real-world USA map
  const map = new maplibregl.Map({
    container: 'map',
    style: createUsaStyle(),
    center: [player.lng, player.lat],
    zoom: TRANSPORT_MODES.walk.zoom,
    pitch: TRANSPORT_MODES.walk.pitch,
    bearing: player.heading,
    maxPitch: 78,
    antialias: true,
    attributionControl: false,
    keyboard: false,
  });

  // DOM refs
  const playerRig = document.getElementById('player-rig');
  const playerLabel = document.getElementById('player-label');
  const locationNameEl = document.getElementById('location-name');
  const weatherPillEl = document.getElementById('weather-pill');
  const gpsCoordsEl = document.getElementById('gps-coords');
  const distanceEl = document.getElementById('distance-traveled');
  const energyBarEl = document.getElementById('energy-bar');
  const energyValEl = document.getElementById('energy-val');
  const passportEl = document.getElementById('passport-count');
  const milestoneRowEl = document.getElementById('milestone-row');
  const radarRoutesEl = document.getElementById('radar-routes');
  const radarBestBadgeEl = document.getElementById('radar-best-badge');
  const netWorthEl = document.getElementById('net-worth-val');
  const btcMiniEl = document.getElementById('btc-balance-mini');
  const fiatMiniEl = document.getElementById('fiat-balance-mini');
  const speedNumEl = document.getElementById('speed-num');
  const speedBarFillEl = document.getElementById('speed-bar-fill');
  const speedMultSlider = document.getElementById('speed-mult-slider');
  const speedMultValEl = document.getElementById('speed-mult-val');
  const headingLabelEl = document.getElementById('heading-label');
  const altitudeLabelEl = document.getElementById('altitude-label');
  const cryptoTickerEl = document.getElementById('crypto-ticker');
  const toastEl = document.getElementById('toast');

  const drawerHubs = document.getElementById('drawer-hubs');
  const drawerWallet = document.getElementById('drawer-wallet');
  const drawerShop = document.getElementById('drawer-shop');
  const hubsGrid = document.getElementById('hubs-grid');
  const cryptoList = document.getElementById('crypto-list');
  const shopGrid = document.getElementById('shop-grid');
  const walletFiatBig = document.getElementById('wallet-fiat-big');
  const walletCryptoBig = document.getElementById('wallet-crypto-big');
  const sandboxCheckbox = document.getElementById('sandbox-checkbox');
  const btnSound = document.getElementById('btn-sound');
  const btnTimeCycle = document.getElementById('btn-time-cycle');

  let toastTimer = null;
  function showToast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('visible'), 2200);
  }

  function closeAllDrawers() {
    drawerHubs.classList.add('hidden');
    drawerWallet.classList.add('hidden');
    drawerShop.classList.add('hidden');
  }

  function toggleDrawer(el) {
    const wasHidden = el.classList.contains('hidden');
    closeAllDrawers();
    if (wasHidden) {
      el.classList.remove('hidden');
      renderHubs();
      renderWallet();
      renderShop();
    }
  }

  // --- World Collectible Real-Logo Crypto Coins ---
  const worldCoins = [];

  function spawnCoinsAround(centerLat, centerLng, count = 18) {
    // Clear far-away coins first
    for (let i = worldCoins.length - 1; i >= 0; i--) {
      const dist = haversineMeters(centerLat, centerLng, worldCoins[i].lat, worldCoins[i].lng);
      if (dist > 4500) {
        worldCoins[i].marker.remove();
        worldCoins.splice(i, 1);
      }
    }

    const mode = TRANSPORT_MODES[player.modeId];
    const spreadDeg = mode.maxKmh > 250 ? 0.02 : mode.maxKmh > 60 ? 0.006 : 0.0022;

    while (worldCoins.length < count) {
      const { coin, qty } = EconomyEngine.pickRandomCoinDrop();
      const angle = Math.random() * Math.PI * 2;
      const r = (0.18 + Math.random() * 0.82) * spreadDeg;
      const lat = centerLat + Math.cos(angle) * r;
      const lng = centerLng + (Math.sin(angle) * r) / Math.cos((centerLat * Math.PI) / 180);

      const el = document.createElement('div');
      el.className = 'coin-marker';
      el.title = `Collect ${EconomyEngine.formatCoinQty(coin.id, qty)}`;
      el.innerHTML = `<div class="coin-float"><div class="coin-marker-inner" style="--coin-glow:${coin.color}">${coin.svg}</div></div>`;

      const marker = new maplibregl.Marker({ element: el, anchor: 'center' }).setLngLat([lng, lat]).addTo(map);
      const entry = { id: Math.random(), coin, qty, lat, lng, marker };

      // Allow clicking directly on a visible coin to collect it if nearby!
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        collectCoin(entry);
      });
      worldCoins.push(entry);
    }
  }

  function collectCoin(entry) {
    const idx = worldCoins.indexOf(entry);
    if (idx === -1) return;
    worldCoins.splice(idx, 1);
    entry.marker.remove();

    economy.addCrypto(entry.coin.id, entry.qty);
    sound.playCoinPickup();
    const label = `+${EconomyEngine.formatCoinQty(entry.coin.id, entry.qty)}`;
    fx.spawnPickupText(label, entry.coin.color);
    showToast(`COLLECTED ${label}`);
    updateHud();
  }

  // Place iconic US Landmark Pins & Golden Profit-Route Guide Line on the real map
  map.on('load', () => {
    map.addSource('profit-route', {
      type: 'geojson',
      data: { type: 'FeatureCollection', features: [] },
    });
    map.addLayer({
      id: 'profit-route-glow',
      type: 'line',
      source: 'profit-route',
      paint: {
        'line-color': '#38d982',
        'line-width': 6,
        'line-opacity': 0.55,
        'line-blur': 3,
      },
    });
    map.addLayer({
      id: 'profit-route-core',
      type: 'line',
      source: 'profit-route',
      paint: {
        'line-color': '#f7c348',
        'line-width': 2.5,
        'line-dasharray': [2, 1.5],
      },
    });

    for (const hub of US_HUBS) {
      const el = document.createElement('div');
      el.className = 'landmark-marker';
      el.innerHTML = `<div class="landmark-badge">${hub.icon} ${hub.name}</div><div class="landmark-stem"></div>`;
      el.addEventListener('click', () => teleportToHub(hub));
      new maplibregl.Marker({ element: el, anchor: 'bottom' }).setLngLat([hub.lng, hub.lat]).addTo(map);
    }
    spawnCoinsAround(player.lat, player.lng, 22);
    updateHud();
    updateProfitRadar();
  });

  function setMode(modeId, notify = true) {
    const mode = TRANSPORT_MODES[modeId];
    if (!mode) return;
    if (!economy.canUseMode(modeId)) {
      showToast(`LOCKED · BUY ${mode.name.toUpperCase()} IN SHOP (${formatMoney(mode.priceUsd, economy.state.currency)})`);
      toggleDrawer(drawerShop);
      return;
    }
    player.modeId = modeId;
    player.speedMultiplier = 1;
    speedMultSlider.value = '1';
    speedMultValEl.textContent = '1×';
    playerLabel.textContent = mode.label;
    playerRig.classList.toggle('flying', modeId === 'flight');
    playerRig.classList.toggle('hyperloop', modeId === 'hyperloop');

    map.easeTo({ zoom: mode.zoom, pitch: mode.pitch, duration: 550 });
    document.querySelectorAll('.mode-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.mode === modeId);
    });
    if (notify) showToast(`MODE · ${mode.name.toUpperCase()} (${mode.maxKmh} KM/H)`);
  }

  function teleportToHub(hub) {
    player.lat = hub.lat;
    player.lng = hub.lng;
    player.currentHub = hub;
    player.biome = hub.biome;
    player.speedKmh = 0;

    const firstVisit = economy.markHubVisited(hub.id);
    if (firstVisit) {
      economy.addCrypto('BTC', 0.05);
      fx.spawnPickupText('+0.0500 BTC DISCOVERY BONUS!', '#F7931A');
      sound.playBuyChime();
    }

    const mode = TRANSPORT_MODES[player.modeId];
    map.jumpTo({ center: [hub.lng, hub.lat], zoom: mode.zoom, pitch: mode.pitch, bearing: player.heading });
    spawnCoinsAround(hub.lat, hub.lng, 22);
    closeAllDrawers();
    updateHud();
    showToast(`ARRIVED · ${hub.name.toUpperCase()} (${hub.city})`);
  }

  async function searchUsPlace(query) {
    const q = query.trim();
    if (!q) return;
    showToast(`SEARCHING USA · ${q.toUpperCase()}...`);
    try {
      const url = `https://nominatim.openstreetmap.org/search?format=json&countrycodes=us&limit=1&q=${encodeURIComponent(q)}`;
      const res = await fetch(url);
      const data = await res.json();
      if (!data || !data.length) {
        showToast('LOCATION NOT FOUND IN USA');
        return;
      }
      const hit = data[0];
      const lat = parseFloat(hit.lat);
      const lng = parseFloat(hit.lon);
      player.lat = lat;
      player.lng = lng;
      player.currentHub = {
        id: 'custom',
        name: hit.display_name.split(',')[0],
        city: hit.display_name.split(',').slice(1, 3).join(',').trim() || 'USA',
        weather: '☀️ REAL-WORLD GPS',
        biome: lat > 42 ? 'fog' : 'clear',
      };
      player.biome = player.currentHub.biome;
      const mode = TRANSPORT_MODES[player.modeId];
      map.jumpTo({ center: [lng, lat], zoom: mode.zoom, pitch: mode.pitch });
      spawnCoinsAround(lat, lng, 22);
      closeAllDrawers();
      updateHud();
      showToast(`TELEPORTED · ${player.currentHub.name.toUpperCase()}`);
    } catch {
      showToast('SEARCH UNAVAILABLE — USE USA HUBS');
    }
  }

  function cycleTimeOfDay() {
    player.timeIdx = (player.timeIdx + 1) % TIME_PRESETS.length;
    const preset = TIME_PRESETS[player.timeIdx];
    btnTimeCycle.textContent = preset.label;
    if (map.setSky) map.setSky(preset.sky);
    showToast(`SKY · ${preset.name}`);
  }

  // --- Live Profit Route Scanner & Golden Map Guide ---
  function bearingDeg(lat1, lng1, lat2, lng2) {
    const y = Math.sin(((lng2 - lng1) * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180);
    const x =
      Math.cos((lat1 * Math.PI) / 180) * Math.sin((lat2 * Math.PI) / 180) -
      Math.sin((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.cos(((lng2 - lng1) * Math.PI) / 180);
    return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
  }

  function updateProfitRadar() {
    if (!radarRoutesEl || worldCoins.length === 0) return;

    const sectors = [
      { id: 'N', name: 'NORTH ROUTE', arrow: '↑', heading: 0, totalUsd: 0, count: 0, bestCoin: null, bestVal: 0 },
      { id: 'E', name: 'EAST ROUTE', arrow: '→', heading: 90, totalUsd: 0, count: 0, bestCoin: null, bestVal: 0 },
      { id: 'S', name: 'SOUTH ROUTE', arrow: '↓', heading: 180, totalUsd: 0, count: 0, bestCoin: null, bestVal: 0 },
      { id: 'W', name: 'WEST ROUTE', arrow: '←', heading: 270, totalUsd: 0, count: 0, bestCoin: null, bestVal: 0 },
    ];

    for (const c of worldCoins) {
      const brg = bearingDeg(player.lat, player.lng, c.lat, c.lng);
      const valUsd = c.qty * (economy.prices[c.coin.id] || c.coin.priceUsd);
      const idx = Math.floor(((brg + 45) % 360) / 90);
      const sec = sectors[idx];
      sec.totalUsd += valUsd;
      sec.count += 1;
      if (valUsd > sec.bestVal) {
        sec.bestVal = valUsd;
        sec.bestCoin = c;
      }
    }

    // Sort highest profit route first
    const ranked = [...sectors].sort((a, b) => b.totalUsd - a.totalUsd);
    const top = ranked[0];
    const curr = economy.state.currency;

    if (radarBestBadgeEl) {
      radarBestBadgeEl.textContent = `BEST: ${top.arrow} ${top.name.split(' ')[0]}`;
    }

    radarRoutesEl.innerHTML = ranked
      .slice(0, 3)
      .map((s, i) => {
        const leadSym = s.bestCoin ? s.bestCoin.coin.symbol : 'BTC';
        const targetHeading = s.bestCoin
          ? Math.round(bearingDeg(player.lat, player.lng, s.bestCoin.lat, s.bestCoin.lng))
          : s.heading;
        return `<button class="radar-row ${i === 0 ? 'top' : ''}" data-steer-heading="${targetHeading}" title="Click to steer toward ${s.name}">
          <div class="radar-dir">
            <span class="radar-arrow">${s.arrow}</span>
            <div>
              <div>${s.name}</div>
              <div class="radar-meta">${s.count} coins · Top: ${leadSym} · Click to steer</div>
            </div>
          </div>
          <div class="radar-val">${formatMoney(s.totalUsd, curr)}</div>
        </button>`;
      })
      .join('');

    radarRoutesEl.querySelectorAll('[data-steer-heading]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const targetH = Number(btn.dataset.steerHeading);
        player.heading = targetH;
        player.autoCruise = true;
        map.jumpTo({ bearing: player.heading });
        showToast(`STEERING TO HIGH-PROFIT ROUTE (${targetH}°)`);
      });
    });

    // Update golden profit guide line on the 3D map pointing to the richest nearby coin!
    const src = map.getSource('profit-route');
    if (src && top.bestCoin) {
      src.setData({
        type: 'Feature',
        geometry: {
          type: 'LineString',
          coordinates: [
            [player.lng, player.lat],
            [top.bestCoin.lng, top.bestCoin.lat],
          ],
        },
      });
    }
  }

  // --- UI Renderers ---
  function updateHud() {
    const curr = economy.state.currency;
    locationNameEl.textContent = `${player.currentHub.name.toUpperCase()} · ${player.currentHub.city.toUpperCase()}`;
    weatherPillEl.textContent = player.currentHub.weather;
    gpsCoordsEl.textContent = `${Math.abs(player.lat).toFixed(4)}° ${player.lat >= 0 ? 'N' : 'S'}, ${Math.abs(player.lng).toFixed(4)}° ${player.lng >= 0 ? 'E' : 'W'}`;
    distanceEl.textContent = `${economy.state.distanceKm.toFixed(2)} KM TRAVELED`;
    energyBarEl.style.width = `${Math.round(economy.state.energy)}%`;
    energyValEl.textContent = `${Math.round(economy.state.energy)}%`;
    passportEl.textContent = `${economy.state.visitedHubs.length} / ${US_HUBS.length} HUBS`;
    const nextMs = economy.getNextMilestone();
    if (milestoneRowEl) {
      milestoneRowEl.textContent = nextMs
        ? `🎯 MILESTONE ${nextMs.km} KM → +${EconomyEngine.formatCoinQty(nextMs.coin, nextMs.qty)}`
        : `🏆 ALL USA DISTANCE MILESTONES COMPLETED!`;
    }

    netWorthEl.textContent = formatMoney(economy.getNetWorthUsd(), curr);
    btcMiniEl.textContent = `₿ ${(economy.state.balances.BTC || 0).toFixed(4)} BTC`;
    fiatMiniEl.textContent = `💵 ${formatMoney(economy.state.fiatUsd, curr)}`;

    // Sync transport lock states
    document.querySelectorAll('.mode-btn').forEach((btn) => {
      const m = btn.dataset.mode;
      btn.classList.toggle('locked', !economy.canUseMode(m));
      btn.classList.toggle('active', player.modeId === m);
    });

    // Live ticker pills (top 4 coins for clean HUD)
    cryptoTickerEl.innerHTML = CRYPTOS.slice(0, 4)
      .map((c) => {
        const chg = economy.priceChanges[c.id] || 0;
        const cls = chg >= 0 ? 'up' : 'down';
        return `<div class="ticker-pill">${c.svg}<span>${c.symbol}</span><span>${formatMoney(economy.prices[c.id], curr)}</span><span class="ticker-chg ${cls}">${chg >= 0 ? '+' : ''}${chg.toFixed(1)}%</span></div>`;
      })
      .join('');

    updateProfitRadar();
  }

  function renderHubs() {
    hubsGrid.innerHTML = US_HUBS.map((h) => {
      const visited = economy.state.visitedHubs.includes(h.id);
      return `<button class="hub-card ${visited ? 'visited' : ''}" data-hub="${h.id}">
        <div class="hub-title"><span>${h.icon} ${h.name}</span><span>${visited ? '✅' : '📍'}</span></div>
        <div class="hub-city">${h.city} · ${h.weather}</div>
        <div class="hub-blurb">${h.blurb}</div>
      </button>`;
    }).join('');
    hubsGrid.querySelectorAll('[data-hub]').forEach((el) => {
      el.addEventListener('click', () => {
        const hub = US_HUBS.find((h) => h.id === el.dataset.hub);
        if (hub) teleportToHub(hub);
      });
    });
  }

  function renderWallet() {
    const curr = economy.state.currency;
    walletFiatBig.textContent = formatMoney(economy.state.fiatUsd, curr);
    walletCryptoBig.textContent = formatMoney(economy.getCryptoValueUsd(), curr);

    cryptoList.innerHTML = CRYPTOS.map((c) => {
      const bal = economy.state.balances[c.id] || 0;
      const valUsd = bal * economy.prices[c.id];
      const chg = economy.priceChanges[c.id] || 0;
      return `<div class="crypto-row">
        <div class="crypto-left">
          <div class="crypto-logo">${c.svg}</div>
          <div>
            <div class="crypto-name">${c.name} (${c.symbol})</div>
            <div class="crypto-bal">${EconomyEngine.formatCoinQty(c.id, bal)} · ${formatMoney(valUsd, curr)}</div>
            <div class="crypto-price">Price: ${formatMoney(economy.prices[c.id], curr)} (${chg >= 0 ? '+' : ''}${chg.toFixed(1)}%)</div>
          </div>
        </div>
        <div class="crypto-actions">
          <button class="swap-btn buy" data-buy-coin="${c.id}">+BUY</button>
          <button class="swap-btn sell" data-sell-coin="${c.id}">SELL</button>
        </div>
      </div>`;
    }).join('');

    cryptoList.querySelectorAll('[data-sell-coin]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.sellCoin;
        const usd = economy.sellAllCrypto(id);
        if (usd > 0) {
          sound.playBuyChime();
          showToast(`SOLD ${id} FOR ${formatMoney(usd, economy.state.currency)}`);
          updateHud();
          renderWallet();
        }
      });
    });

    cryptoList.querySelectorAll('[data-buy-coin]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.buyCoin;
        const qty = economy.buyCryptoWithFiat(id, 1000);
        if (qty > 0) {
          sound.playCoinPickup();
          showToast(`BOUGHT ${EconomyEngine.formatCoinQty(id, qty)}`);
          updateHud();
          renderWallet();
        } else {
          showToast('NEED MORE FIAT — SELL CRYPTO OR COLLECT COINS');
        }
      });
    });
  }

  function renderShop() {
    const curr = economy.state.currency;
    const tab = player.activeShopTab;
    sandboxCheckbox.checked = economy.state.sandbox;

    let items = [];
    if (tab === 'vehicles') {
      items = Object.values(TRANSPORT_MODES).filter((m) => m.priceUsd > 0);
    } else if (tab === 'homes') {
      items = HOMES;
    } else {
      items = GEAR;
    }

    shopGrid.innerHTML = items
      .map((item) => {
        const owned =
          tab === 'vehicles'
            ? economy.state.unlockedModes.includes(item.id)
            : tab === 'homes'
            ? !item.consumable && economy.state.ownedHomes.includes(item.id)
            : !item.consumable && economy.state.ownedGear.includes(item.id);
        const btcCost = (item.priceUsd / economy.prices.BTC).toFixed(4);
        return `<div class="shop-card ${owned ? 'owned' : ''}">
          <div>
            <div class="shop-head"><span>${item.icon}</span><span>${item.name}</span></div>
            <div class="shop-desc">${item.desc}</div>
          </div>
          <div>
            <div class="shop-price">${owned ? '✅ OWNED' : `${formatMoney(item.priceUsd, curr)} · ₿ ${btcCost} BTC`}</div>
            <div class="shop-buy-row" style="margin-top:8px">
              <button class="buy-btn" data-shop-buy="${item.id}" data-pay="fiat" ${owned ? 'disabled' : ''}>${owned ? 'OWNED' : `PAY ${curr}`}</button>
              <button class="buy-btn btc" data-shop-buy="${item.id}" data-pay="btc" ${owned ? 'disabled' : ''}>${owned ? 'OWNED' : 'PAY BTC'}</button>
            </div>
          </div>
        </div>`;
      })
      .join('');

    shopGrid.querySelectorAll('[data-shop-buy]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.shopBuy;
        const useBtc = btn.dataset.pay === 'btc';
        let ok = false;
        if (tab === 'vehicles') ok = economy.buyVehicle(id, useBtc);
        else if (tab === 'homes') ok = economy.buyHome(id, useBtc);
        else ok = economy.buyGear(id, useBtc);

        if (ok) {
          sound.playBuyChime();
          showToast('PURCHASE COMPLETE!');
          if (tab === 'vehicles') setMode(id, false);
          updateHud();
          renderShop();
          renderWallet();
        } else {
          showToast(useBtc ? 'NOT ENOUGH BTC' : `NOT ENOUGH ${economy.state.currency} — TRY PAY BTC!`);
        }
      });
    });
  }

  // --- Wire UI Events ---
  document.querySelectorAll('.curr-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      economy.state.currency = btn.dataset.curr;
      economy.save();
      document.querySelectorAll('.curr-btn').forEach((b) => {
        b.classList.toggle('active', b.dataset.curr === economy.state.currency);
      });
      updateHud();
      renderWallet();
      renderShop();
    });
  });

  document.querySelectorAll('.mode-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      sound.unlockOnGesture();
      setMode(btn.dataset.mode, true);
    });
  });

  document.getElementById('btn-map-hubs').addEventListener('click', () => toggleDrawer(drawerHubs));
  document.getElementById('btn-wallet').addEventListener('click', () => toggleDrawer(drawerWallet));
  document.getElementById('btn-shop').addEventListener('click', () => toggleDrawer(drawerShop));
  btnTimeCycle.addEventListener('click', cycleTimeOfDay);

  btnSound.addEventListener('click', () => {
    const on = sound.toggle();
    btnSound.textContent = on ? '🔊 SOUND' : '🔇 SOUND';
    btnSound.classList.toggle('active', on);
  });

  document.querySelectorAll('.close-drawer').forEach((b) => {
    b.addEventListener('click', closeAllDrawers);
  });

  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      player.activeShopTab = btn.dataset.tab;
      document.querySelectorAll('.tab-btn').forEach((t) => t.classList.toggle('active', t === btn));
      renderShop();
    });
  });

  sandboxCheckbox.addEventListener('change', () => {
    economy.state.sandbox = sandboxCheckbox.checked;
    economy.save();
    updateHud();
    showToast(economy.state.sandbox ? 'SANDBOX ON · ALL 7 MODES UNLOCKED' : 'PROGRESSION MODE ACTIVE');
  });

  const searchInput = document.getElementById('us-search-input');
  document.getElementById('us-search-btn').addEventListener('click', () => searchUsPlace(searchInput.value));
  searchInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') searchUsPlace(searchInput.value);
  });

  speedMultSlider.addEventListener('input', () => {
    player.speedMultiplier = Number(speedMultSlider.value) || 1;
    speedMultValEl.textContent = `${player.speedMultiplier}×`;
  });
  speedMultSlider.addEventListener('change', () => speedMultSlider.blur());
  speedMultSlider.addEventListener('pointerup', () => speedMultSlider.blur());

  // Keyboard navigation & shortcuts
  window.addEventListener('keydown', (e) => {
    if (document.activeElement === searchInput) return;
    if (sound.unlockOnGesture()) {
      btnSound.textContent = '🔊 SOUND';
      btnSound.classList.add('active');
    }
    const k = e.key.toLowerCase();
    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) {
      e.preventDefault();
    }
    keys.add(k);

    if (e.code === 'Space') {
      player.autoCruise = !player.autoCruise;
      showToast(player.autoCruise ? 'AUTO-WALK / CRUISE · ON (SPACE TO STOP)' : 'AUTO-CRUISE · OFF');
    } else if (k === 'escape') closeAllDrawers();
    else if (k === 'm') toggleDrawer(drawerHubs);
    else if (k === 'b') toggleDrawer(drawerWallet);
    else if (k === 'p') toggleDrawer(drawerShop);
    else if (k === 'g') cycleTimeOfDay();
    else if (k === ']' || k === '=' || k === '+') {
      player.speedMultiplier = Math.min(50, player.speedMultiplier + (player.speedMultiplier >= 10 ? 5 : 1));
      speedMultSlider.value = String(player.speedMultiplier);
      speedMultValEl.textContent = `${player.speedMultiplier}×`;
      showToast(`SPEED MULTIPLIER · ${player.speedMultiplier}×`);
    } else if (k === '[' || k === '-') {
      player.speedMultiplier = Math.max(1, player.speedMultiplier - (player.speedMultiplier > 10 ? 5 : 1));
      speedMultSlider.value = String(player.speedMultiplier);
      speedMultValEl.textContent = `${player.speedMultiplier}×`;
      showToast(`SPEED MULTIPLIER · ${player.speedMultiplier}×`);
    } else if (k >= '1' && k <= '7') {
      const ids = ['walk', 'bicycle', 'motorbike', 'car', 'train', 'hyperloop', 'flight'];
      setMode(ids[Number(k) - 1], true);
    }
  });
  window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
  window.addEventListener('blur', () => keys.clear());

  // Tick live crypto prices every 4s
  setInterval(() => {
    economy.tickMarket();
    updateHud();
    if (!drawerWallet.classList.contains('hidden')) renderWallet();
  }, 4000);

  // --- Main 60 FPS Simulation Loop ---
  let lastT = performance.now();
  let spawnTimer = 0;

  function loop(now) {
    requestAnimationFrame(loop);
    const dt = Math.min((now - lastT) / 1000, 0.05);
    lastT = now;

    const mode = TRANSPORT_MODES[player.modeId];
    const forward = keys.has('w') || keys.has('arrowup') || player.autoCruise;
    const backward = keys.has('s') || keys.has('arrowdown');
    if (backward && player.autoCruise) player.autoCruise = false;
    const left = keys.has('a') || keys.has('arrowleft');
    const right = keys.has('d') || keys.has('arrowright');
    const boost = keys.has('shift');

    // Smooth steering
    const turnRate = player.modeId === 'flight' ? 58 : player.modeId === 'hyperloop' ? 42 : 95;
    if (left) player.heading = (player.heading - turnRate * dt + 360) % 360;
    if (right) player.heading = (player.heading + turnRate * dt) % 360;

    // Smooth acceleration scaled by user's live Speed Multiplier (1x to 50x!)
    const topSpeed = (boost ? mode.boostKmh : mode.maxKmh) * player.speedMultiplier;
    const energyFactor = economy.state.energy > 5 ? 1 : 0.45;
    let targetSpeed = 0;
    if (forward) targetSpeed = topSpeed * energyFactor;
    else if (backward) targetSpeed = -topSpeed * 0.35;

    player.speedKmh += (targetSpeed - player.speedKmh) * Math.min(1, dt * 4.5);
    if (Math.abs(player.speedKmh) < 0.08 && !forward && !backward) player.speedKmh = 0;

    // Move player in real-world GPS coordinates (meters/sec -> lat/lng delta)
    if (Math.abs(player.speedKmh) > 0.05) {
      const mps = (player.speedKmh * 1000) / 3600;
      const distM = mps * dt;
      const rad = (player.heading * Math.PI) / 180;
      const dLat = (distM * Math.cos(rad)) / 111320;
      const dLng = (distM * Math.sin(rad)) / (111320 * Math.cos((player.lat * Math.PI) / 180));

      player.lat = Math.min(49.4, Math.max(24.4, player.lat + dLat));
      player.lng = Math.min(-66.8, Math.max(-124.8, player.lng + dLng));

      economy.state.distanceKm += Math.abs(distM) / 1000;
      const unlockedMs = economy.checkMilestones();
      for (const m of unlockedMs) {
        const rewardTxt = `+${EconomyEngine.formatCoinQty(m.coin, m.qty)}`;
        sound.playBuyChime();
        fx.spawnPickupText(`🏆 ${m.title.toUpperCase()}! ${rewardTxt}`, '#38d982');
        showToast(`MILESTONE ${m.km} KM · EARNED ${rewardTxt}`);
        updateHud();
      }
      const coldPenalty = player.biome === 'snow' && !economy.hasGear('snow-parka') ? 1.8 : 1.0;
      economy.state.energy = Math.max(2, economy.state.energy - mode.energyDrain * coldPenalty * dt * 0.25);

      map.jumpTo({
        center: [player.lng, player.lat],
        bearing: player.heading,
      });

      // Check coin pickups
      const pickupRadius = (mode.maxKmh > 250 ? 240 : mode.maxKmh > 60 ? 65 : 26) * (economy.hasGear('crypto-magnet') ? 2 : 1);
      for (let i = worldCoins.length - 1; i >= 0; i--) {
        const c = worldCoins[i];
        if (haversineMeters(player.lat, player.lng, c.lat, c.lng) <= pickupRadius) {
          collectCoin(c);
        }
      }

      // Periodically keep fresh real-logo crypto coins ahead along your journey
      spawnTimer += dt;
      if (spawnTimer > 1.5) {
        spawnTimer = 0;
        spawnCoinsAround(player.lat, player.lng, 22);
        updateProfitRadar();
      }

      // Check proximity to nearest iconic US hub
      for (const hub of US_HUBS) {
        if (haversineMeters(player.lat, player.lng, hub.lat, hub.lng) < 4500) {
          if (player.currentHub.id !== hub.id) {
            player.currentHub = hub;
            player.biome = hub.biome;
            if (economy.markHubVisited(hub.id)) {
              economy.addCrypto('BTC', 0.05);
              fx.spawnPickupText('+0.0500 BTC NEW HUB!', '#F7931A');
            }
          }
          break;
        }
      }
    } else if (left || right) {
      map.jumpTo({ bearing: player.heading });
    }

    // Update animated 3rd-person character / vehicle rig, speedometer, weather FX, and sound
    const steerDir = left ? -1 : right ? 1 : 0;
    characterRig.update(dt, player.modeId, player.speedKmh, mode.maxKmh, steerDir, boost);

    const absSpeed = Math.round(Math.abs(player.speedKmh));
    speedNumEl.textContent = String(absSpeed);
    const speedRatio = Math.min(1, absSpeed / Math.max(mode.boostKmh, 1));
    speedBarFillEl.style.width = `${speedRatio * 100}%`;

    const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
    const dirStr = dirs[Math.round(player.heading / 45) % 8];
    headingLabelEl.textContent = `${dirStr} ${String(Math.round(player.heading)).padStart(3, '0')}°`;
    altitudeLabelEl.textContent = `ALT ${mode.altitude}M`;

    gpsCoordsEl.textContent = `${Math.abs(player.lat).toFixed(4)}° N, ${Math.abs(player.lng).toFixed(4)}° W`;
    distanceEl.textContent = `${economy.state.distanceKm.toFixed(2)} KM TRAVELED`;
    energyBarEl.style.width = `${Math.round(economy.state.energy)}%`;
    energyValEl.textContent = `${Math.round(economy.state.energy)}%`;

    fx.update(dt, player.biome, player.modeId, speedRatio);
    sound.update(dt, player.modeId, absSpeed, mode.maxKmh);
  }

  requestAnimationFrame(loop);
}

boot();
