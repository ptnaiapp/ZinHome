import React, { useState } from 'react';
import { AlertCircle, Check, CircleUserRound, Eye, EyeOff, Loader2, Lock } from 'lucide-react';
import { getRememberedLogin, useStore } from '../context/StoreContext';

type LoginLocale = 'vi' | 'en';

const COPY: Record<
  LoginLocale,
  {
    subtitle: string;
    heading: string;
    accountLabel: string;
    accountPlaceholder: string;
    passwordLabel: string;
    passwordPlaceholder: string;
    rememberLabel: string;
    submitBtn: string;
    submittingBtn: string;
    internalNotice: string;
    versionPrefix: string;
    statusConnected: string;
    statusConnecting: string;
    statusOffline: string;
    showPassAria: string;
    hidePassAria: string;
  }
> = {
  vi: {
    subtitle: 'Quản lý BĐS cho thuê',
    heading: 'ĐĂNG NHẬP',
    accountLabel: 'Tài khoản',
    accountPlaceholder: 'Nhập tên đăng nhập...',
    passwordLabel: 'Mật khẩu',
    passwordPlaceholder: 'Nhập mật khẩu...',
    rememberLabel: 'Lưu tài khoản',
    submitBtn: 'Đăng nhập',
    submittingBtn: 'Đang đăng nhập...',
    internalNotice: 'Hệ thống nội bộ — Tài khoản do Quản trị viên cấp',
    versionPrefix: 'Phiên bản 2.1.0',
    statusConnected: 'Đã kết nối...',
    statusConnecting: 'Đang kết nối...',
    statusOffline: 'Chế độ ngoại tuyến...',
    showPassAria: 'Hiện mật khẩu',
    hidePassAria: 'Ẩn mật khẩu',
  },
  en: {
    subtitle: 'Rental Property Management',
    heading: 'SIGN IN',
    accountLabel: 'Account',
    accountPlaceholder: 'Enter username...',
    passwordLabel: 'Password',
    passwordPlaceholder: 'Enter password...',
    rememberLabel: 'Remember account',
    submitBtn: 'Sign In',
    submittingBtn: 'Signing in...',
    internalNotice: 'Internal system — Accounts issued by Administrator',
    versionPrefix: 'Version 2.1.0',
    statusConnected: 'Connected...',
    statusConnecting: 'Connecting...',
    statusOffline: 'Offline mode...',
    showPassAria: 'Show password',
    hidePassAria: 'Hide password',
  },
};

function ZinHomeLogoMark() {
  return (
    <svg
      viewBox="0 0 120 120"
      className="w-16 h-16 sm:w-[72px] sm:h-[72px]"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="zinLeafGrad" x1="48" y1="98" x2="88" y2="28" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#F59E0B" />
          <stop offset="100%" stopColor="#FBBF24" />
        </linearGradient>
      </defs>

      {/* House roof + chimney + open frame */}
      <path
        d="M21 54L60 22L99 54"
        stroke="#0FA9B3"
        strokeWidth="8.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M32 45V30H39V39"
        fill="#0FA9B3"
        stroke="#0FA9B3"
        strokeWidth="4"
        strokeLinejoin="round"
      />
      <path
        d="M33 52V92H44"
        stroke="#0FA9B3"
        strokeWidth="8.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M87 52V92H63"
        stroke="#0FA9B3"
        strokeWidth="8.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Amber-orange upright leaf */}
      <path
        d="M52 96C50.5 85 52.5 75.5 60 66.5C68 57 77.5 47 81.5 29C90 46 89 65.5 76.5 78.5C69 86.2 61.5 88.5 57.5 96H52Z"
        fill="url(#zinLeafGrad)"
      />
      {/* Leaf inner white midrib vein */}
      <path
        d="M54.5 92C56.2 77 65 65 77 45"
        stroke="#FFFFFF"
        strokeWidth="3.2"
        strokeLinecap="round"
      />
    </svg>
  );
}

