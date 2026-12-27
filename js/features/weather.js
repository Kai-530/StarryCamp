// Weather and location services for the campsite.

/* ============================================================
   匯入：帳號角色、Toast
   ============================================================ */
import { ACCOUNT_ROLE } from './role.js';
import { showToast } from '../app.js?v=33';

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
    observedAt: weatherState.observedAt,
    source: 'Open-Meteo'
  };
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
    const params = new URLSearchParams({
      latitude: String(weatherState.latitude),
      longitude: String(weatherState.longitude),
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
    const temperature = data?.current?.temperature_2m;
    const rawWeatherCode = data?.current?.weather_code;
    const hourlyTimes = data?.hourly?.time;
    const hourlyProbabilities = data?.hourly?.precipitation_probability;
    if (temperature === undefined || !Array.isArray(hourlyTimes) || !Array.isArray(hourlyProbabilities)) {
      throw new Error('Weather API response is incomplete');
    }

    const apiCurrentTime = data?.current?.time;
    if (!apiCurrentTime) {
      throw new Error('Current time is unavailable');
    }

    const currentHour = `${apiCurrentTime.slice(0, 13)}:00`;
    const hourIndex = hourlyTimes.indexOf(currentHour);

    if (
      hourIndex < 0 ||
      hourlyProbabilities[hourIndex] === null ||
      hourlyProbabilities[hourIndex] === undefined
    ) {
      throw new Error('Current-hour precipitation probability is unavailable');
    }

    const numericTemperature = Number(temperature);
    const numericPrecipitation = Number(hourlyProbabilities[hourIndex]);
    const numericWeatherCode =
      rawWeatherCode !== null && rawWeatherCode !== undefined && Number.isFinite(Number(rawWeatherCode))
        ? Number(rawWeatherCode)
        : null;

    if (
      !Number.isFinite(numericTemperature) ||
      !Number.isFinite(numericPrecipitation) ||
      numericPrecipitation < 0 ||
      numericPrecipitation > 100
    ) {
      throw new Error('Weather API returned invalid values');
    }

    weatherState.temperature = numericTemperature;
    weatherState.precipitationProbability = numericPrecipitation;
    weatherState.weatherCode = numericWeatherCode;
    weatherState.observedAt = apiCurrentTime;
    weatherState.lastFetchedLat = weatherState.latitude;
    weatherState.lastFetchedLon = weatherState.longitude;
    setWeatherValues(numericTemperature, numericPrecipitation);
    weatherState.lastSuccessfulUpdateHour = getLocalHourKey();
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
    { enableHighAccuracy: false, timeout: 15000, maximumAge: 60 * 1000 }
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
    { enableHighAccuracy: false, timeout: 12000, maximumAge: 0 }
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
        failMsg = '定位開啓失敗：尚未允許位置權限，請到設定開啓定位權限哦！';
      } else if (error && error.code === 3) {
        failMsg = '定位開啓失敗：取得位置逾時，請再試一次哦！';
      }

      if (typeof onError === 'function') onError(failMsg);
      else showToast(failMsg);
    },
    { enableHighAccuracy: false, timeout: 12000, maximumAge: 0 }
  );
}

/* ============================================================
   GPS localStorage key（依角色分開）
   ============================================================ */
const GPS_ENABLED_KEY = 'starry_camp_gps_enabled_v1';

function getRoleGpsStorageKey() {
  return `${GPS_ENABLED_KEY}_${ACCOUNT_ROLE}`;
}

/* ============================================================
   初始化天氣：綁 GPS 彈窗按鈕、必要時自動抓取、跨小時與換區刷新
   ============================================================ */
export function initWeather() {
  setWeatherValues(null, null);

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
