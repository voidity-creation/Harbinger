/**
 * Share of national demand per division = share of population (2022 census, rounded).
 * Assumption: people eat about the same everywhere. A division missing here gets an equal share.
 */
export const DIVISION_DEMAND_SHARE: Record<number, number> = {
  1: 0.268, // Dhaka
  2: 0.201, // Chattogram
  3: 0.123, // Rajshahi
  4: 0.105, // Khulna
  5: 0.055, // Barishal
  6: 0.067, // Sylhet
  7: 0.107, // Rangpur
  8: 0.074, // Mymensingh
};
