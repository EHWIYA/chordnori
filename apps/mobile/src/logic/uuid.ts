/**
 * 시도 ID (UUID v4 형식). 멱등 키일 뿐 비밀이 아니므로 Math.random으로 충분하다
 * (Hermes에는 crypto.randomUUID가 없다).
 */
export function uuidV4(random: () => number = Math.random): string {
  const hex = Array.from({ length: 32 }, () => Math.floor(random() * 16));
  hex[12] = 4;
  hex[16] = (hex[16]! & 0x3) | 0x8;
  const s = hex.map((n) => n.toString(16)).join('');
  return `${s.slice(0, 8)}-${s.slice(8, 12)}-${s.slice(12, 16)}-${s.slice(16, 20)}-${s.slice(20)}`;
}
