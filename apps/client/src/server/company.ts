import { companyServers } from "./model";

/** the company's servers this build offers (VITE_FOUNDATION_SERVERS, else model.ts's defaults) */
export const COMPANY_SERVERS = companyServers(import.meta.env?.VITE_FOUNDATION_SERVERS as string | undefined);
