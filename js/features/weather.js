// weather.js：
// 露營地 GPS 定位管理、Open-Meteo 天氣抓取與快取、換區／整點刷新與 AI 天氣上下文

/* ============================================================
   匯入：帳號角色、Toast
   ============================================================ */
import { ACCOUNT_ROLE } from './role.js';
import { showToast } from '../app.js?v=37';

/* ============================================================
   天氣狀態：座標、刷新計時器、上次成功更新小時、抓取中旗標、氣溫、降雨機率、天氣代碼、觀測時間
   ============================================================ */
const weatherState = {
  latitude: null,
  longitude: null,
  lastFetchedLat: null,
  lastFetchedLon: null,
  watchId: null,
  refreshTimer: null,
  lastSuccessfulUpdateHour: null,
  isFetching: false,
  isLocating: false,
  temperature: null,
  precipitationProbability: null,
  weatherCode: null,
  observedAt: null
};

const LOCATION_CHANGE_THRESHOLD_KM = 2;
const WEATHER_MAX_AGE_MS = 3 * 60 * 60 * 1000;
const WEATHER_FUTURE_TOLERANCE_MS = 5 * 60 * 1000;
const GEO_MAX_AGE_MS = 10 * 60 * 1000;

/* ============================================================
   localStorage key（依角色分開）
   ============================================================ */
const GPS_ENABLED_KEY = 'starry_camp_gps_enabled_v1';
const WEATHER_CACHE_KEY = 'starry_camp_weather_cache_v1';

// 組合角色專屬的 GPS 啟用狀態 key
function getRoleGpsStorageKey() {
  return `${GPS_ENABLED_KEY}_${ACCOUNT_ROLE}`;
}

// 組合角色專屬的天氣快取 key
function getRoleWeatherCacheKey() {
  return `${WEATHER_CACHE_KEY}_${ACCOUNT_ROLE}`;
}

/* ============================================================
   儲存與讀取天氣快取（含座標，供定位逾時備援）
   ============================================================ */
function saveWeatherCache() {
  try {
    const payload = {
      latitude: weatherState.latitude,
      longitude: weatherState.longitude,
      temperature: weatherState.temperature,
      precipitationProbability: weatherState.precipitationProbability,
      weatherCode: weatherState.weatherCode,
      observedAt: weatherState.observedAt,
      lastSuccessfulUpdateHour: weatherState.lastSuccessfulUpdateHour,
      savedAt: Date.now()
    };
    localStorage.setItem(getRoleWeatherCacheKey(), JSON.stringify(payload));
  } catch (_) {}
}

function loadWeatherCache() {
  try {
    const raw = localStorage.getItem(getRoleWeatherCacheKey());
    if (!raw) return null;
    const data = JSON.parse(raw);
    if (!data || typeof data !== 'object') return null;
    return data;
  } catch (_) {
    return null;
  }
}

// 將快取座標與天氣資料回填至記憶體狀態並更新 UI
function applyCachedWeatherToState(cache) {
  if (!cache) return false;
  const hasCoords = Number.isFinite(cache.latitude) && Number.isFinite(cache.longitude);
  const hasWeather =
    Number.isFinite(cache.temperature) &&
    Number.isFinite(cache.precipitationProbability) &&
    typeof cache.observedAt === 'string';

  if (hasCoords) {
    weatherState.latitude = cache.latitude;
    weatherState.longitude = cache.longitude;
    weatherState.lastFetchedLat = cache.latitude;
    weatherState.lastFetchedLon = cache.longitude;
  }

  if (hasWeather) {
    weatherState.temperature = cache.temperature;
    weatherState.precipitationProbability = cache.precipitationProbability;
    weatherState.weatherCode = Number.isFinite(cache.weatherCode) ? cache.weatherCode : null;
    weatherState.observedAt = cache.observedAt;
    weatherState.lastSuccessfulUpdateHour = cache.lastSuccessfulUpdateHour || null;
    setWeatherValues(cache.temperature, cache.precipitationProbability);
    return true;
  }
  return false;
}

/* ============================================================
   計算兩點距離（公里，Haversine）
   ============================================================ */
