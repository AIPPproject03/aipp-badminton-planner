import appLogo from '../../icon.png';

interface BrandMarkProps {
  size?: number;
  className?: string;
}

export function BrandMark({ size = 32, className = '' }: BrandMarkProps) {
  return (
    <img
      src={appLogo}
      alt="AIPP Badminton Planner"
      width={size}
      height={size}
      style={{ width: size, height: size }}
      className={`object-contain rounded-md select-none ${className}`}
      draggable={false}
    />
  );
}
