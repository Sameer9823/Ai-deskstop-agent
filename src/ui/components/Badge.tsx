import * as React from "react";
import { cn } from "@/shared/utils";

interface BadgeProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: "default" | "secondary" | "destructive" | "outline" | "success";
}

const Badge = React.forwardRef<HTMLDivElement, BadgeProps>(
  ({ className, variant = "default", ...props }, ref) => {
    const variants = {
      default: "bg-cyan-900 text-cyan-100 border-cyan-800",
      secondary: "bg-blue-900/50 text-blue-100 border-blue-800",
      destructive: "bg-red-900/50 text-red-100 border-red-800",
      outline: "bg-transparent text-cyan-400 border-cyan-800",
      success: "bg-green-900/50 text-green-100 border-green-800",
    };

    return (
      <div
        ref={ref}
        className={cn(
          "inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium border transition-colors",
          variants[variant],
          className
        )}
        {...props}
      />
    );
  }
);
Badge.displayName = "Badge";

export { Badge };