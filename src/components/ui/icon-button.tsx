import { Button, type ButtonProps } from "./button";

export type IconButtonProps = ButtonProps & { label: string };

export function IconButton({ label, variant = "ghost", className = "", ...props }: IconButtonProps) {
  return (
    <Button
      title={label}
      {...props}
      aria-label={label}
      variant={variant}
      className={`aspect-square px-0! [&_svg]:size-[18px] ${className}`}
    />
  );
}
