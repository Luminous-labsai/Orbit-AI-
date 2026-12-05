import React, { useId } from 'react';
import { Search } from 'lucide-react';
import { IntegrationItem, LibraryFile } from '../types/orbit';

export function OrbitLogo({ size = 26 }: { size?: number }) {
  const uid = useId();
  const tealId = `${uid}-teal-indigo`;
  const lavenderId = `${uid}-lavender`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 36 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className="shrink-0"
    >
      <defs>
        <linearGradient id={tealId} x1="4" y1="6" x2="32" y2="30" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#14B8A6" />
          <stop offset="55%" stopColor="#3B82F6" />
          <stop offset="100%" stopColor="#4F46E5" />
        </linearGradient>
        <linearGradient id={lavenderId} x1="30" y1="6" x2="6" y2="30" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#C4B5FD" />
          <stop offset="55%" stopColor="#8B5CF6" />
          <stop offset="100%" stopColor="#2DD4BF" />
        </linearGradient>
      </defs>
      <ellipse
        cx="18"
        cy="18"
        rx="14"
        ry="7.5"
        transform="rotate(-32 18 18)"
        stroke={`url(#${tealId})`}
        strokeWidth="3.2"
        strokeLinecap="round"
      />
      <ellipse
        cx="18"
        cy="18"
        rx="14"
        ry="7.5"
        transform="rotate(32 18 18)"
        stroke={`url(#${lavenderId})`}
        strokeWidth="3.2"
        strokeLinecap="round"
      />
      <circle cx="18" cy="18" r="3.4" fill="var(--orbit-ink)" />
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

export function LibraryFileBadge({ extension }: { extension: LibraryFile['extension'] }) {
  if (extension === 'XLSX') {
    return (
      <div
        aria-hidden="true"
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-[#16A34A] text-white shadow-xs"
      >
        <span className="text-[12px] font-bold tracking-tight">X</span>
      </div>
    );
  }
  if (extension === 'DOCX') {
    return (
      <div
        aria-hidden="true"
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-[#2563EB] text-white shadow-xs"
      >
        <span className="text-[12px] font-bold tracking-tight">W</span>
      </div>
    );
  }
  if (extension === 'PDF') {
    return (
      <div
        aria-hidden="true"
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-[#DC2626] text-white shadow-xs"
      >
        <span className="text-[10px] font-bold tracking-tight">PDF</span>
      </div>
    );
  }
  return (
    <div
      aria-hidden="true"
      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-[#475569] text-white shadow-xs"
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
