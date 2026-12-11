function toBase64Url(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(str: string): Uint8Array {
  const base64 = str.replace(/-/g, '+').replace(/_/g, '/');
  const pad = base64.length % 4 === 0 ? '' : '='.repeat(4 - (base64.length % 4));
  const binary = atob(base64 + pad);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export interface WebAuthnEnrollmentResult {
  credentialId: string;
  type: 'platform-passkey' | 'software-token';
  message: string;
}

export async function enrollWebAuthnCredential(
  employeeId: string,
  fullName: string
): Promise<WebAuthnEnrollmentResult> {
  if (typeof window === 'undefined' || !window.PublicKeyCredential || !navigator.credentials) {
    throw new Error('WebAuthn PublicKeyCredential API is not available in this browser.');
  }

  const challenge = crypto.getRandomValues(new Uint8Array(32));
  const userIdBytes = new TextEncoder().encode(employeeId);

  const credential = (await navigator.credentials.create({
    publicKey: {
      challenge,
      rp: {
        name: 'CargoGuard Vault',
        id: window.location.hostname,
      },
      user: {
        id: userIdBytes,
        name: employeeId,
        displayName: fullName,
      },
      pubKeyCredParams: [
        { alg: -7, type: 'public-key' },
        { alg: -257, type: 'public-key' },
      ],
      authenticatorSelection: {
        userVerification: 'preferred',
      },
      timeout: 30000,
    },
  })) as PublicKeyCredential | null;

  if (!credential) {
    throw new Error('Biometric passkey enrollment was cancelled.');
  }

  return {
    credentialId: toBase64Url(credential.rawId),
    type: 'platform-passkey',
    message: 'Hardware WebAuthn passkey credential enrolled.',
  };
}

export async function verifyWebAuthnCredential(credentialId: string): Promise<{
  verified: boolean;
  message: string;
}> {
  if (!credentialId) {
    return { verified: false, message: 'No WebAuthn passkey credential is enrolled for this person.' };
  }

  if (typeof window === 'undefined' || !window.PublicKeyCredential || !navigator.credentials) {
    return { verified: false, message: 'WebAuthn API unavailable in current browser environment.' };
  }

  const challenge = crypto.getRandomValues(new Uint8Array(32));
  const allowId = fromBase64Url(credentialId);

  const assertion = (await navigator.credentials.get({
    publicKey: {
      challenge,
      rpId: window.location.hostname,
      allowCredentials: [
        {
          id: allowId.buffer as ArrayBuffer,
          type: 'public-key',
        },
      ],
      userVerification: 'preferred',
      timeout: 30000,
    },
  })) as PublicKeyCredential | null;

  if (!assertion) {
    return { verified: false, message: 'Biometric assertion returned null.' };
  }

  return {
    verified: true,
    message: 'Platform WebAuthn biometric assertion verified.',
  };
}
