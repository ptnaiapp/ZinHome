export interface ParsedSeoListing {
  code: string;
  floor: number | null;
  area: number | null;
  rentPrice: number | null;
  seoCommission: string;
  description: string;
  detectedFields: string[];
}

function parseVietnamesePriceNumber(rawNum: string, rawDec?: string, unit?: string): number | null {
  const normalizedNum = Number(rawNum.replace(',', '.'));
  if (Number.isNaN(normalizedNum) || normalizedNum <= 0) return null;

  const u = (unit || '').toLowerCase();
  if (u === 'tr' || u === 'trieu' || u === 'triệu' || u === 'm') {
    const dec = rawDec ? Number(rawDec) : 0;
    let extra = 0;
    if (rawDec) {
      if (rawDec.length === 1) extra = dec * 100_000;
      else if (rawDec.length === 2) extra = dec * 10_000;
      else extra = dec * 1_000;
    }
    return Math.round(normalizedNum * 1_000_000 + extra);
  }
  if (u === 'k' || u === 'nghin' || u === 'nghìn' || u === 'ngàn') {
    return Math.round(normalizedNum * 1_000);
  }
  if (normalizedNum >= 500_000) {
    return Math.round(normalizedNum);
  }
  if (normalizedNum >= 1 && normalizedNum <= 50) {
    return Math.round(normalizedNum * 1_000_000);
  }
  return null;
}

