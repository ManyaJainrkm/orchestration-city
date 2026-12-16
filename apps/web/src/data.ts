import { City, Manifest } from "@orchestration-city/schema";

export interface Site {
  manifest: Manifest;
  city: City;
}

async function json(url: string): Promise<unknown> {
  const res = await fetch(url, { cache: "no-cache" });
  if (!res.ok) throw new Error(`${url}: ${String(res.status)}`);
  return res.json();
}

/** The manifest first (it is written last), then the generation it names. */
export async function loadSite(): Promise<Site> {
  const manifest = Manifest.parse(await json("manifest.json"));
  const city = City.parse(await json(`data/${manifest.generationId}/city.json`));
  return { manifest, city };
}
