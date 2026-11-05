/**
 * The four fixed cabin categories (FLT-04, api-contracts.md §10.B). Shared by cabin configuration,
 * flight search, and booking; no other category is valid.
 */
export enum CabinType {
  Economy = 'Economy',
  PremiumEconomy = 'Premium Economy',
  Business = 'Business',
  First = 'First',
}
