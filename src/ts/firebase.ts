import { initializeApp } from 'firebase/app';
import { getFirestore } from 'firebase/firestore';
import { getAuth } from 'firebase/auth';

// NOTE: Firebase の Web 設定は秘匿情報ではなく、実質的な防御は firestore.rules 側で行う。
// （他のミニアプリと同様に、この値はコミットして良い）
const firebaseConfig = {
  apiKey: 'AIzaSyBuSexeFC3DdJwAhuWDtaUSqIHPIuPa_zI',
  authDomain: 'nerumae-hogushi.firebaseapp.com',
  projectId: 'nerumae-hogushi',
  storageBucket: 'nerumae-hogushi.firebasestorage.app',
  messagingSenderId: '582972219139',
  appId: '1:582972219139:web:b9faecdc427de3d7739336',
};

export const app = initializeApp(firebaseConfig);

export const db = getFirestore(app);
export const auth = getAuth(app);