function getDistanceKm(lat1, lon1, lat2, lon2) {
  if (
    !Number.isFinite(lat1) || !Number.isFinite(lon1) ||
    !Number.isFinite(lat2) || !Number.isFinite(lon2)
  ) {
    return Infinity;
  }
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/* ============================================================
   把氣溫與降雨機率寫進露營地天氣氣泡
   ============================================================ */
function setWeatherValues(temperature, precipitation) {
  const temperatureEl = document.getElementById('weather-temperature-value');
  const precipitationEl = document.getElementById('weather-rain-probability');

  if (temperatureEl) {
    const isValidTemp = temperature !== null && temperature !== undefined && Number.isFinite(Number(temperature));
    temperatureEl.textContent = isValidTemp ? `${Math.round(Number(temperature))}°` : '--°';
  }

  if (precipitationEl) {
    const isValidRain = precipitation !== null && precipitation !== undefined && Number.isFinite(Number(precipitation));
    precipitationEl.textContent = isValidRain ? `${Math.round(Number(precipitation))}` : '--';
  }
}

/* ============================================================
   把 Open-Meteo 的當地時間（無時區）轉成帶時區的 ISO 字串
   ============================================================ */
function normalizeObservedAtForAI(rawObservedAt) {
  if (typeof rawObservedAt !== 'string' || !rawObservedAt.trim()) return null;
  const trimmed = rawObservedAt.trim();
  const hasTimezone = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(trimmed);
  const parsed = Date.parse(hasTimezone ? trimmed : `${trimmed}+08:00`);
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : null;
}

/* ============================================================
   提供給聊天 AI 的天氣上下文（不暴露座標）
   ============================================================ */
export function getWeatherContextForAI() {
  const hasValidWeather =
    Number.isFinite(weatherState.temperature) &&
    Number.isFinite(weatherState.precipitationProbability);

  if (!hasValidWeather) return null;

  return {
    temperature: weatherState.temperature,
    precipitationProbability: weatherState.precipitationProbability,
    weatherCode: Number.isFinite(weatherState.weatherCode) ? weatherState.weatherCode : null,
    observedAt: normalizeObservedAtForAI(weatherState.observedAt),
    source: 'Open-Meteo'
  };
}

/* ============================================================
   檢查天氣上下文是否新鮮
   ============================================================ */
function isWeatherContextFresh(context) {
  if (
    !context ||
    !Number.isFinite(context.temperature) ||
    !Number.isFinite(context.precipitationProbability) ||
    !context.observedAt
  ) {
    return false;
  }

  const parsedObserved = Date.parse(context.observedAt);
  if (!Number.isFinite(parsedObserved)) return false;

  const now = Date.now();
  return (
    parsedObserved <= now + WEATHER_FUTURE_TOLERANCE_MS &&
    now - parsedObserved <= WEATHER_MAX_AGE_MS
  );
}

/* ============================================================
   依座標向 Open-Meteo 抓取天氣
   ============================================================ */
async function fetchWeatherForCoordinates(latitude, longitude) {
  const params = new URLSearchParams({
    latitude: String(latitude),
    longitude: String(longitude),
    current: 'temperature_2m,weather_code',
    hourly: 'precipitation_probability',
    forecast_days: '1',
    timezone: 'auto'
  });
  const response = await fetch(`https://api.open-meteo.com/v1/forecast?${params.toString()}`, {
    method: 'GET',
    cache: 'no-store'
  });
  if (!response.ok) throw new Error(`Weather API HTTP ${response.status}`);
  const data = await response.json();
  const observedAt = data?.current?.time;
  const hourlyTimes = data?.hourly?.time;
  const hourlyProbabilities = data?.hourly?.precipitation_probability;
  if (!observedAt || !Array.isArray(hourlyTimes) || !Array.isArray(hourlyProbabilities)) {
    throw new Error('Weather API response is incomplete');
  }
  // 對齊觀測時間所屬的整點索引，取出當小時降雨機率
  const hourIndex = hourlyTimes.indexOf(`${observedAt.slice(0, 13)}:00`);
  const temperature = Number(data?.current?.temperature_2m);
  const precipitationProbability = Number(hourlyProbabilities[hourIndex]);
  const rawWeatherCode = data?.current?.weather_code;
  if (
    !Number.isFinite(temperature) ||
    !Number.isFinite(precipitationProbability) ||
    precipitationProbability < 0 ||
    precipitationProbability > 100
  ) {
    throw new Error('Weather API returned invalid values');
  }
  return {
    temperature,
    precipitationProbability,
    weatherCode: Number.isFinite(Number(rawWeatherCode)) ? Number(rawWeatherCode) : null,
    observedAt,
    source: 'Open-Meteo'
  };
}

/* ============================================================
   同步天氣狀態、畫面與 localStorage 快取
   ============================================================ */
function commitWeatherResult(latitude, longitude, context) {
  weatherState.latitude = latitude;
  weatherState.longitude = longitude;
  weatherState.temperature = context.temperature;
  weatherState.precipitationProbability = context.precipitationProbability;
  weatherState.weatherCode = context.weatherCode;
  weatherState.observedAt = context.observedAt;
  weatherState.lastFetchedLat = latitude;
  weatherState.lastFetchedLon = longitude;
  weatherState.lastSuccessfulUpdateHour = getLocalHourKey();
  setWeatherValues(context.temperature, context.precipitationProbability);
  saveWeatherCache();
}

/* ============================================================
   AI 天氣查詢：優先新鮮 cache -> 定位抓新資料 -> 逾時用舊座標重抓 -> 退回 cache
   ============================================================ */
export async function ensureWeatherContextForAI() {
  // 1. 先用目前記憶體內新鮮的天氣 cache
  const cachedContext = getWeatherContextForAI();
  if (isWeatherContextFresh(cachedContext)) {
    return { context: cachedContext, status: 'ok' };
  }

  // 2. 記憶體沒有的話，檢查 localStorage 快取
  const storedCache = loadWeatherCache();
  if (storedCache) {
    const storedContext = {
      temperature: storedCache.temperature,
      precipitationProbability: storedCache.precipitationProbability,
      weatherCode: Number.isFinite(storedCache.weatherCode) ? storedCache.weatherCode : null,
      observedAt: normalizeObservedAtForAI(storedCache.observedAt),
      source: 'Open-Meteo'
    };
    if (isWeatherContextFresh(storedContext)) {
      applyCachedWeatherToState(storedCache);
      return { context: storedContext, status: 'ok' };
    }
  }

  // 3. 沒有新鮮 cache，檢查 GPS 是否啟用；不主動跳權限視窗
  if (!navigator.geolocation || localStorage.getItem(getRoleGpsStorageKey()) !== '1') {
    return { context: null, status: 'gps_disabled' };
  }

  let latitude = null;
  let longitude = null;

  try {
    const position = await new Promise((resolve, reject) => {
      navigator.geolocation.getCurrentPosition(resolve, reject, {
        enableHighAccuracy: false,
        timeout: 15000,
        maximumAge: GEO_MAX_AGE_MS
      });
    });

    latitude = position.coords.latitude;
    longitude = position.coords.longitude;
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
      throw new Error('GPS coordinates are invalid');
    }
  } catch (geoError) {
    // 定位逾時或失敗時，改用上次成功取得的座標當備援
    const fallbackLat = Number.isFinite(weatherState.latitude)
      ? weatherState.latitude
      : storedCache?.latitude;
    const fallbackLon = Number.isFinite(weatherState.longitude)
      ? weatherState.longitude
      : storedCache?.longitude;

    if (Number.isFinite(fallbackLat) && Number.isFinite(fallbackLon)) {
      latitude = fallbackLat;
      longitude = fallbackLon;
    } else {
      console.warn('[StarryCamp Weather] AI 天氣查詢失敗：', {
        code: geoError?.code,
        name: geoError?.name,
        message: geoError?.message,
      });
      return { context: null, status: 'weather_unavailable' };
    }
  }

  try {
    const context = await fetchWeatherForCoordinates(latitude, longitude);
    const normalizedContext = {
      ...context,
      observedAt: normalizeObservedAtForAI(context.observedAt)
    };
    if (!isWeatherContextFresh(normalizedContext)) {
      throw new Error('Weather data is stale or invalid');
    }

    commitWeatherResult(latitude, longitude, context);
    return { context: normalizedContext, status: 'ok' };
  } catch (error) {
    const fallbackContext = getWeatherContextForAI();
    if (isWeatherContextFresh(fallbackContext)) {
      return { context: fallbackContext, status: 'ok' };
    }
    console.warn('[StarryCamp Weather] AI 天氣查詢失敗：', {
      code: error?.code,
      name: error?.name,
      message: error?.message,
    });
    return { context: null, status: 'weather_unavailable' };
  }
}

