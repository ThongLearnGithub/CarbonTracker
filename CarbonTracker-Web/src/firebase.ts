// Google sign-in through Firebase Authentication (same Firebase project as the Flutter app).
// Loaded on demand from the sign-in page, so the Firebase SDK is not part of the main bundle.
import { getApp, getApps, initializeApp } from 'firebase/app'
import { GoogleAuthProvider, getAuth, signInWithPopup, signOut } from 'firebase/auth'

const apiKey = import.meta.env.VITE_FIREBASE_API_KEY ?? ''

const firebaseConfig = {
  apiKey,
  authDomain: 'carbon-tracker-622b1.firebaseapp.com',
  projectId: 'carbon-tracker-622b1',
  storageBucket: 'carbon-tracker-622b1.firebasestorage.app',
  messagingSenderId: '222326956435',
  appId: '1:222326956435:web:7dc798c52258710249c866',
}

function firebaseAuth() {
  if (!apiKey || apiKey.startsWith('replace-with')) {
    throw new Error('Google sign-in is not configured: set VITE_FIREBASE_API_KEY in CarbonTracker-Web/.env.local.')
  }
  const app = getApps().length ? getApp() : initializeApp(firebaseConfig)
  return getAuth(app)
}

const firebaseMessages: Record<string, string> = {
  'auth/popup-closed-by-user': 'Google sign-in was cancelled.',
  'auth/cancelled-popup-request': 'Google sign-in was cancelled.',
  'auth/popup-blocked': 'The browser blocked the Google sign-in popup. Allow popups for this site and try again.',
  'auth/unauthorized-domain':
    'This domain is not authorised for Google sign-in. Add it under Firebase Console → Authentication → Settings → Authorized domains.',
  'auth/network-request-failed': 'Could not reach Google. Check your internet connection.',
  'auth/operation-not-allowed': 'Google sign-in is not enabled in the Firebase project.',
}

/** Opens the Google popup and returns a fresh Firebase ID token for POST /auth/firebase. */
export async function googleIdToken(): Promise<string> {
  const auth = firebaseAuth()
  const provider = new GoogleAuthProvider()
  provider.setCustomParameters({ prompt: 'select_account' })
  try {
    const credential = await signInWithPopup(auth, provider)
    return await credential.user.getIdToken(true)
  } catch (error) {
    const code = (error as { code?: string }).code ?? ''
    throw new Error(firebaseMessages[code] ?? (error instanceof Error ? error.message : 'Google sign-in failed.'))
  }
}

/** The console keeps only the backend token; the Firebase session is not needed after the exchange. */
export async function firebaseSignOut(): Promise<void> {
  if (getApps().length) await signOut(getAuth(getApp())).catch(() => undefined)
}
