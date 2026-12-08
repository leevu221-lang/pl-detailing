import {
  Car,
  Droplets,
  Layers,
  ShieldCheck,
  Sparkles,
  SprayCan,
  Wrench,
} from 'lucide-react';
import { cn } from '@/utils/cn';

interface CategoryIconProps {
  iconKey?: string | null;
  className?: string;
}

export function CategoryIcon({ iconKey, className }: CategoryIconProps) {
  const iconClass = cn('h-5 w-5', className);

  switch (iconKey) {
    case 'wash':
      return <Droplets className={iconClass} />;
    case 'care':
      return <ShieldCheck className={iconClass} />;
    case 'clean':
      return <SprayCan className={iconClass} />;
    case 'combo':
      return <Layers className={iconClass} />;
    case 'car':
      return <Car className={iconClass} />;
    case 'wrench':
      return <Wrench className={iconClass} />;
    default:
      return <Sparkles className={iconClass} />;
  }
}

export const CATEGORY_ICON_OPTIONS = [
  { key: 'wash', label: 'Giọt nước (Gói rửa)' },
  { key: 'care', label: 'Khiên bảo vệ (Gói dưỡng)' },
  { key: 'clean', label: 'Bình xịt (Vệ sinh thêm)' },
  { key: 'combo', label: 'Lớp xếp (Combo)' },
  { key: 'car', label: 'Xe hơi' },
  { key: 'wrench', label: 'Kỹ thuật / Bảo dưỡng' },
  { key: 'sparkles', label: 'Chăm sóc đặc biệt' },
] as const;