/* ============================================================
   本地小時 key（判斷是否跨小時）
   ============================================================ */
function getLocalHourKey(date = new Date()) {
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}-${date.getHours()}`;
}

/* ============================================================
   排程下一個整點刷新
   ============================================================ */
function scheduleNextWeatherRefresh() {
  if (weatherState.refreshTimer) clearTimeout(weatherState.refreshTimer);
  const now = new Date();
  const nextHour = new Date(now);
  nextHour.setHours(now.getHours() + 1, 0, 5, 0);
  const delay = Math.max(1000, nextHour.getTime() - now.getTime());
  weatherState.refreshTimer = setTimeout(async () => {
    await refreshWeatherIfAreaOrHourChanged({ forceWeather: true });
    scheduleNextWeatherRefresh();
  }, delay);
}

/* ============================================================
   向 Open-Meteo 抓目前天氣與當小時降雨機率
   ============================================================ */
async function fetchWeatherForCurrentLocation() {
  if (weatherState.isFetching || weatherState.latitude === null || weatherState.longitude === null) return;
  weatherState.isFetching = true;

  try {
    const context = await fetchWeatherForCoordinates(weatherState.latitude, weatherState.longitude);
    commitWeatherResult(weatherState.latitude, weatherState.longitude, context);
  } catch (error) {
    console.warn('[StarryCamp Weather] 更新失敗，保留上次天氣資料：', error);
  } finally {
    weatherState.isFetching = false;
  }
}

/* ============================================================
   停止前景定位監聽
   ============================================================ */
function stopLocationWatch() {
  if (weatherState.watchId !== null && navigator.geolocation) {
    navigator.geolocation.clearWatch(weatherState.watchId);
    weatherState.watchId = null;
  }
}

/* ============================================================
   啟動定位監聽：換區超過門檻就自動重抓天氣
   ============================================================ */
function startLocationWatch() {
  if (!navigator.geolocation || weatherState.watchId !== null) return;

  weatherState.watchId = navigator.geolocation.watchPosition(
    async (position) => {
      const lat = position.coords.latitude;
      const lon = position.coords.longitude;
      weatherState.latitude = lat;
      weatherState.longitude = lon;
      localStorage.setItem(getRoleGpsStorageKey(), '1');
      syncGpsShortcutVisibility();

      const movedKm = getDistanceKm(
        weatherState.lastFetchedLat,
        weatherState.lastFetchedLon,
        lat,
        lon
      );
      const hourChanged = weatherState.lastSuccessfulUpdateHour !== getLocalHourKey();

      if (movedKm >= LOCATION_CHANGE_THRESHOLD_KM || hourChanged || weatherState.temperature === null) {
        await fetchWeatherForCurrentLocation();
      }
    },
    () => {},
    { enableHighAccuracy: false, timeout: 15000, maximumAge: GEO_MAX_AGE_MS }
  );
}

/* ============================================================
   檢查是否換區或跨小時，必要時重抓天氣
   ============================================================ */
export async function refreshWeatherIfAreaOrHourChanged({ forceWeather = false } = {}) {
  if (!navigator.geolocation) return;
  if (localStorage.getItem(getRoleGpsStorageKey()) !== '1') return;
  if (weatherState.isLocating) return;

  weatherState.isLocating = true;
  navigator.geolocation.getCurrentPosition(
    async (position) => {
      weatherState.isLocating = false;
      const lat = position.coords.latitude;
      const lon = position.coords.longitude;
      weatherState.latitude = lat;
      weatherState.longitude = lon;
      syncGpsShortcutVisibility();

      const movedKm = getDistanceKm(
        weatherState.lastFetchedLat,
        weatherState.lastFetchedLon,
        lat,
        lon
      );
      const hourChanged = weatherState.lastSuccessfulUpdateHour !== getLocalHourKey();

      if (forceWeather || movedKm >= LOCATION_CHANGE_THRESHOLD_KM || hourChanged || weatherState.temperature === null) {
        await fetchWeatherForCurrentLocation();
      }
    },
    () => {
      weatherState.isLocating = false;
    },
    { enableHighAccuracy: false, timeout: 12000, maximumAge: GEO_MAX_AGE_MS }
  );
}

/* ============================================================
   GPS 開關狀態與捷徑按鈕顯示
   ============================================================ */
function syncGpsShortcutVisibility() {
  const shortcutBtn = document.getElementById('btn-gps-shortcut');
  if (!shortcutBtn) return;

  const isActivated =
    localStorage.getItem(getRoleGpsStorageKey()) === '1' ||
    (weatherState.latitude !== null && weatherState.longitude !== null);

  shortcutBtn.classList.toggle('hidden', isActivated);
}

/* ============================================================
   向裝置要求定位，成功後抓天氣並排程刷新
   ============================================================ */
function requestDeviceLocation({ onSuccess, onError } = {}) {
  if (!navigator.geolocation) {
    setWeatherValues(null, null);
    syncGpsShortcutVisibility();
    const msg = '開啓失敗拉！此裝置或瀏覽器不支援定位功能';
    if (typeof onError === 'function') onError(msg);
    else showToast(msg);
    return;
  }

  navigator.geolocation.getCurrentPosition(
    async (position) => {
      weatherState.latitude = position.coords.latitude;
      weatherState.longitude = position.coords.longitude;
      localStorage.setItem(getRoleGpsStorageKey(), '1');
      await fetchWeatherForCurrentLocation();
      scheduleNextWeatherRefresh();
      startLocationWatch();
      syncGpsShortcutVisibility();
      if (typeof onSuccess === 'function') {
        onSuccess();
      }
    },
    (error) => {
      console.warn('[StarryCamp Weather] 無法取得裝置位置：', error.message);

      // 若只是逾時（code 3）且已有有效快取，保留快取與 GPS 啟用狀態，不清空畫面
      const cached = loadWeatherCache();
      if (error?.code === 3 && cached && Number.isFinite(cached.latitude) && Number.isFinite(cached.longitude)) {
        applyCachedWeatherToState(cached);
        syncGpsShortcutVisibility();
        if (typeof onError === 'function') {
          onError('定位稍微有點慢，先幫你保留上次的天氣資訊哦！');
        }
        return;
      }

      // 非逾時或無備援快取時，清除定位狀態與畫面數值
      stopLocationWatch();
      localStorage.removeItem(getRoleGpsStorageKey());
      weatherState.latitude = null;
      weatherState.longitude = null;
      weatherState.lastFetchedLat = null;
      weatherState.lastFetchedLon = null;
      weatherState.temperature = null;
      weatherState.precipitationProbability = null;
      weatherState.weatherCode = null;
      weatherState.observedAt = null;
      setWeatherValues(null, null);
      syncGpsShortcutVisibility();

      let failMsg = '定位開啓失敗，請檢查定位權限或網路後再試一次哦！';
      if (error && error.code === 1) {
        failMsg = '定位開啓失敗：請到設定開啓定位權限哦！';
      } else if (error && error.code === 3) {
        failMsg = '定位開啓失敗：取得位置逾時，請再試一次哦！';
      }

      if (typeof onError === 'function') onError(failMsg);
      else showToast(failMsg);
    },
    { enableHighAccuracy: false, timeout: 12000, maximumAge: GEO_MAX_AGE_MS }
  );
}

/* ============================================================
   初始化天氣：綁 GPS 彈窗按鈕、載入快取、必要時自動抓取、跨小時與換區刷新
   ============================================================ */
export function initWeather() {
  const initialCache = loadWeatherCache();
  if (localStorage.getItem(getRoleGpsStorageKey()) === '1' && initialCache) {
    applyCachedWeatherToState(initialCache);
  } else {
    setWeatherValues(null, null);
  }

  if (!navigator.geolocation) {
    console.warn('[StarryCamp Weather] 此瀏覽器不支援定位功能哦。');
    syncGpsShortcutVisibility();
    return;
  }

  const shortcutBtn = document.getElementById('btn-gps-shortcut');
  const gpsModal = document.getElementById('gps-prompt-modal');
  const dismissBtn = document.getElementById('btn-dismiss-gps-prompt');
  const confirmBtn = document.getElementById('btn-confirm-gps-prompt');

  shortcutBtn?.addEventListener('click', () => {
    gpsModal?.classList.remove('hidden');
  });

  dismissBtn?.addEventListener('click', () => {
    gpsModal?.classList.add('hidden');
    showToast('之後想開啓定位，可以點擊右上角 GPS 圖示哦！');
  });

  confirmBtn?.addEventListener('click', () => {
    gpsModal?.classList.add('hidden');
    showToast('正在開啓定位，請稍候...');
    requestDeviceLocation({
      onSuccess: () => {
        showToast('定位開啓成功！天氣已經更新拉 ♡');
      },
      onError: (errMsg) => {
        showToast(errMsg || '定位開啓失敗，請稍後再試哦！');
      },
    });
  });

  if (localStorage.getItem(getRoleGpsStorageKey()) === '1') {
    requestDeviceLocation();
  } else {
    syncGpsShortcutVisibility();
  }

  const handleForegroundRefresh = () => {
    if (document.visibilityState !== 'visible') return;
    if (localStorage.getItem(getRoleGpsStorageKey()) !== '1') return;
    startLocationWatch();
    refreshWeatherIfAreaOrHourChanged();
    scheduleNextWeatherRefresh();
  };

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      stopLocationWatch();
    } else {
      handleForegroundRefresh();
    }
  });
  window.addEventListener('focus', handleForegroundRefresh);
  window.addEventListener('pageshow', handleForegroundRefresh);
}
