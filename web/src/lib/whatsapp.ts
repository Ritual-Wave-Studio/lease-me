/** Enlace wa.me para un celular de México, o null si el teléfono no se entiende. */
export function whatsappUrl(phone: string, message: string): string | null {
  let digits = phone.replace(/\D/g, "");
  if (digits.length === 13 && digits.startsWith("521")) digits = digits.slice(3);
  else if (digits.length === 12 && digits.startsWith("52")) digits = digits.slice(2);
  if (digits.length !== 10) return null;
  return `https://wa.me/52${digits}?text=${encodeURIComponent(message)}`;
}