function VietnamFlagIcon() {
  return (
    <svg
      viewBox="0 0 24 16"
      className="w-5 h-3.5 rounded-[3px] shadow-xs shrink-0"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <rect width="24" height="16" rx="2" fill="#DA251D" />
      <polygon
        points="12,3.1 13.15,6.6 16.85,6.6 13.85,8.75 15,12.25 12,10.1 9,12.25 10.15,8.75 7.15,6.6 10.85,6.6"
        fill="#FFCD00"
      />
    </svg>
  );
}

function DecorativeTealWaves() {
  const waveOffsets = [0, 8, 16, 24, 32, 40, 48, 56, 64, 72];
  return (
    <div className="pointer-events-none fixed inset-0 overflow-hidden" aria-hidden="true">
      {/* Subtle radial glow */}
      <div className="absolute -top-28 left-1/2 -translate-x-1/2 w-[560px] h-[560px] rounded-full bg-[#38D4DD]/20 blur-3xl" />
      <div className="absolute -bottom-36 -left-24 w-[420px] h-[420px] rounded-full bg-[#076D75]/35 blur-3xl" />

      {/* Layered flowing contour wave strokes matching reference */}
      <svg
        viewBox="0 0 1200 900"
        preserveAspectRatio="none"
        className="absolute inset-0 w-full h-full opacity-35"
        fill="none"
      >
        {waveOffsets.map((offset, idx) => (
          <path
            key={offset}
            d={`M -80 ${470 + offset * 1.4} C ${220 + offset} ${250 + offset * 1.2}, ${
              520 - offset * 0.6
            } ${630 - offset * 0.8}, ${840 + offset * 0.4} ${370 + offset * 1.1} C ${
              1020 + offset * 0.3
            } ${240 + offset * 0.9}, 1150 ${160 + offset * 1.1}, 1300 ${110 + offset * 1.2}`}
            stroke="white"
            strokeOpacity={0.28 - idx * 0.018}
            strokeWidth="1.25"
          />
        ))}

        {waveOffsets.slice(0, 7).map((offset, idx) => (
          <path
            key={`low-${offset}`}
            d={`M -100 ${740 + offset * 1.3} C 240 ${850 - offset * 1.1}, 560 ${
              620 + offset * 1.4
            }, 960 ${760 - offset * 0.9} C 1100 ${810 - offset}, 1210 ${770}, 1320 ${
              720 + offset
            }`}
            stroke="white"
            strokeOpacity={0.18 - idx * 0.015}
            strokeWidth="1.15"
          />
        ))}
      </svg>

      {/* Bottom-right soft four-point sparkle accents */}
      <svg
        viewBox="0 0 120 120"
        className="absolute bottom-5 right-5 w-16 h-16 sm:w-20 sm:h-20 text-white/35"
        fill="currentColor"
      >
        <path d="M92 72C94 84 98 88 110 90C98 92 94 96 92 108C90 96 86 92 74 90C86 88 90 84 92 72Z" />
        <path
          opacity="0.45"
          d="M36 22C38.5 34 43 38.5 55 41C43 43.5 38.5 48 36 60C33.5 48 29 43.5 17 41C29 38.5 33.5 34 36 22Z"
        />
      </svg>
    </div>
  );
}

export function BrandSplashScreen() {
  return (
    <div className="relative min-h-screen w-full overflow-hidden bg-gradient-to-b from-[#0FA9B3] via-[#0D99A2] to-[#0B8A93] flex flex-col items-center justify-center px-4 py-8 text-white">
      <DecorativeTealWaves />
      <div className="relative z-10 flex flex-col items-center text-center">
        <div className="w-24 h-24 sm:w-28 sm:h-28 rounded-[28px] bg-white flex items-center justify-center shadow-[0_0_40px_rgba(255,255,255,0.45),0_14px_32px_rgba(6,78,84,0.22)]">
          <ZinHomeLogoMark />
        </div>
        <h1 className="mt-5 text-3xl sm:text-4xl font-bold tracking-tight text-white">
          Zin Home
        </h1>
        <p className="mt-1 text-sm sm:text-base font-medium text-white/85">
          Quản lý BĐS cho thuê
        </p>
        <div className="mt-6 inline-flex items-center gap-2 rounded-full bg-white/15 border border-white/25 px-4 py-2 text-xs font-medium text-white/95 backdrop-blur-sm">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>Đang khôi phục phiên làm việc...</span>
        </div>
      </div>
    </div>
  );
}

