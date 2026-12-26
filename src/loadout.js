// Only these small integer choices are sent to the server. Texture generation
// and the color palette stay on the client.
export const teamNumbers = [7, 12, 24, 33, 54, 86]
export function loadout(value, slot = 0) {
  const choice = (field, count, fallback) => {
    const n = value?.[field]
    return Number.isInteger(n) && n >= 0 && n < count ? n : fallback
  }
  return {
    jersey: choice('jersey', 8, slot),
    pattern: choice('pattern', 3, slot === 0 ? 0 : 1),
    number: choice('number', 100, teamNumbers[slot]),
    helmet: choice('helmet', 8, slot),
    deck: choice('deck', 4, 0),
    wheels: choice('wheels', 6, 0),
    boots: choice('boots', 4, 0),
    rollers: choice('rollers', 6, 0),
  }
}
