/** Platform transaction amounts are always represented as integer minor units plus ISO-style code. */
export interface PlatformMoney {
  value: number;
  currency: string;
}
