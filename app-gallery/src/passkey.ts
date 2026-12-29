// 브라우저의 패스키 창을 열고 결과를 서버에 보낸다.
import { send, type Answer } from './account.ts'

export const supported = () => typeof window.PublicKeyCredential === 'function'

const text = (buffer: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(buffer))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const bytes = (value: string) => Uint8Array.from(atob(value.replace(/-/g, '+').replace(/_/g, '/')), (char) => char.charCodeAt(0))

type Options = { challenge: string; rpId: string; user?: { id: string; name: string }; exclude?: string[] }

async function ask(path: string, body: unknown): Promise<{ options?: Options; answer: Answer }> {
  try {
    const response = await fetch(`/api/passkey/${path}`, { method: 'POST', body: JSON.stringify(body) })
    const data = await response.json().catch(() => ({}))
    return { options: response.ok ? data : undefined, answer: { ...data, ok: response.ok, status: response.status } }
  } catch {
    return { answer: { ok: false, status: 0 } }
  }
}

const failed = (error: unknown): Answer => ({
  ok: false,
  status: 0,
  error: (error as Error).name === 'InvalidStateError' ? '이 기기에는 이미 패스키가 있습니다.' : '패스키 창이 닫혔거나 열리지 않았습니다. 안 열리면 Safari나 Chrome에서 해 주세요.',
})

/** name이 있으면 새 계정, 없으면 로그인한 계정에 패스키를 더한다. */
export async function createPasskey(name?: string): Promise<Answer> {
  const { options, answer } = await ask('register/options', { name })
  if (!options) return answer
  try {
    const credential = (await navigator.credentials.create({
      publicKey: {
        challenge: bytes(options.challenge),
        rp: { id: options.rpId, name: 'Even 앱 모음' },
        user: { id: bytes(options.user!.id), name: options.user!.name, displayName: options.user!.name },
        pubKeyCredParams: [-7, -257].map((alg) => ({ type: 'public-key' as const, alg })),
        authenticatorSelection: { residentKey: 'required', requireResidentKey: true, userVerification: 'required' },
        excludeCredentials: options.exclude!.map((id) => ({ type: 'public-key' as const, id: bytes(id) })),
        attestation: 'none',
      },
    })) as PublicKeyCredential
    const response = credential.response as AuthenticatorAttestationResponse
    return send('POST', 'passkey/register', {
      id: credential.id,
      publicKey: text(response.getPublicKey()!),
      alg: response.getPublicKeyAlgorithm(),
      authData: text(response.getAuthenticatorData()),
      clientData: text(response.clientDataJSON),
    })
  } catch (error) {
    return failed(error)
  }
}

export async function usePasskey(): Promise<Answer> {
  const { options, answer } = await ask('login/options', {})
  if (!options) return answer
  try {
    const credential = (await navigator.credentials.get({ publicKey: { challenge: bytes(options.challenge), rpId: options.rpId, userVerification: 'required' } })) as PublicKeyCredential
    const response = credential.response as AuthenticatorAssertionResponse
    return send('POST', 'passkey/login', { id: credential.id, authData: text(response.authenticatorData), clientData: text(response.clientDataJSON), signature: text(response.signature) })
  } catch (error) {
    return failed(error)
  }
}
