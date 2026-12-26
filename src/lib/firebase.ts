import { initializeApp } from 'firebase/app';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';

const firebaseConfig = {
  apiKey: 'AIzaSyAZlQ1iAYPifiIUbSCdsKGKBQ0VyU-urmDU',
  authDomain: 'zinhome-598d4.firebaseapp.com',
  projectId: 'zinhome-598d4',
  storageBucket: 'zinhome-598d4.firebasestorage.app',
  messagingSenderId: '993885120166',
  appId: '1:993885120166:web:3942efcc8153845ed57667',
  measurementId: 'G-TF64DV7V45',
};

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app);

export const SUPER_ADMIN_USERNAME = 'admin';
export const SUPER_ADMIN_DEFAULT_PASS = 'Zunzin246@@';
export const SUPER_ADMIN_FULLNAME = 'Quản trị viên';

export async function testFirestoreConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, FIRESTORE_COLLECTIONS.buildings, '__connection_probe__'));
    return true;
  } catch (error) {
    const message = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
    if (message.includes('offline') || message.includes('unavailable') || message.includes('network')) {
      return false;
    }
    return true;
  }
}

export const FIRESTORE_COLLECTIONS = {
  buildings: 'buildings',
  rooms: 'rooms',
  expenses: 'expenses',
  invoices: 'invoices',
  residents: 'residents',
  assets: 'assets',
  users: 'users',
  room_histories: 'room_histories',
  documents: 'documents',
  shareholder_reports: 'shareholder_reports',
  maintenance_reports: 'maintenance_reports',
  capital_projects: 'capital_projects',
  capital_registrations: 'capital_registrations',
} as const;

export const MAX_FIRESTORE_DOC_BYTES = 950_000;

export function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value
      .filter((item) => item !== undefined)
      .map((item) => stripUndefined(item)) as unknown as T;
  }
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefined(v);
      }
    }
    return out as T;
  }
  return value;
}

export function estimateFirestoreDocBytes(data: unknown): number {
  try {
    return new Blob([JSON.stringify(stripUndefined(data))]).size;
  } catch {
    return 0;
  }
}

export function formatFirestoreErrorMessage(error: unknown): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code || '')
      : '';
  const message = error instanceof Error ? error.message : String(error || '');
  const lower = `${code} ${message}`.toLowerCase();

  if (lower.includes('permission-denied') || lower.includes('missing or insufficient permissions')) {
    return 'Chưa bật quyền đọc/ghi trên Cloud Firestore (permission-denied). Vui lòng kiểm tra Firestore Rules của dự án zinhome-598d4.';
  }
  if (
    lower.includes('unavailable') ||
    lower.includes('offline') ||
    lower.includes('network') ||
    lower.includes('failed to fetch')
  ) {
    return 'Mất kết nối mạng hoặc không thể kết nối tới máy chủ Firebase. Vui lòng kiểm tra Internet và thử lại.';
  }
  if (lower.includes('resource-exhausted') || lower.includes('quota')) {
    return 'Đã chạm giới hạn lưu lượng Firestore trong ngày. Vui lòng thử lại sau.';
  }
  if (lower.includes('exceeds the maximum allowed size') || lower.includes('1048576') || lower.includes('too large')) {
    return 'Dữ liệu bản ghi vượt quá giới hạn 1MB của Firestore. Vui lòng giảm số ảnh hoặc dùng link Google Drive.';
  }
  if (lower.includes('not-found')) {
    return 'Không tìm thấy dữ liệu hoặc cơ sở dữ liệu Firestore chưa được khởi tạo trên Firebase Console.';
  }
  if (lower.includes('deadline-exceeded')) {
    return 'Kết nối tới Firebase bị quá thời gian phản hồi. Vui lòng thử lại.';
  }

  return message || 'Không thể đồng bộ dữ liệu với Firebase Cloud Firestore.';
}
