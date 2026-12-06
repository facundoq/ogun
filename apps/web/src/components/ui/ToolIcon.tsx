import {
  IconBackground,
  IconBinary,
  IconBook2,
  IconBraces,
  IconCalculator,
  IconCalendarTime,
  IconCertificate,
  IconClockCode,
  IconContrast,
  IconFileExport,
  IconFileTypePdf,
  IconFileZip,
  IconGauge,
  IconGif,
  IconGitCompare,
  IconHash,
  IconKey,
  IconKeyframes,
  IconLetterCase,
  IconListDetails,
  IconLockAccess,
  IconMovie,
  IconNetwork,
  IconPasswordFingerprint,
  IconPhotoEdit,
  IconQrcode,
  IconQuote,
  IconRegex,
  IconShieldLock,
  IconTableExport,
  IconTextScan2,
  type Icon,
} from '@tabler/icons-react';

export const TOOL_ICON_MAP = {
  hash: IconHash,
  'password-fingerprint': IconPasswordFingerprint,
  certificate: IconCertificate,
  binary: IconBinary,
  'shield-lock': IconShieldLock,
  key: IconKey,
  braces: IconBraces,
  'letter-case': IconLetterCase,
  'git-compare': IconGitCompare,
  regex: IconRegex,
  'clock-code': IconClockCode,
  'list-details': IconListDetails,
  calculator: IconCalculator,
  'calendar-time': IconCalendarTime,
  'lock-access': IconLockAccess,
  network: IconNetwork,
  contrast: IconContrast,
  qrcode: IconQrcode,
  'table-export': IconTableExport,
  book: IconBook2,
  quote: IconQuote,
  'file-export': IconFileExport,
  keyframes: IconKeyframes,
  gauge: IconGauge,
  gif: IconGif,
  'photo-edit': IconPhotoEdit,
  'file-pdf': IconFileTypePdf,
  'file-zip': IconFileZip,
  movie: IconMovie,
  'text-scan': IconTextScan2,
  background: IconBackground,
} satisfies Record<string, Icon>;

export type ToolIconName = keyof typeof TOOL_ICON_MAP;

interface ToolIconProps {
  name: ToolIconName;
  size?: 'sm' | 'md' | 'lg';
  badge?: boolean;
  className?: string;
}

const ICON_SIZES: Record<NonNullable<ToolIconProps['size']>, number> = {
  sm: 16,
  md: 20,
  lg: 22,
};

const BADGE_SIZES: Record<NonNullable<ToolIconProps['size']>, string> = {
  sm: 'h-7 w-7 rounded-lg',
  md: 'h-10 w-10 rounded-xl',
  lg: 'h-11 w-11 rounded-xl',
};

export function ToolIcon({ name, size = 'md', badge = false, className = '' }: ToolIconProps) {
  const IconComponent = TOOL_ICON_MAP[name];
  const px = ICON_SIZES[size];

  if (!badge) {
    return (
      <IconComponent
        size={px}
        stroke={1.75}
        aria-hidden="true"
        className={`shrink-0 text-accent ${className}`}
      />
    );
  }

  return (
    <span
      aria-hidden="true"
      className={`inline-flex shrink-0 items-center justify-center border border-border-default bg-surface-subtle text-accent ${BADGE_SIZES[size]} ${className}`}
    >
      <IconComponent size={px} stroke={1.75} />
    </span>
  );
}
