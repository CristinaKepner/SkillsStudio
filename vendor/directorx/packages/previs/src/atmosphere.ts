import type { StageAtmosphere, StageWeather, Vec3 } from "./types";

export const STAGE_WEATHER: readonly StageWeather[] = ["clear", "cloudy", "overcast", "rain", "storm", "snow", "fog"];
export const DEFAULT_ATMOSPHERE: Readonly<StageAtmosphere> = {
  enabled: false, hour: 14, hoursPerSecond: 0, weather: "clear", amount: .65,
  windSpeed: 2, windHeading: 90, backdrop: "open",
};

const weatherProfile: Record<StageWeather, { cloud: number; mist: number; wet: number; cover: number }> = {
  clear: { cloud: 0, mist: 0, wet: 0, cover: 0 },
  cloudy: { cloud: .57, mist: .025, wet: 0, cover: 0 },
  overcast: { cloud: 1, mist: .12, wet: 0, cover: 0 },
  rain: { cloud: .94, mist: .22, wet: .93, cover: 0 },
  storm: { cloud: 1, mist: .36, wet: 1, cover: 0 },
  snow: { cloud: .85, mist: .38, wet: 0, cover: 1 },
  fog: { cloud: .45, mist: 1, wet: .15, cover: 0 },
};
const clamp = (n: number) => Math.min(1, Math.max(0, n));
const rgbMix = (a: Vec3, b: Vec3, t: number): Vec3 =>
  [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** Solar, cloud and surface parameters at one source timestamp. Colours are linear RGB. */
export function evaluateAtmosphere(config: StageAtmosphere | undefined, timeUs: number) {
  if (!config?.enabled) return undefined;
  const seconds = timeUs / 1e6;
  const hour = (config.hour + seconds * config.hoursPerSecond) % 24;
  const sunrise = 5.9, daylightHours = 12.6, fromDawn = (hour + 24 - sunrise) % 24;
  const angle = Math.PI * (fromDawn <= daylightHours ? fromDawn / daylightHours
    : 1 + (fromDawn - daylightHours) / (24 - daylightHours));
  const noonElevation = 64 * Math.PI / 180;
  const sun: Vec3 = [Math.cos(angle), Math.sin(noonElevation) * Math.sin(angle), Math.cos(noonElevation) * Math.sin(angle)];
  const day = clamp((sun[1] + .12) / .40);
  const twilight = clamp(1 - Math.abs(sun[1] + .005) / .37);
  const weather = weatherProfile[config.weather], amount = config.amount, cloud = weather.cloud * amount;
  const clearTop = rgbMix([.007, .013, .038], [.105, .36, .70], day);
  const clearHorizon = rgbMix(rgbMix([.025, .037, .077], [.66, .80, .92], day), [1, .35, .13], twilight * .8);
  const stormShade: Vec3 = [.22 * day + .022, .26 * day + .025, .31 * day + .037];
  const zenith = rgbMix(clearTop, stormShade, cloud * .84);
  const horizon = rgbMix(clearHorizon, stormShade, cloud * .63);
  const heading = config.windHeading * Math.PI / 180;
  const stormPhase = seconds % 17;
  const flash = config.weather === "storm" && stormPhase >= 6 && stormPhase < 6.65
    ? Math.sin(Math.PI * (stormPhase - 6) / .65) ** 2 * amount : 0;
  return {
    hour, seconds, sun, day, twilight, zenith, horizon, cloud, flash, backdrop: config.backdrop,
    sunColor: rgbMix([1, .40, .19], [1, .96, .84], 1 - twilight),
    sunPower: day * (1 - .76 * cloud) * 2.5, ambientScale: .10 + day * (.70 - .26 * cloud),
    rain: ["rain", "storm"].includes(config.weather) ? amount : 0,
    snow: config.weather === "snow" ? amount : 0,
    wetness: config.wetness ?? weather.wet * amount, snowCover: config.snowCover ?? weather.cover * amount,
    mist: config.mist ?? weather.mist * amount, windX: Math.sin(heading) * config.windSpeed,
    windZ: -Math.cos(heading) * config.windSpeed,
  };
}
export type AtmosphereFrame = NonNullable<ReturnType<typeof evaluateAtmosphere>>;
