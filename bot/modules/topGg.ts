import { Api as TopGgApi } from "@top-gg/sdk";

let topGgApi: TopGgApi | undefined;
let configuredToken: string | undefined;

export const betaBotId = "1512431597322899609";

export function getTopGgApi(): TopGgApi | undefined {
  // The shared client also posts server counts. Beta must never report them.
  if (process.env.CLIENT_ID === betaBotId) return undefined;
  const token = process.env.TOPGG_TOKEN?.trim();
  if (!token) return undefined;

  if (!topGgApi || configuredToken !== token) {
    configuredToken = token;
    topGgApi = new TopGgApi(token);
  }

  return topGgApi;
}
