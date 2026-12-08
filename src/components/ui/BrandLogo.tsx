import { cn } from '@/utils/cn';

interface BrandLogoProps {
  size?: 'sm' | 'md' | 'lg';
  showSubtitle?: boolean;
  logoUrl?: string | null;
  storeName?: string;
  className?: string;
}

export function BrandLogo({
  size = 'md',
  showSubtitle = false,
  logoUrl,
  storeName,
  className,
}: BrandLogoProps) {
  const isCustomName = storeName && storeName.trim().toUpperCase() !== 'PL DETAILING';

  return (
    <div className={cn('inline-flex items-center gap-2.5 select-none', className)}>
      {logoUrl && (
        <img
          src={logoUrl}
          alt={storeName || 'PL DETAILING'}
          className={cn(
            'rounded-xl object-contain bg-white/10 p-0.5 shrink-0',
            size === 'sm' && 'h-7 w-7',
            size === 'md' && 'h-9 w-9',
            size === 'lg' && 'h-12 w-12'
          )}
        />
      )}
      <div className="leading-none">
        {isCustomName ? (
          <div
            className={cn(
              'font-black italic tracking-tight text-white',
              size === 'sm' && 'text-base',
              size === 'md' && 'text-xl',
              size === 'lg' && 'text-2xl sm:text-3xl'
            )}
          >
            {storeName}
          </div>
        ) : (
          <div
            className={cn(
              'flex items-baseline gap-1 font-black italic tracking-tight',
              size === 'sm' && 'text-base',
              size === 'md' && 'text-xl',
              size === 'lg' && 'text-3xl sm:text-4xl'
            )}
          >
            <span className="bg-gradient-to-r from-[#159BFF] to-[#0878F9] bg-clip-text text-transparent drop-shadow-[0_1px_10px_rgba(21,155,255,0.45)]">
              PL
            </span>
            <span className="text-white tracking-wide">DETAILING</span>
          </div>
        )}
        {showSubtitle && (
          <p
            className={cn(
              'mt-1 font-semibold tracking-[0.14em] text-blue-200/80 uppercase',
              size === 'sm' && 'text-[9px]',
              size === 'md' && 'text-[10px]',
              size === 'lg' && 'text-xs'
            )}
          >
            Quản lý dịch vụ chăm sóc xe
          </p>
        )}
      </div>
    </div>
  );
}
