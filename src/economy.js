import { CRYPTOS, CRYPTO_MAP, TRANSPORT_MODES, HOMES, GEAR } from './data.js';

const SAVE_KEY = 'crypto_roam_save_v1';

export const MILESTONES = [
  { km: 0.1, title: 'First Steps', coin: 'DOGE', qty: 2500 },
  { km: 0.5, title: 'Half-KM Explorer', coin: 'SHIB', qty: 15000000 },
  { km: 1.0, title: '1 KM Traveler', coin: 'PEPE', qty: 20000000 },
  { km: 2.5, title: 'City Cruiser', coin: 'FLOKI', qty: 3000000 },
  { km: 5.0, title: '5 KM Roadrunner', coin: 'ADA', qty: 400 },
  { km: 10.0, title: '10 KM Trailblazer', coin: 'XRP', qty: 300 },
  { km: 25.0, title: 'Highway Legend', coin: 'ETH', qty: 0.5 },
  { km: 50.0, title: 'Cross-State Voyager', coin: 'BTC', qty: 0.1 },
  { km: 100.0, title: 'Coast-to-Coast Pioneer', coin: 'BTC', qty: 0.25 },
];

/**
 * Manages the player's starter BTC, 8 collectible cryptocurrencies, live market simulation,
 * USD / GBP / INR display & swapping, unlocked vehicles, owned homes, gear, energy & passport.
 */
export class EconomyEngine {
  constructor() {
    this.prices = {};
    this.priceChanges = {};
    for (const c of CRYPTOS) {
      this.prices[c.id] = c.priceUsd;
      this.priceChanges[c.id] = (Math.random() - 0.42) * 3.5;
    }

    this.state = this._load() || {
      currency: 'USD',
      fiatUsd: 5000,
      balances: {
        BTC: 2.5,
        ETH: 1.2,
        XRP: 500,
        ADA: 800,
        DOGE: 4200,
        SHIB: 25000000,
        PEPE: 30000000,
        FLOKI: 4000000,
      },
      unlockedModes: ['walk', 'bicycle'],
      ownedHomes: [],
      ownedGear: [],
      visitedHubs: ['googleplex'],
      claimedMilestones: [],
      energy: 98,
      distanceKm: 0,
      sandbox: false,
    };
  }

  _load() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return null;
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }

  save() {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(this.state));
    } catch {
      // ignore storage quota
    }
  }

  tickMarket() {
    for (const c of CRYPTOS) {
      const pct = (Math.random() - 0.49) * 0.018;
      this.prices[c.id] = Math.max(c.priceUsd * 0.4, this.prices[c.id] * (1 + pct));
      this.priceChanges[c.id] = ((this.prices[c.id] - c.priceUsd) / c.priceUsd) * 100;
    }
  }

  getCryptoValueUsd() {
    let total = 0;
    for (const c of CRYPTOS) {
      total += (this.state.balances[c.id] || 0) * this.prices[c.id];
    }
    return total;
  }

  getNetWorthUsd() {
    return this.state.fiatUsd + this.getCryptoValueUsd();
  }

  addCrypto(coinId, amount) {
    this.state.balances[coinId] = (this.state.balances[coinId] || 0) + amount;
    this.save();
  }

  sellAllCrypto(coinId) {
    const bal = this.state.balances[coinId] || 0;
    if (bal <= 0) return 0;
    const usd = bal * this.prices[coinId];
    this.state.balances[coinId] = 0;
    this.state.fiatUsd += usd;
    this.save();
    return usd;
  }

  buyCryptoWithFiat(coinId, usdChunk = 1000) {
    const spend = Math.min(this.state.fiatUsd, usdChunk);
    if (spend < 1) return 0;
    const qty = spend / this.prices[coinId];
    this.state.fiatUsd -= spend;
    this.state.balances[coinId] = (this.state.balances[coinId] || 0) + qty;
    this.save();
    return qty;
  }

  canUseMode(modeId) {
    return this.state.sandbox || this.state.unlockedModes.includes(modeId);
  }

  _spend(priceUsd, payWithBtc) {
    if (payWithBtc) {
      const btcCost = priceUsd / this.prices.BTC;
      if ((this.state.balances.BTC || 0) < btcCost) return false;
      this.state.balances.BTC -= btcCost;
      return true;
    }
    if (this.state.fiatUsd < priceUsd) return false;
    this.state.fiatUsd -= priceUsd;
    return true;
  }

  buyVehicle(modeId, payWithBtc = false) {
    const mode = TRANSPORT_MODES[modeId];
    if (!mode || this.state.unlockedModes.includes(modeId)) return false;
    if (!this._spend(mode.priceUsd, payWithBtc)) return false;
    this.state.unlockedModes.push(modeId);
    this.save();
    return true;
  }

  buyHome(homeId, payWithBtc = false) {
    const home = HOMES.find((h) => h.id === homeId);
    if (!home) return false;
    if (!home.consumable && this.state.ownedHomes.includes(homeId)) return false;
    if (!this._spend(home.priceUsd, payWithBtc)) return false;
    if (home.consumable) {
      this.state.energy = Math.min(100, this.state.energy + (home.energyGain || 100));
    } else {
      this.state.ownedHomes.push(homeId);
      this.state.energy = 100;
    }
    this.save();
    return true;
  }

  buyGear(gearId, payWithBtc = false) {
    const item = GEAR.find((g) => g.id === gearId);
    if (!item) return false;
    if (!item.consumable && this.state.ownedGear.includes(gearId)) return false;
    if (!this._spend(item.priceUsd, payWithBtc)) return false;
    if (item.consumable) {
      this.state.energy = Math.min(100, this.state.energy + (item.energyGain || 25));
    } else {
      this.state.ownedGear.push(gearId);
    }
    this.save();
    return true;
  }

  markHubVisited(hubId) {
    if (!this.state.visitedHubs.includes(hubId)) {
      this.state.visitedHubs.push(hubId);
      this.save();
      return true;
    }
    return false;
  }

  hasGear(gearId) {
    return this.state.ownedGear.includes(gearId);
  }

  checkMilestones() {
    if (!this.state.claimedMilestones) this.state.claimedMilestones = [];
    const newlyUnlocked = [];
    for (const m of MILESTONES) {
      if (this.state.distanceKm >= m.km && !this.state.claimedMilestones.includes(m.km)) {
        this.state.claimedMilestones.push(m.km);
        this.addCrypto(m.coin, m.qty);
        newlyUnlocked.push(m);
      }
    }
    return newlyUnlocked;
  }

  getNextMilestone() {
    const claimed = this.state.claimedMilestones || [];
    return MILESTONES.find((m) => !claimed.includes(m.km)) || null;
  }

  static formatCoinQty(coinId, qty) {
    if (qty >= 1_000_000) return `${(qty / 1_000_000).toFixed(2)}M ${coinId}`;
    if (qty >= 1000) return `${Math.round(qty).toLocaleString()} ${coinId}`;
    if (qty >= 1) return `${qty.toFixed(2)} ${coinId}`;
    return `${qty.toFixed(4)} ${coinId}`;
  }

  static pickRandomCoinDrop() {
    const totalW = CRYPTOS.reduce((s, c) => s + c.weight, 0);
    let r = Math.random() * totalW;
    for (const c of CRYPTOS) {
      r -= c.weight;
      if (r <= 0) {
        const qty = c.dropMin + Math.random() * (c.dropMax - c.dropMin);
        return { coin: c, qty };
      }
    }
    const fallback = CRYPTO_MAP.DOGE;
    return { coin: fallback, qty: 1000 };
  }
}
