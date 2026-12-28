import {
  IconAbc,
  IconAdjustmentsHorizontal,
  IconAppWindow,
  IconArrowBackUp,
  IconAspectRatio,
  IconBackground,
  IconBinary,
  IconBinaryTree2,
  IconBlendMode,
  IconBook2,
  IconBraces,
  IconBrush,
  IconCalculator,
  IconCalendarTime,
  IconCertificate,
  IconCertificate2,
  IconChartHistogram,
  IconClock,
  IconClockCode,
  IconCodeDots,
  IconColorPicker,
  IconColumns,
  IconContrast,
  IconCrop,
  IconCut,
  IconDeviceDesktopAnalytics,
  IconEyeOff,
  IconEyeSearch,
  IconFileCode,
  IconFileExport,
  IconFileInfo,
  IconFilePlus,
  IconFiles,
  IconFileSpreadsheet,
  IconFileText,
  IconFileTypePdf,
  IconFileTypography,
  IconFileZip,
  IconGauge,
  IconGif,
  IconGitCompare,
  IconHash,
  IconHomeDollar,
  IconHourglassHigh,
  IconKey,
  IconKeyframes,
  IconLayersIntersect,
  IconLayoutCollage,
  IconLayoutColumns,
  IconLayoutGrid,
  IconLetterCase,
  IconLink,
  IconListNumbers,
  IconLockAccess,
  IconLockOpen,
  IconLockSquare,
  IconMarkdown,
  IconMinimize,
  IconMovie,
  IconMusic,
  IconNetwork,
  IconPackageExport,
  IconPackageImport,
  IconPalette,
  IconPassword,
  IconPasswordFingerprint,
  IconPhotoDown,
  IconPhotoEdit,
  IconPhotoPlus,
  IconPhotoScan,
  IconPhotoSensor2,
  IconPilcrow,
  IconPresentation,
  IconQrcode,
  IconQuote,
  IconReceipt2,
  IconRegex,
  IconRepeat,
  IconReplace,
  IconRotateClockwise2,
  IconRubberStamp,
  IconRulerMeasure,
  IconScan,
  IconScissors,
  IconShieldCheck,
  IconShieldLock,
  IconSignature,
  IconSortAscendingLetters,
  IconSparkles,
  IconTable,
  IconTableExport,
  IconTableOptions,
  IconTextScan2,
  IconTrendingUp,
  IconTypography,
  IconVectorBezier2,
  IconWaveSine,
  IconWorld,
  IconWorldSearch,
  type Icon,
} from '@tabler/icons-react';

export const TOOL_ICON_MAP = {
  hash: IconHash,
  'password-fingerprint': IconPasswordFingerprint,
  password: IconPassword,
  certificate: IconCertificate,
  binary: IconBinary,
  'shield-lock': IconShieldLock,
  key: IconKey,
  braces: IconBraces,
  typography: IconTypography,
  'letter-case': IconLetterCase,
  'git-compare': IconGitCompare,
  regex: IconRegex,
  'clock-code': IconClockCode,
  'sort-lines': IconSortAscendingLetters,
  replace: IconReplace,
  link: IconLink,
  abc: IconAbc,
  pilcrow: IconPilcrow,
  table: IconTable,
  calculator: IconCalculator,
  'trending-up': IconTrendingUp,
  'chart-histogram': IconChartHistogram,
  'lock-access': IconLockAccess,
  network: IconNetwork,
  'device-analytics': IconDeviceDesktopAnalytics,
  qrcode: IconQrcode,
  scan: IconScan,
  ruler: IconRulerMeasure,
  'calendar-time': IconCalendarTime,
  clock: IconClock,
  world: IconWorld,
  receipt: IconReceipt2,
  hourglass: IconHourglassHigh,
  contrast: IconContrast,
  aspect: IconAspectRatio,
  palette: IconPalette,
  'color-picker': IconColorPicker,
  'app-window': IconAppWindow,
  vector: IconVectorBezier2,
  'table-export': IconTableExport,
  book: IconBook2,
  quote: IconQuote,
  'file-export': IconFileExport,
  'photo-edit': IconPhotoEdit,
  brush: IconBrush,
  'eye-off': IconEyeOff,
  'file-info': IconFileInfo,
  'text-scan': IconTextScan2,
  background: IconBackground,
  keyframes: IconKeyframes,
  'arrow-back': IconArrowBackUp,
  gauge: IconGauge,
  gif: IconGif,
  sparkles: IconSparkles,
  repeat: IconRepeat,
  'layout-grid': IconLayoutGrid,
  'photo-plus': IconPhotoPlus,
  'file-pdf': IconFileTypePdf,
  files: IconFiles,
  cut: IconCut,
  rotate: IconRotateClockwise2,
  minimize: IconMinimize,
  stamp: IconRubberStamp,
  'photo-down': IconPhotoDown,
  'file-plus': IconFilePlus,
  'lock-open': IconLockOpen,
  signature: IconSignature,
  'package-export': IconPackageExport,
  'package-import': IconPackageImport,
  'file-zip': IconFileZip,
  movie: IconMovie,
  crop: IconCrop,
  scissors: IconScissors,
  music: IconMusic,
  'layout-columns': IconLayoutColumns,
  'file-typography': IconFileTypography,
  'shield-check': IconShieldCheck,
  'eye-search': IconEyeSearch,
  'code-dots': IconCodeDots,
  markdown: IconMarkdown,
  'table-options': IconTableOptions,
  'world-search': IconWorldSearch,
  'home-dollar': IconHomeDollar,
  'photo-sensor': IconPhotoSensor2,
  adjustments: IconAdjustmentsHorizontal,
  'wave-sine': IconWaveSine,
  'photo-scan': IconPhotoScan,
  'file-code': IconFileCode,
  'layers-intersect': IconLayersIntersect,
  'lock-square': IconLockSquare,
  'list-numbers': IconListNumbers,
  columns: IconColumns,
  'layout-collage': IconLayoutCollage,
  'blend-mode': IconBlendMode,
  'certificate-2': IconCertificate2,
  'binary-tree': IconBinaryTree2,
  'file-text': IconFileText,
  'file-spreadsheet': IconFileSpreadsheet,
  presentation: IconPresentation,
} satisfies Record<string, Icon>;

export type ToolIconName = keyof typeof TOOL_ICON_MAP;

import type { ToolCategory } from '../../registry/tools';
import { CATEGORY_COLORS } from '../../registry/tools';

interface ToolIconProps {
  name: ToolIconName;
  category?: ToolCategory;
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

export function ToolIcon({
  name,
  category,
  size = 'md',
  badge = false,
  className = '',
}: ToolIconProps) {
  const IconComponent = TOOL_ICON_MAP[name];
  const px = ICON_SIZES[size];
  const catColors = category ? CATEGORY_COLORS[category] : null;

  if (!badge) {
    return (
      <IconComponent
        size={px}
        stroke={1.75}
        aria-hidden="true"
        style={catColors ? { color: catColors.color } : undefined}
        className={`shrink-0 ${catColors ? '' : 'text-accent'} ${className}`}
      />
    );
  }

  return (
    <span
      aria-hidden="true"
      style={
        catColors
          ? {
              color: catColors.color,
              backgroundColor: catColors.soft,
              borderColor: catColors.border,
            }
          : undefined
      }
      className={`inline-flex shrink-0 items-center justify-center border ${
        catColors ? '' : 'border-border-default bg-surface-subtle text-accent'
      } ${BADGE_SIZES[size]} ${className}`}
    >
      <IconComponent size={px} stroke={1.75} />
    </span>
  );
}
