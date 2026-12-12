import React, { useId } from 'react';
import {
  Code2,
  FileSpreadsheet,
  FileText,
  Mail,
  Presentation,
  Search,
  TrendingUp,
} from 'lucide-react';
import { IntegrationItem, LibraryFile, WorkspaceSkill } from '../types/orbit';

export type LogoVariant = 'nexus' | 'prism' | 'stellar';

export function OrbitLogo({
  size = 26,
  variant = 'nexus',
  className = '',
}: {
  size?: number;
  variant?: LogoVariant;
  className?: string;
}) {
  const uid = useId();
  const tealId = `${uid}-teal-grad`;
  const indigoId = `${uid}-indigo-grad`;
  const sparkId = `${uid}-spark-grad`;
  const prismTopId = `${uid}-prism-top`;
  const prismRightId = `${uid}-prism-right`;
  const prismLeftId = `${uid}-prism-left`;

  const isSmall = size <= 18;

  if (variant === 'prism') {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 36 36"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className={`shrink-0 transition-transform duration-200 ${className}`}
      >
        <defs>
          <linearGradient id={prismTopId} x1="7" y1="5" x2="29" y2="15" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#38BDF8" />
            <stop offset="100%" stopColor="#0284C7" />
          </linearGradient>
          <linearGradient id={prismRightId} x1="18" y1="13" x2="30" y2="32" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#818CF8" />
            <stop offset="100%" stopColor="#4F46E5" />
          </linearGradient>
          <linearGradient id={prismLeftId} x1="6" y1="13" x2="18" y2="32" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#2DD4BF" />
            <stop offset="100%" stopColor="#0D9488" />
          </linearGradient>
        </defs>
        <path d="M18 5 L29 11.5 L23.5 14.5 L18 11.2 L12.5 14.5 L7 11.5 Z" fill={`url(#${prismTopId})`} />
        <path d="M29.5 13 L29.5 25.5 L18.5 32 L18.5 25.5 L24 22.3 L24 16 Z" fill={`url(#${prismRightId})`} />
        <path d="M6.5 13 L12 16 L12 22.3 L17.5 25.5 L17.5 32 L6.5 25.5 Z" fill={`url(#${prismLeftId})`} />
        {!isSmall ? (
          <>
            <path d="M18 14.5 L21.5 18 L18 21.5 L14.5 18 Z" fill="#0F172A" />
            <path d="M18 15.5 L20.5 18 L18 20.5 L15.5 18 Z" fill="#38BDF8" />
            <circle cx="18" cy="18" r="1.2" fill="#FFFFFF" />
          </>
        ) : (
          <circle cx="18" cy="18" r="2.2" fill="#38BDF8" />
        )}
      </svg>
    );
  }

  if (variant === 'stellar') {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 36 36"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className={`shrink-0 transition-transform duration-200 ${className}`}
      >
        <defs>
          <linearGradient id={`${uid}-st-n`} x1="18" y1="4" x2="30" y2="18" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#06B6D4" />
            <stop offset="100%" stopColor="#0D9488" />
          </linearGradient>
          <linearGradient id={`${uid}-st-e`} x1="32" y1="18" x2="18" y2="32" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#6366F1" />
            <stop offset="100%" stopColor="#8B5CF6" />
          </linearGradient>
          <linearGradient id={`${uid}-st-s`} x1="18" y1="32" x2="6" y2="18" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#A855F7" />
            <stop offset="100%" stopColor="#EC4899" />
          </linearGradient>
          <linearGradient id={`${uid}-st-w`} x1="4" y1="18" x2="18" y2="4" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#10B981" />
            <stop offset="100%" stopColor="#06B6D4" />
          </linearGradient>
        </defs>
        <path d="M18 5 C23 5 27 9 27 15 C27 18 25 19 23 19 C20 19 18 17 18 14 C18 10 18 7 18 5 Z" fill={`url(#${uid}-st-n)`} />
        <path d="M31 18 C31 23 27 27 21 27 C18 27 17 25 17 23 C17 20 19 18 22 18 C26 18 29 18 31 18 Z" fill={`url(#${uid}-st-e)`} />
        <path d="M18 31 C13 31 9 27 9 21 C9 18 11 17 13 17 C16 17 18 19 18 22 C18 26 18 29 18 31 Z" fill={`url(#${uid}-st-s)`} />
        <path d="M5 18 C5 13 9 9 15 9 C18 9 19 11 19 13 C19 16 17 18 14 18 C10 18 7 18 5 18 Z" fill={`url(#${uid}-st-w)`} />
        <circle cx="18" cy="18" r={isSmall ? 2.4 : 3} fill="#0F172A" />
        <circle cx="18" cy="18" r={isSmall ? 1.4 : 1.8} fill="#FFFFFF" />
      </svg>
    );
  }

  // Default 'nexus' variant: Interlocking Möbius Helix with Luminous Starlight Diamond Core
  const strokeW = isSmall ? 4.2 : 3.3;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 36 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={`shrink-0 transition-transform duration-200 ${className}`}
    >
      <defs>
        <linearGradient id={tealId} x1="5" y1="5" x2="31" y2="31" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#06B6D4" />
          <stop offset="50%" stopColor="#0D9488" />
          <stop offset="100%" stopColor="#10B981" />
        </linearGradient>
        <linearGradient id={indigoId} x1="31" y1="5" x2="5" y2="31" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#C084FC" />
          <stop offset="45%" stopColor="#7C3AED" />
          <stop offset="100%" stopColor="#4F46E5" />
        </linearGradient>
        <linearGradient id={sparkId} x1="14" y1="14" x2="22" y2="22" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="100%" stopColor="#38BDF8" />
        </linearGradient>
      </defs>

      {/* Under-pass loop (Violet-Indigo Ribbon) */}
      <path
        d="M 10 24 C 6 18 8 10 16 7 C 23 4 29 8 30 15 C 31 22 25 29 18 30 C 13 31 8 28 10 24"
        stroke={`url(#${indigoId})`}
        strokeWidth={strokeW}
        strokeLinecap="round"
      />

      {/* Over-pass loop (Teal-Cyan Ribbon) */}
      <path
        d="M 26 12 C 30 18 28 26 20 29 C 13 32 7 28 6 21 C 5 14 11 7 18 6 C 23 5 28 8 26 12"
        stroke={`url(#${tealId})`}
        strokeWidth={strokeW}
        strokeLinecap="round"
      />

      {/* Dimensional Overlap Bridge */}
      <path
        d="M 19 14.5 C 21.5 17 24 19.5 26.5 21"
        stroke={`url(#${tealId})`}
        strokeWidth={strokeW}
        strokeLinecap="round"
      />

      {/* Central Intelligence Starlight Core */}
      {!isSmall ? (
        <>
          {/* Subtle aperture backdrop for high contrast in light & dark modes */}
          <path d="M 18 12.2 L 20.8 18 L 18 23.8 L 15.2 18 Z" fill="#0F172A" />
          {/* Radiant Starlight Diamond */}
          <path d="M 18 13.5 L 19.8 18 L 18 22.5 L 16.2 18 Z" fill={`url(#${sparkId})`} />
          <circle cx="18" cy="18" r="1.2" fill="#FFFFFF" />
          {/* Micro satellite nodes */}
          <circle cx="28.5" cy="11" r="1.6" fill="#06B6D4" />
          <circle cx="7.5" cy="25" r="1.6" fill="#A855F7" />
        </>
      ) : (
        <>
          <path d="M 18 13 L 20.5 18 L 18 23 L 15.5 18 Z" fill="#0F172A" />
          <circle cx="18" cy="18" r="2.2" fill="#38BDF8" />
          <circle cx="18" cy="18" r="1" fill="#FFFFFF" />
        </>
      )}
    </svg>
  );
}

