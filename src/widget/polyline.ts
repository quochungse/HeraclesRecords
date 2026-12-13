// A route as Google's polyline encoding at five decimals, about a metre: how the macOS widget is
// handed the latest session's route (`MacWidgetLastSession.track`), decoded by the widget's
// `decodedRoute`. Node-free.

const PRECISION = 1e5;

function encodeValue(value: number): string {
  let rest = value < 0 ? ~(value << 1) : value << 1;
  let text = "";
  while (rest >= 0x20) {
    text += String.fromCharCode((0x20 | (rest & 0x1f)) + 63);
    rest >>= 5;
  }
  return text + String.fromCharCode(rest + 63);
}

/** [lat, lon] points as Google's polyline encoding, five decimals. */
export function encodeRoute(points: ReadonlyArray<readonly [number, number]>): string {
  let lastLat = 0;
  let lastLon = 0;
  let text = "";
  for (const [lat, lon] of points) {
    const y = Math.round(lat * PRECISION);
    const x = Math.round(lon * PRECISION);
    text += encodeValue(y - lastLat) + encodeValue(x - lastLon);
    lastLat = y;
    lastLon = x;
  }
  return text;
}

/** A route written by `encodeRoute`, as [lat, lon] pairs; what cannot be read is left out. */
export function decodeRoute(encoded: string): Array<[number, number]> {
  const points: Array<[number, number]> = [];
  let index = 0;
  let lat = 0;
  let lon = 0;
  const next = (): number | undefined => {
    let shift = 0;
    let result = 0;
    let byte: number;
    do {
      if (index >= encoded.length) return undefined;
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);
    return result & 1 ? ~(result >> 1) : result >> 1;
  };
  while (index < encoded.length) {
    const dLat = next();
    const dLon = next();
    if (dLat === undefined || dLon === undefined) break;
    lat += dLat;
    lon += dLon;
    points.push([lat / PRECISION, lon / PRECISION]);
  }
  return points;
}
