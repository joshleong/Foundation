/**
 * The server switch of this build's line (line.ts): Foundation's own (server/ServerSwitch.tsx: this
 * computer's server, the company's, an address) or the Beta line's (ServerSwitch.tsx: which
 * flowform-server). Same props, same places.
 */
import { ServerSwitch as OwnServerSwitch } from "../server/ServerSwitch";
import { ServerSwitch as FlowformServerSwitch } from "./ServerSwitch";
import { FLOWFORM } from "./line";

export const ServerSwitch = FLOWFORM ? FlowformServerSwitch : OwnServerSwitch;
