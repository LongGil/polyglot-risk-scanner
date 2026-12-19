import React, { useState } from 'react';
import { X } from 'lucide-react';

const STORAGE_KEY = 'gw-top-banner-dismissed';

const STEAM_URL =
  'https://store.steampowered.com/app/4615990/GilongWorld/' +
  '?utm_source=polyglot-risk-scanner&utm_medium=top_banner&utm_campaign=steam_wishlist';

const isDismissed = () => {
  try {
    return localStorage.getItem(STORAGE_KEY) === '1';
  } catch {
    return false;
  }
};

const TopBanner: React.FC = () => {
  const [visible, setVisible] = useState(() => !isDismissed());

  if (!visible) return null;

  const dismiss = () => {
    setVisible(false);
    try {
      localStorage.setItem(STORAGE_KEY, '1');
    } catch {
      // Storage unavailable (private mode): hide for this session only.
    }
  };

  return (
    <div
      role="region"
      aria-label="GilongWorld promotion"
      className="relative border-b border-accent-500/20 bg-gradient-to-r from-slate-950 via-[#06202a] to-slate-950"
    >
      <div className="max-w-7xl mx-auto pl-3 pr-10 sm:px-12 py-1.5 flex items-center justify-center gap-2 sm:gap-3 text-xs sm:text-sm">
        <span className="flex-shrink-0 px-2 py-0.5 rounded-full border border-amber-500/40 bg-amber-500/10 text-amber-400 text-[10px] sm:text-xs font-bold tracking-wider">
          ★ STEAM
        </span>
        <span className="hidden md:inline text-slate-200 truncate">
          GilongWorld — Our homegrown Sci-Fi Action RPG is coming to Steam. Wishlist it now!
        </span>
        <a
          href={STEAM_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="flex-shrink-0 inline-flex items-center gap-1.5 px-3 py-1 rounded-full border border-accent-400/40 bg-gradient-to-br from-[#07222b] via-[#0f4c5c] to-accent-500 text-white font-semibold hover:brightness-125 transition"
        >
          <svg className="w-3.5 h-3.5" fill="currentColor" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
            <path d="M.329 10.333A8.01 8.01 0 0 0 7.99 16C12.414 16 16 12.418 16 8s-3.586-8-8.009-8A8.006 8.006 0 0 0 0 7.468l.003.006 4.304 1.769A2.2 2.2 0 0 1 5.62 8.88l1.96-2.844-.001-.04a3.046 3.046 0 0 1 3.042-3.043 3.046 3.046 0 0 1 3.042 3.043 3.047 3.047 0 0 1-3.111 3.044l-2.804 2a2.223 2.223 0 0 1-3.075 2.11 2.22 2.22 0 0 1-1.312-1.568L.33 10.333Z" />
            <path d="M4.868 12.683a1.715 1.715 0 0 0 1.318-3.165 1.7 1.7 0 0 0-1.263-.02l1.023.424a1.261 1.261 0 1 1-.97 2.33l-.99-.41a1.7 1.7 0 0 0 .882.84Zm3.726-6.687a2.03 2.03 0 0 0 2.027 2.029 2.03 2.03 0 0 0 2.027-2.029 2.03 2.03 0 0 0-2.027-2.027 2.03 2.03 0 0 0-2.027 2.027m2.03-1.527a1.524 1.524 0 1 1-.002 3.048 1.524 1.524 0 0 1 .002-3.048" />
          </svg>
          <span className="sm:hidden">Wishlist on Steam →</span>
          <span className="hidden sm:inline">Wishlist GilongWorld on Steam →</span>
        </a>
      </div>
      <button
        type="button"
        onClick={dismiss}
        aria-label="Close banner"
        className="absolute right-2 sm:right-4 top-1/2 -translate-y-1/2 p-1 rounded text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  );
};

export default TopBanner;
