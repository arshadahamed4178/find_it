/**
 * True for 1800 and 1860 numbers. They reach a company's call centre, not the
 * place itself, so nobody there could know about a lost item.
 */
export const isHelpline = (phone = "") =>
  /^(?:91|0)?1(?:800|860)\d{6,7}$/.test(phone.replace(/\D/g, ""));
