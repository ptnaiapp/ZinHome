const DB_NAME = 'zinhome_docs_db';
const STORE_NAME = 'documents';

function openDocsDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function saveLocalDocImage(key: string, dataUrl: string): Promise<void> {
  try {
    const db = await openDocsDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(dataUrl, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch (err) {
    console.warn('Không thể lưu tệp vào bộ nhớ trình duyệt:', err);
  }
}

export async function getLocalDocImage(key: string): Promise<string | null> {
  if (!key) return null;
  if (key.startsWith('sample:')) {
    return buildSampleDocumentPreview(key);
  }
  try {
    const db = await openDocsDb();
    return await new Promise<string | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(key);
      req.onsuccess = () => resolve((req.result as string) || null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export function compressImageFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxDim = 1200;
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          if (width > height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(reader.result as string);
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.82));
      };
      img.onerror = () => reject(new Error('Không thể đọc tệp ảnh'));
      img.src = reader.result as string;
    };
    reader.onerror = () => reject(new Error('Không thể mở tệp'));
    reader.readAsDataURL(file);
  });
}

function buildSampleDocumentPreview(sampleKey: string): string {
  const [, kind, label, code] = sampleKey.split(':');
  const safeLabel = decodeURIComponent(label || 'Hồ sơ mẫu');
  const safeCode = decodeURIComponent(code || 'P.101');

  if (kind === 'cccd-front') {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="400" viewBox="0 0 640 400">
      <rect width="640" height="400" rx="18" fill="#F8FAFC" stroke="#CBD5E1" stroke-width="2"/>
      <rect x="0" y="0" width="640" height="64" rx="18" fill="#0D9488"/>
      <rect x="0" y="40" width="640" height="24" fill="#0D9488"/>
      <text x="28" y="39" font-family="sans-serif" font-size="18" font-weight="700" fill="#FFFFFF">CĂN CƯỚC CÔNG DÂN · MẶT TRƯỚC (BẢN MẪU)</text>
      <rect x="28" y="96" width="136" height="176" rx="10" fill="#E2E8F0"/>
      <circle cx="96" cy="156" r="28" fill="#94A3B8"/>
      <path d="M52 246 C52 212, 140 212, 140 246" fill="#94A3B8"/>
      <text x="192" y="124" font-family="sans-serif" font-size="14" fill="#64748B">Họ và tên người thuê</text>
      <text x="192" y="152" font-family="sans-serif" font-size="22" font-weight="700" fill="#0F172A">${safeLabel}</text>
      <text x="192" y="192" font-family="sans-serif" font-size="14" fill="#64748B">Phòng lưu trú</text>
      <text x="192" y="218" font-family="monospace" font-size="18" font-weight="600" fill="#0D9488">${safeCode}</text>
      <text x="192" y="260" font-family="sans-serif" font-size="14" fill="#64748B">Số định danh cá nhân: 079098******</text>
      <rect x="28" y="308" width="584" height="58" rx="10" fill="#F1F5F9"/>
      <text x="44" y="343" font-family="sans-serif" font-size="13" fill="#475569">Tài liệu minh họa mặc định · Bạn có thể tải ảnh CCCD thật lên để thay thế.</text>
    </svg>`;
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  }

  if (kind === 'cccd-back') {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="400" viewBox="0 0 640 400">
      <rect width="640" height="400" rx="18" fill="#F8FAFC" stroke="#CBD5E1" stroke-width="2"/>
      <rect x="28" y="28" width="584" height="48" rx="8" fill="#0F172A"/>
      <text x="48" y="58" font-family="sans-serif" font-size="16" font-weight="600" fill="#FFFFFF">CĂN CƯỚC CÔNG DÂN · MẶT SAU (BẢN MẪU)</text>
      <rect x="28" y="104" width="120" height="120" rx="8" fill="#E2E8F0"/>
      <text x="58" y="170" font-family="monospace" font-size="16" fill="#475569">QR</text>
      <text x="174" y="132" font-family="sans-serif" font-size="15" font-weight="600" fill="#0F172A">Chủ thể: ${safeLabel}</text>
      <text x="174" y="164" font-family="sans-serif" font-size="14" fill="#475569">Phòng: ${safeCode} · Đặc điểm nhận dạng đã đối chiếu</text>
      <text x="174" y="196" font-family="sans-serif" font-size="14" fill="#475569">Cục Cảnh sát QLHC về TTXH</text>
      <rect x="28" y="264" width="584" height="96" rx="10" fill="#F1F5F9"/>
      <text x="44" y="302" font-family="monospace" font-size="14" fill="#334155">IDVNM079098001234&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;</text>
      <text x="44" y="332" font-family="monospace" font-size="14" fill="#334155">9805121M2905124VNM&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;4</text>
    </svg>`;
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  }

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="820" viewBox="0 0 640 820">
    <rect width="640" height="820" rx="14" fill="#FFFFFF" stroke="#CBD5E1" stroke-width="2"/>
    <text x="320" y="58" text-anchor="middle" font-family="sans-serif" font-size="15" font-weight="700" fill="#0F172A">CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</text>
    <text x="320" y="82" text-anchor="middle" font-family="sans-serif" font-size="13" fill="#475569">Độc lập - Tự do - Hạnh phúc</text>
    <line x1="220" y1="96" x2="420" y2="96" stroke="#94A3B8" stroke-width="1.5"/>
    <text x="320" y="142" text-anchor="middle" font-family="sans-serif" font-size="22" font-weight="700" fill="#0D9488">HỢP ĐỒNG THUÊ PHÒNG TRỌ</text>
    <text x="48" y="196" font-family="sans-serif" font-size="15" font-weight="700" fill="#0F172A">BÊN A (BÊN CHO THUÊ): Hệ thống Zin Home</text>
    <text x="48" y="226" font-family="sans-serif" font-size="14" fill="#475569">Đại diện quản lý tòa nhà và bàn giao phòng đạt chuẩn.</text>
    <text x="48" y="274" font-family="sans-serif" font-size="15" font-weight="700" fill="#0F172A">BÊN B (BÊN THUÊ): ${safeLabel}</text>
    <text x="48" y="304" font-family="sans-serif" font-size="14" fill="#475569">Thuê căn phòng: ${safeCode} · Thời hạn hợp đồng 12 tháng.</text>
    <rect x="48" y="338" width="544" height="210" rx="10" fill="#F8FAFC" stroke="#E2E8F0"/>
    <text x="68" y="374" font-family="sans-serif" font-size="14" font-weight="600" fill="#0F172A">Điều khoản tóm tắt đã ký kết:</text>
    <text x="68" y="408" font-family="sans-serif" font-size="13" fill="#334155">1. Tiền thuê thanh toán từ ngày 01 - 05 hàng tháng.</text>
    <text x="68" y="438" font-family="sans-serif" font-size="13" fill="#334155">2. Tiền điện, nước tính theo chỉ số đồng hồ thực tế hàng tháng.</text>
    <text x="68" y="468" font-family="sans-serif" font-size="13" fill="#334155">3. Bên B tuân thủ quy định PCCC và khai báo tạm trú đúng hạn.</text>
    <text x="68" y="498" font-family="sans-serif" font-size="13" fill="#334155">4. Đặt cọc 01 tháng tiền phòng, hoàn trả khi bàn giao nguyên trạng.</text>
    <text x="150" y="630" text-anchor="middle" font-family="sans-serif" font-size="14" font-weight="700" fill="#0F172A">ĐẠI DIỆN BÊN A</text>
    <text x="150" y="690" text-anchor="middle" font-family="sans-serif" font-size="16" font-weight="600" fill="#0D9488">(Đã ký xác nhận)</text>
    <text x="480" y="630" text-anchor="middle" font-family="sans-serif" font-size="14" font-weight="700" fill="#0F172A">ĐẠI DIỆN BÊN B</text>
    <text x="480" y="690" text-anchor="middle" font-family="sans-serif" font-size="16" font-weight="600" fill="#0F172A">${safeLabel}</text>
    <rect x="48" y="742" width="544" height="44" rx="8" fill="#F1F5F9"/>
    <text x="320" y="769" text-anchor="middle" font-family="sans-serif" font-size="12" fill="#64748B">Bản hợp đồng mẫu · Nhấn "Tải hợp đồng" để đính kèm ảnh chụp hoặc bản scan thật.</text>
  </svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