interface TealSwitchProps {
  checked: boolean;
  onChange: () => void;
  label: string;
}

export function TealSwitch({ checked, onChange, label }: TealSwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={onChange}
      className={`relative inline-flex h-[22px] w-[40px] shrink-0 cursor-pointer items-center rounded-full transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orbit-teal focus-visible:ring-offset-2 focus-visible:ring-offset-orbit-surface ${
        checked ? 'bg-orbit-teal-strong' : 'bg-orbit-switch-off'
      }`}
    >
      <span
        className={`inline-block h-[18px] w-[18px] transform rounded-full bg-white shadow-sm transition-transform duration-150 ${
          checked ? 'translate-x-[20px]' : 'translate-x-[2px]'
        }`}
      />
    </button>
  );
}

export function LibraryFileBadge({
  extension,
  name = '',
  typeLabel = '',
  base64Data,
  mimeType,
  content,
}: {
  extension: LibraryFile['extension'];
  name?: string;
  typeLabel?: string;
  base64Data?: string;
  mimeType?: string;
  content?: string;
}) {
  const lower = `${name} ${typeLabel}`.toLowerCase();

  if (/\.(mp4|mov|webm|mkv|avi)\b/i.test(lower) || lower.includes('video')) {
    return (
      <div
        aria-hidden="true"
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#DC2626] text-white shadow-xs"
      >
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <rect x="3.5" y="5" width="17" height="14" rx="2.5" stroke="white" strokeWidth="1.8" />
          <path d="M10 9.2L15.2 12L10 14.8V9.2Z" fill="white" />
        </svg>
      </div>
    );
  }
  if (/\.(mp3|wav|m4a|ogg|flac)\b/i.test(lower) || lower.includes('audio')) {
    return (
      <div
        aria-hidden="true"
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#7C3AED] text-white shadow-xs"
      >
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M5 10V14M9 7V17M13 5V19M17 8V16M21 11V13" stroke="white" strokeWidth="1.9" strokeLinecap="round" />
        </svg>
      </div>
    );
  }
  if (
    /\.(png|jpe?g|gif|webp|svg)\b/i.test(lower) ||
    lower.includes('image') ||
    Boolean(mimeType?.startsWith('image/'))
  ) {
    const thumbSrc = base64Data
      ? `data:${mimeType || 'image/png'};base64,${base64Data}`
      : mimeType === 'image/svg+xml' && content?.includes('<svg')
      ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(content)}`
      : null;

    if (thumbSrc) {
      return (
        <img
          src={thumbSrc}
          alt=""
          aria-hidden="true"
          className="h-8 w-8 shrink-0 rounded-lg border border-orbit-border object-cover shadow-xs"
        />
      );
    }

    return (
      <div
        aria-hidden="true"
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#4F46E5] text-white shadow-xs"
      >
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <rect x="3.5" y="4.5" width="17" height="15" rx="2.5" stroke="white" strokeWidth="1.8" />
          <circle cx="9" cy="9.5" r="1.4" fill="white" />
          <path d="M5.5 17L11 11.5L14.5 15L17 12.5L20 16" stroke="white" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </div>
    );
  }
  if (/\.(pptx?|key)\b/i.test(lower) || /\b(slide|slides|deck|presentation)\b/i.test(lower)) {
    return (
      <div
        aria-hidden="true"
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#EA580C] text-white shadow-xs"
      >
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <rect x="3.5" y="4.5" width="17" height="12" rx="2" stroke="white" strokeWidth="1.8" />
          <path d="M12 16.5V20M8 20H16" stroke="white" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      </div>
    );
  }
  if (/\.(html?|css|jsx|tsx)\b/i.test(lower) || /\b(website|html)\b/i.test(lower)) {
    return (
      <div
        aria-hidden="true"
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#0D7A6F] text-white shadow-xs"
      >
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <circle cx="12" cy="12" r="8.5" stroke="white" strokeWidth="1.7" />
          <path d="M3.8 12H20.2M12 3.5C14.5 6.2 14.5 17.8 12 20.5M12 3.5C9.5 6.2 9.5 17.8 12 20.5" stroke="white" strokeWidth="1.5" />
        </svg>
      </div>
    );
  }
  if (extension === 'XLSX') {
    return (
      <div
        aria-hidden="true"
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#16A34A] text-white shadow-xs"
      >
        <span className="text-[12px] font-bold tracking-tight">X</span>
      </div>
    );
  }
  if (extension === 'DOCX') {
    return (
      <div
        aria-hidden="true"
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#2563EB] text-white shadow-xs"
      >
        <span className="text-[12px] font-bold tracking-tight">W</span>
      </div>
    );
  }
  if (extension === 'PDF') {
    return (
      <div
        aria-hidden="true"
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#DC2626] text-white shadow-xs"
      >
        <span className="text-[10px] font-bold tracking-tight">PDF</span>
      </div>
    );
  }
  return (
    <div
      aria-hidden="true"
      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#475569] text-white shadow-xs"
    >
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path
          d="M7 3.75H14.25L18.5 8V20.25H7C6.3 20.25 5.75 19.7 5.75 19V5C5.75 4.3 6.3 3.75 7 3.75Z"
          stroke="white"
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
        <path d="M9.5 12H15M9.5 15.5H13.5" stroke="white" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
    </div>
  );
}

export function IntegrationBrandIcon({ iconKey }: { iconKey: IntegrationItem['iconKey'] }) {
  switch (iconKey) {
    case 'google-drive':
      return (
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-orbit-slate-soft">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M8.5 3.5L2.5 14L5.6 19.3L11.6 8.8L8.5 3.5Z" fill="#0F9D58" />
            <path d="M15.5 3.5H8.5L14.5 14H21.5L15.5 3.5Z" fill="#F4B400" />
            <path d="M5.6 19.3H18.4L21.5 14H8.7L5.6 19.3Z" fill="#4285F4" />
          </svg>
        </div>
      );
    case 'google-docs':
      return (
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-orbit-slate-soft">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path
              d="M6 3.5H14.5L19 8V19.5C19 20.3 18.3 21 17.5 21H6.5C5.7 21 5 20.3 5 19.5V4.5C5 3.9 5.4 3.5 6 3.5Z"
              fill="#4285F4"
            />
            <path d="M14.5 3.5V8H19L14.5 3.5Z" fill="#A1C2FA" />
            <path
              d="M8.2 11.5H15.8M8.2 14.5H15.8M8.2 17.5H13"
              stroke="#FFFFFF"
              strokeWidth="1.6"
              strokeLinecap="round"
            />
          </svg>
        </div>
      );
    case 'gmail':
      return (
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-orbit-slate-soft">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M3 7.5V17.5C3 18.3 3.7 19 4.5 19H6.8V11.2L12 15.1L17.2 11.2V19H19.5C20.3 19 21 18.3 21 17.5V7.5L12 14.1L3 7.5Z" fill="#EA4335" />
            <path d="M3 7.5L6.8 10.3V19H4.5C3.7 19 3 18.3 3 17.5V7.5Z" fill="#4285F4" />
            <path d="M21 7.5L17.2 10.3V19H19.5C20.3 19 21 18.3 21 17.5V7.5Z" fill="#34A853" />
            <path d="M3 6.5C3 5.7 3.7 5 4.5 5H5.4L12 9.9L18.6 5H19.5C20.3 5 21 5.7 21 6.5V7.5L12 14.1L3 7.5V6.5Z" fill="#FBBC05" />
          </svg>
        </div>
      );
    case 'calendar':
      return (
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-orbit-slate-soft">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <rect x="3.5" y="3.5" width="17" height="17" rx="3" fill="#FFFFFF" stroke="#4285F4" strokeWidth="1.5" />
            <path d="M3.5 7.5C3.5 5.3 5.3 3.5 7.5 3.5H16.5C18.7 3.5 20.5 5.3 20.5 7.5V8.5H3.5V7.5Z" fill="#4285F4" />
            <path d="M17.5 20.5L20.5 17.5H17.5V20.5Z" fill="#EA4335" />
            <text x="12" y="16.3" textAnchor="middle" fill="#1E40AF" fontSize="8" fontWeight="700" fontFamily="sans-serif">
              31
            </text>
          </svg>
        </div>
      );
    case 'slack':
      return (
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-orbit-lavender-soft">
          <svg width="21" height="21" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M6 15a2 2 0 1 1-2-2h2v2zm1 0a2 2 0 1 1 4 0v5a2 2 0 1 1-4 0v-5z" fill="#E01E5A" />
            <path d="M9 6a2 2 0 1 1 2-2v2H9zm0 1a2 2 0 1 1 0 4H4a2 2 0 1 1 0-4h5z" fill="#36C5F0" />
            <path d="M18 9a2 2 0 1 1 2 2h-2V9zm-1 0a2 2 0 1 1-4 0V4a2 2 0 1 1 4 0v5z" fill="#2EB67D" />
            <path d="M15 18a2 2 0 1 1-2 2v-2h2zm0-1a2 2 0 1 1 0-4h5a2 2 0 1 1 0 4h-5z" fill="#ECB22E" />
          </svg>
        </div>
      );
    case 'notion':
      return (
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-orbit-slate-soft">
          <svg width="21" height="21" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path
              d="M5 5.5L15.5 4.5L19.5 7.2V19L8.2 20L4.5 16.8V5.5H5Z"
              fill="#FFFFFF"
              stroke="#1F2937"
              strokeWidth="1.6"
              strokeLinejoin="round"
            />
            <path d="M10.2 16.5V9.8L14.8 16.2V9.8" stroke="#1F2937" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </div>
      );
    case 'web-search':
      return (
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-orbit-slate-soft text-orbit-ink">
          <Search className="h-5 w-5 stroke-[2]" />
        </div>
      );
    case 'composio':
      return (
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-orbit-lavender-soft text-orbit-purple">
          <svg width="21" height="21" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <rect x="3.5" y="3.5" width="7.5" height="7.5" rx="2" stroke="currentColor" strokeWidth="1.8" />
            <rect x="13" y="3.5" width="7.5" height="7.5" rx="2" fill="currentColor" fillOpacity="0.22" stroke="currentColor" strokeWidth="1.8" />
            <rect x="3.5" y="13" width="7.5" height="7.5" rx="2" fill="currentColor" fillOpacity="0.22" stroke="currentColor" strokeWidth="1.8" />
            <path d="M16.75 13V20.5M13 16.75H20.5" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
          </svg>
        </div>
      );
  }
}

export function WorkspaceSkillIcon({
  iconKey,
  size = 'md',
}: {
  iconKey: WorkspaceSkill['iconKey'];
  size?: 'sm' | 'md';
}) {
  const boxClass = size === 'sm' ? 'h-7 w-7 rounded-lg' : 'h-10 w-10 rounded-xl';
  const iconClass = size === 'sm' ? 'h-3.5 w-3.5' : 'h-5 w-5';

  switch (iconKey) {
    case 'research':
      return (
        <div className={`flex shrink-0 items-center justify-center bg-orbit-teal-soft text-orbit-teal ${boxClass}`}>
          <TrendingUp className={iconClass} />
        </div>
      );
    case 'spreadsheet':
      return (
        <div className={`flex shrink-0 items-center justify-center bg-emerald-500/12 text-emerald-700 dark:text-emerald-400 ${boxClass}`}>
          <FileSpreadsheet className={iconClass} />
        </div>
      );
    case 'slides':
      return (
        <div className={`flex shrink-0 items-center justify-center bg-amber-500/12 text-amber-700 dark:text-amber-400 ${boxClass}`}>
          <Presentation className={iconClass} />
        </div>
      );
    case 'code':
      return (
        <div className={`flex shrink-0 items-center justify-center bg-orbit-lavender text-orbit-purple ${boxClass}`}>
          <Code2 className={iconClass} />
        </div>
      );
    case 'mail':
      return (
        <div className={`flex shrink-0 items-center justify-center bg-orbit-blue-soft text-orbit-blue-text ${boxClass}`}>
          <Mail className={iconClass} />
        </div>
      );
    case 'document':
    default:
      return (
        <div className={`flex shrink-0 items-center justify-center bg-orbit-slate-soft text-orbit-ink-secondary ${boxClass}`}>
          <FileText className={iconClass} />
        </div>
      );
  }
}