export function LoginScreen() {
  const {
    loginWithCredentials,
    cloudStatus,
    forcedLogoutNotice,
    clearForcedLogoutNotice,
  } = useStore();
  const initialRemember = getRememberedLogin();

  const [locale, setLocale] = useState<LoginLocale>('vi');
  const [identifier, setIdentifier] = useState(initialRemember.identifier);
  const [password, setPassword] = useState('');
  const [rememberAccount, setRememberAccount] = useState(initialRemember.remember);
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const t = COPY[locale];
  const activeAlert = errorMsg || forcedLogoutNotice;

  const connectionLabel =
    cloudStatus === 'connected' || cloudStatus === 'empty'
      ? t.statusConnected
      : cloudStatus === 'error'
        ? t.statusOffline
        : t.statusConnecting;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setErrorMsg(null);
    clearForcedLogoutNotice();
    setSubmitting(true);
    try {
      const res = await loginWithCredentials(identifier, password, rememberAccount);
      if (!res.ok) {
        setErrorMsg(res.error || 'Đăng nhập không thành công.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="relative min-h-screen w-full overflow-x-hidden bg-gradient-to-b from-[#0FA9B3] via-[#0D99A2] to-[#0B8A93] flex flex-col justify-between px-4 py-5 sm:px-6 sm:py-7">
      <DecorativeTealWaves />

      {/* Top Bar: Language Toggle */}
      <header className="relative z-10 w-full max-w-6xl mx-auto flex justify-end">
        <div
          role="group"
          aria-label="Ngôn ngữ"
          className="inline-flex items-center gap-2 rounded-full border border-white/35 bg-white/15 backdrop-blur-md px-3 py-1.5 text-xs shadow-xs"
        >
          <VietnamFlagIcon />
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setLocale('vi')}
              className={`px-0.5 transition-colors cursor-pointer ${
                locale === 'vi' ? 'font-bold text-white' : 'font-medium text-white/70 hover:text-white'
              }`}
            >
              VI
            </button>
            <span className="text-white/40 select-none">|</span>
            <button
              type="button"
              onClick={() => setLocale('en')}
              className={`px-0.5 transition-colors cursor-pointer ${
                locale === 'en' ? 'font-bold text-white' : 'font-medium text-white/70 hover:text-white'
              }`}
            >
              EN
            </button>
          </div>
        </div>
      </header>

      {/* Center Brand + Login Card */}
      <main className="relative z-10 flex-1 flex flex-col items-center justify-center py-4 sm:py-6">
        {/* Brand Header */}
        <div className="flex flex-col items-center text-center mb-6 sm:mb-7">
          <div className="w-24 h-24 sm:w-[106px] sm:h-[106px] rounded-[28px] bg-white flex items-center justify-center shadow-[0_0_40px_rgba(255,255,255,0.46),0_14px_30px_rgba(6,78,84,0.22)] ring-4 ring-white/25">
            <ZinHomeLogoMark />
          </div>
          <h1 className="mt-4 text-[34px] sm:text-[38px] font-bold tracking-tight text-white leading-tight drop-shadow-xs">
            Zin Home
          </h1>
          <p className="mt-1 text-sm sm:text-[15px] font-medium text-white/90">
            {t.subtitle}
          </p>
        </div>

        {/* White Login Card */}
        <div className="w-full max-w-[400px] rounded-[26px] bg-white px-6 py-7 sm:px-7 sm:py-8 shadow-[0_22px_54px_rgba(6,68,74,0.26)]">
          <h2 className="text-[20px] font-extrabold tracking-wide text-[#0FA9B3] text-center mb-5">
            {t.heading}
          </h2>

          <form onSubmit={handleSubmit} className="space-y-4">
            {activeAlert && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700 leading-relaxed"
              >
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <span>{activeAlert}</span>
              </div>
            )}

            {/* Account Input */}
            <div>
              <label
                htmlFor="zinhome-login-account"
                className="block text-[13px] font-semibold text-slate-700 mb-1.5"
              >
                {t.accountLabel}
              </label>
              <div className="relative flex items-center rounded-xl border border-slate-300 bg-white focus-within:border-[#0FA9B3] focus-within:ring-2 focus-within:ring-[#0FA9B3]/15 transition-all">
                <CircleUserRound className="w-[18px] h-[18px] text-slate-400 ml-3.5 shrink-0" />
                <input
                  id="zinhome-login-account"
                  type="text"
                  autoComplete="username"
                  value={identifier}
                  onChange={(e) => {
                    setIdentifier(e.target.value);
                    if (errorMsg) setErrorMsg(null);
                    if (forcedLogoutNotice) clearForcedLogoutNotice();
                  }}
                  placeholder={t.accountPlaceholder}
                  className="w-full min-h-[46px] bg-transparent pl-2.5 pr-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
                />
              </div>
            </div>

            {/* Password Input */}
            <div>
              <label
                htmlFor="zinhome-login-password"
                className="block text-[13px] font-semibold text-slate-700 mb-1.5"
              >
                {t.passwordLabel}
              </label>
              <div className="relative flex items-center rounded-xl border border-slate-300 bg-white focus-within:border-[#0FA9B3] focus-within:ring-2 focus-within:ring-[#0FA9B3]/15 transition-all">
                <Lock className="w-[18px] h-[18px] text-slate-400 ml-3.5 shrink-0" />
                <input
                  id="zinhome-login-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (errorMsg) setErrorMsg(null);
                    if (forcedLogoutNotice) clearForcedLogoutNotice();
                  }}
                  placeholder={t.passwordPlaceholder}
                  className="w-full min-h-[46px] bg-transparent pl-2.5 pr-10 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? t.hidePassAria : t.showPassAria}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-slate-400 hover:text-slate-600 transition-colors cursor-pointer"
                >
                  {showPassword ? (
                    <EyeOff className="w-[18px] h-[18px]" />
                  ) : (
                    <Eye className="w-[18px] h-[18px]" />
                  )}
                </button>
              </div>
            </div>

            {/* Remember Account Checkbox */}
            <div className="pt-0.5">
              <label className="inline-flex items-center gap-2.5 cursor-pointer select-none">
                <span className="relative flex items-center justify-center">
                  <input
                    type="checkbox"
                    checked={rememberAccount}
                    onChange={(e) => setRememberAccount(e.target.checked)}
                    className="peer sr-only"
                  />
                  <span
                    className={`w-[18px] h-[18px] rounded-[5px] border flex items-center justify-center transition-colors ${
                      rememberAccount
                        ? 'bg-[#0FA9B3] border-[#0FA9B3] text-white'
                        : 'bg-white border-slate-300 text-transparent'
                    }`}
                  >
                    <Check className="w-3.5 h-3.5 stroke-[3]" />
                  </span>
                </span>
                <span className="text-[13px] font-medium text-slate-700">{t.rememberLabel}</span>
              </label>
            </div>

            {/* Submit Button */}
            <button
              type="submit"
              disabled={submitting}
              className="w-full min-h-[46px] rounded-xl bg-[#0FA9B3] hover:bg-[#0D949D] active:bg-[#0B8A93] text-white text-[15px] font-bold inline-flex items-center justify-center gap-2 shadow-[0_8px_20px_rgba(15,169,179,0.28)] transition-all disabled:opacity-70 cursor-pointer"
            >
              {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>{submitting ? t.submittingBtn : t.submitBtn}</span>
            </button>

            {/* Internal Policy Caption (No Sign Up link) */}
            <p className="text-center text-[11.5px] text-slate-400 pt-1 leading-relaxed">
              {t.internalNotice}
            </p>
          </form>
        </div>
      </main>

      {/* Footer Status */}
      <footer className="relative z-10 text-center pt-2">
        <p className="text-xs font-medium text-white/80 tracking-wide">
          {t.versionPrefix} • {connectionLabel}
        </p>
      </footer>
    </div>
  );
}
