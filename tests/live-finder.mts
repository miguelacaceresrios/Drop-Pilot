// Comprobación manual contra Twitch real (no forma parte de npm test).
import { findLiveDropsChannel } from "../electron/channel-finder.ts";
const ch = await findLiveDropsChannel("msedge", "https://www.twitch.tv/directory/category/brawlhalla", [], "Español");
console.log("canal elegido:", ch);
