import sha256 from "crypto-js/sha256";

export const ACCOUNT_HEADER = "X-Expected-Account";
export const ACCOUNT_MISMATCH = "ACCOUNT_MISMATCH";

export function accountHash(username: string) {
  return sha256(username).toString();
}
