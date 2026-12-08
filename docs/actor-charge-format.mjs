/**
 * Format an Actor event charge for display as USD.
 * @param {number} microdollars Charge in millionths of one US dollar.
 * @returns {string} USD amount with five decimal places.
 */
export function formatActorCharge(microdollars) {
  return '$' + (microdollars / 1_000_000).toFixed(5);
}
