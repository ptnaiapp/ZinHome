import React, { useEffect, useState } from 'react';
import { User } from 'lucide-react';
import { sanitizeAvatarUrl } from '../lib/documentStorage';

interface UserAvatarProps {
  avatarUrl?: string;
  name?: string;
  sizeClass?: string;
  textClass?: string;
  iconClass?: string;
  roundedClass?: string;
  className?: string;
  fallbackClassName?: string;
  alt?: string;
}

function getInitials(name?: string): string {
  const cleaned = (name || '').trim().replace(/\s+/g, ' ');
  if (!cleaned) return '';
  const parts = cleaned.split(' ');
  if (parts.length === 1) return parts[0].slice(0, 1).toUpperCase();
  const first = parts[0].slice(0, 1);
  const last = parts[parts.length - 1].slice(0, 1);
  return `${first}${last}`.toUpperCase();
}

export function UserAvatar({
  avatarUrl,
  name,
  sizeClass = 'w-10 h-10',
  textClass = 'text-sm',
  iconClass = 'w-5 h-5',
  roundedClass = 'rounded-xl',
  className = '',
  fallbackClassName = 'bg-gradient-to-br from-[#14BCC6] via-[#0FA9B3] to-[#0B8A93] text-white',
  alt,
}: UserAvatarProps) {
  const safeUrl = sanitizeAvatarUrl(avatarUrl);
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [safeUrl]);

  const initials = getInitials(name);
  const label = alt || (name ? `Ảnh đại diện ${name}` : 'Ảnh đại diện mặc định');

  if (safeUrl && !imgFailed) {
    return (
      <div
        className={`relative overflow-hidden shrink-0 bg-[#E6F7F8] ${sizeClass} ${roundedClass} ${className}`}
      >
        <img
          src={safeUrl}
          alt={label}
          referrerPolicy="no-referrer"
          loading="lazy"
          onError={() => setImgFailed(true)}
          className="w-full h-full object-cover"
        />
      </div>
    );
  }

  return (
    <div
      role="img"
      aria-label={label}
      className={`inline-flex items-center justify-center shrink-0 font-bold select-none ${sizeClass} ${roundedClass} ${fallbackClassName} ${className}`}
    >
      {initials ? (
        <span className={`leading-none tracking-tight ${textClass}`}>{initials}</span>
      ) : (
        <User className={iconClass} />
      )}
    </div>
  );
}