export function parseRawSeoListingText(rawText: string): ParsedSeoListing {
  const text = (rawText || '').trim();
  if (!text) {
    return {
      code: '',
      floor: null,
      area: null,
      rentPrice: null,
      seoCommission: '',
      description: '',
      detectedFields: [],
    };
  }

  const detectedFields: string[] = [];

  // 1. Room Code (e.g. P.302, P302, Phòng 201A, Mã phòng: 405)
  let code = '';
  const codePatterns = [
    /(?:mã\s*phòng|phòng|phong|p\.?)\s*[:#-]?\s*([A-Za-z]?\d{2,4}[A-Za-z]?)/i,
    /\b(P\.?\d{2,4}[A-Za-z]?)\b/i,
  ];
  for (const re of codePatterns) {
    const match = text.match(re);
    if (match && match[1]) {
      const token = match[1].trim();
      code = /^p/i.test(token) ? token.toUpperCase() : `P.${token.toUpperCase()}`;
      detectedFields.push('Mã phòng');
      break;
    }
  }

  // 2. Floor (e.g. Tầng 3, Lầu 2, Trệt)
  let floor: number | null = null;
  if (/\b(?:tầng\s*trệt|trệt|t0)\b/i.test(text)) {
    floor = 0;
    detectedFields.push('Tầng');
  } else {
    const floorMatch = text.match(/\b(?:tầng|lầu|lau|tang|floor)\s*[:#-]?\s*(\d{1,2})\b/i);
    if (floorMatch && floorMatch[1]) {
      floor = Math.max(0, Math.min(99, Number(floorMatch[1])));
      detectedFields.push('Tầng');
    } else if (code) {
      const digitsMatch = code.match(/(\d{3,4})/);
      if (digitsMatch) {
        const digits = digitsMatch[1];
        const inferred = digits.length === 4 ? Number(digits.slice(0, 2)) : Number(digits[0]);
        if (!Number.isNaN(inferred) && inferred >= 0 && inferred <= 30) {
          floor = inferred;
          detectedFields.push('Tầng');
        }
      }
    }
  }

  // 3. Area (e.g. 28m2, 28 m², dt 30m)
  let area: number | null = null;
  const areaMatch = text.match(/\b(\d{1,3}(?:[.,]\d{1,2})?)\s*(?:m2|m²|mét\s*vuông|mv)\b/i);
  if (areaMatch && areaMatch[1]) {
    const parsedArea = Number(areaMatch[1].replace(',', '.'));
    if (!Number.isNaN(parsedArea) && parsedArea >= 5 && parsedArea <= 300) {
      area = Math.round(parsedArea);
      detectedFields.push('Diện tích');
    }
  }

  // 4. Rent price (skip electricity/water/parking lines where possible)
  let rentPrice: number | null = null;
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  for (const line of lines) {
    if (/(?:điện|dien|nước|nuoc|xe|dịch vụ|dv|rác|wifi|hoa hồng|hh|thưởng|cọc)/i.test(line) && !/(?:giá\s*thuê|giá\s*phòng|thuê|giá\s*:)/i.test(line)) {
      continue;
    }
    // Pattern: 5tr2 / 5tr200 / 5.2tr / 5,5 triệu
    const trMatch = line.match(
      /(?:giá\s*(?:thuê|phòng)?\s*[:=-]?\s*)?(\d{1,2}(?:[.,]\d{1,2})?)\s*(tr|triệu|trieu)\s*(\d{1,3})?/i
    );
    if (trMatch) {
      const candidate = parseVietnamesePriceNumber(trMatch[1], trMatch[3], 'tr');
      if (candidate && candidate >= 1_000_000 && candidate <= 60_000_000) {
        rentPrice = candidate;
        break;
      }
    }
    // Pattern: 4500k
    const kMatch = line.match(/(?:giá\s*(?:thuê|phòng)?\s*[:=-]?\s*)?(\d{3,5})\s*k\b/i);
    if (kMatch) {
      const candidate = parseVietnamesePriceNumber(kMatch[1], undefined, 'k');
      if (candidate && candidate >= 1_000_000 && candidate <= 60_000_000) {
        rentPrice = candidate;
        break;
      }
    }
    // Pattern: 5.200.000 / 5,200,000 / 5200000
    const fullVndMatch = line.match(/(\d{1,2}[.,]\d{3}[.,]\d{3}|\d{7,8})\s*(?:đ|vnd|vnđ|d)?/i);
    if (fullVndMatch) {
      const digits = Number(fullVndMatch[1].replace(/[.,]/g, ''));
      if (!Number.isNaN(digits) && digits >= 1_000_000 && digits <= 60_000_000) {
        rentPrice = digits;
        break;
      }
    }
  }

  // Fallback across whole text for 5tr2 / 5.5tr if line loop skipped mixed lines
  if (rentPrice === null) {
    const fallbackTr = text.match(/(\d{1,2}(?:[.,]\d{1,2})?)\s*(tr|triệu|trieu)\s*(\d{1,3})?/i);
    if (fallbackTr) {
      const candidate = parseVietnamesePriceNumber(fallbackTr[1], fallbackTr[3], 'tr');
      if (candidate && candidate >= 1_000_000 && candidate <= 60_000_000) {
        rentPrice = candidate;
      }
    }
  }

  if (rentPrice !== null) {
    detectedFields.push('Giá thuê');
  }

  // 5. Commission & Hot Bonus (keep strictly separate from tenant description)
  const commissionChunks: string[] = [];
  const cleanDescriptionLines: string[] = [];

  lines.forEach((line) => {
    const isPureCommissionLine = /^(?:hoa\s*hồng|hh|thưởng\s*nóng|thưởng|bonus|cắt\s*phế|môi\s*giới)\b/i.test(
      line
    );
    if (isPureCommissionLine) {
      commissionChunks.push(line.replace(/^[-•*+]\s*/, '').trim());
      return;
    }

    const inlineCommMatch = line.match(
      /(?:[,;|/•-]\s*)?((?:hoa\s*hồng|hh|thưởng\s*nóng)\s*[^.\n;]*)/i
    );
    if (inlineCommMatch && inlineCommMatch[1]) {
      commissionChunks.push(inlineCommMatch[1].trim());
      const stripped = line
        .replace(inlineCommMatch[0], '')
        .replace(/^[-•*+\s,;|]+|[-•*+\s,;|]+$/g, '')
        .trim();
      if (stripped) {
        cleanDescriptionLines.push(stripped);
      }
      return;
    }

    cleanDescriptionLines.push(line);
  });

  const seoCommission = commissionChunks.join(' · ').slice(0, 160);
  if (seoCommission) {
    detectedFields.push('Hoa hồng & Thưởng nóng');
  }

  // 6. Clean furnishing/amenities description
  const description = cleanDescriptionLines
    .join('\n')
    .replace(/\s{2,}/g, ' ')
    .trim()
    .slice(0, 600);

  return {
    code,
    floor,
    area,
    rentPrice,
    seoCommission,
    description,
    detectedFields,
  };
}
