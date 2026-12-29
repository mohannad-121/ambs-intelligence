import { z } from "zod";
import { regions } from "./regions.js";
const centers = [
  [25.2048, 55.2708],
  [24.4539, 54.3773],
  [25.3463, 55.4209],
  [25.4052, 55.5136],
  [25.8, 55.97],
  [25.1288, 56.3265],
  [25.5647, 55.5552],
];
const fields =
  "id,displayName,formattedAddress,businessStatus,googleMapsUri,primaryTypeDisplayName,attributions";
export function places(key, request = fetch) {
  async function call(path, mask, body) {
    const r = await request("https://places.googleapis.com/v1/places" + path, {
      method: body ? "POST" : "GET",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": key,
        "X-Goog-FieldMask": mask,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10000),
      redirect: "error",
    });
    if (!r.ok) throw Error("Places unavailable");
    return r.json();
  }
  return {
    enabled: Boolean(key),
    async search({ q, emirate, pageToken }) {
      const [latitude, longitude] = centers[regions.indexOf(emirate)];
      return call(
        ":searchText",
        fields
          .split(",")
          .map((x) => "places." + x)
          .join(",") + ",nextPageToken",
        {
          textQuery: q + " in " + emirate + ", United Arab Emirates",
          regionCode: "AE",
          locationBias: {
            circle: { center: { latitude, longitude }, radius: 30000 },
          },
          pageSize: 10,
          pageToken,
        },
      );
    },
    details(id) {
      return call(
        "/" + encodeURIComponent(id),
        fields + ",websiteUri,internationalPhoneNumber",
      );
    },
  };
}
export const discovery = z.strictObject({
  q: z.string().trim().min(2).max(120),
  emirate: z.enum(regions),
  pageToken: z.string().max(4096).optional(),
});
export const placeId = z.string().regex(/^[A-Za-z0-9_-]{1,255}$/);
