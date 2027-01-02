import * as React from "react";
import { cn } from "@/shared/utils";

export interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {}

const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ className, ...props }, ref) => {
    return (
      <textarea
        className={cn(
          "flex w-full rounded-md border border-cyan-800 bg-white/5 px-3 py-2 text-sm text-cyan-100 placeholder:text-cyan-600/50",
          "focus:outline-none focus:ring-2 focus:ring-cyan-500/50 focus:border-cyan-500",
          "disabled:cursor-not-allowed disabled:opacity-50",
          "transition-colors",
          "resize-none",
          className
        )}
        ref={ref}
        {...props}
      />
    );
  }
);
Textarea.displayName = "Textarea";

export { Textarea };