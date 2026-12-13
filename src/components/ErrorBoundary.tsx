import React from 'react';

interface State {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  State
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      errorMessage: error.message || 'Đã xảy ra lỗi không mong muốn.',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('ErrorBoundary caught error:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#F4FAFB] flex items-center justify-center p-6">
          <div className="zin-card max-w-md w-full p-6 space-y-4">
            <h1 className="text-lg font-semibold text-[#0F292E]">
              Không thể tải dữ liệu Zin Home
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed">
              Hệ thống gặp sự cố kết nối hoặc quyền truy cập dữ liệu. Vui lòng tải lại trang hoặc đăng nhập lại.
            </p>
            <p className="text-xs font-mono text-slate-500 bg-[#F4FAFB] border border-[#D9EFF1] rounded-lg p-3 break-all">
              {this.state.errorMessage}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#0FA9B3] hover:bg-[#0B8A93] text-white text-sm font-medium transition-colors"
            >
              Tải lại ứng dụng
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
