// 비밀번호는 보내지 않는다. 여기에서 오래 걸리게 계산한 값만 보낸다(server/password.ts).
const ROUNDS = 600_000

export async function proof(name: string, password: string) {
  const encode = (text: string) => new TextEncoder().encode(text.normalize('NFC'))
  const key = await crypto.subtle.importKey('raw', encode(password), 'PBKDF2', false, ['deriveBits'])
  const salt = encode(`app-password-v1:${name.trim().normalize('NFC').toLowerCase()}`)
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: ROUNDS }, key, 256)
  return btoa(String.fromCharCode(...new Uint8Array(bits))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
