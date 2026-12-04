import * as React from 'react';
import { cn } from '../../lib/utils';

export type TextareaProps = React.TextareaHTMLAttributes<HTMLTextAreaElement>;

const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ className, ...props }, ref) => {
    return (
      <textarea
        className={cn(
          'flex min-h-[110px] w-full rounded-lg border border-[#D6CFC3] bg-white px-3.5 py-2.5 text-sm text-[#1C1917] placeholder:text-[#78716C] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#065F46] focus-visible:border-[#065F46] disabled:cursor-not-allowed disabled:opacity-50 transition-colors dark:border-[#273831] dark:bg-[#0E1512] dark:text-[#F5F2EB] dark:placeholder:text-[#8E9B95]',
          className
        )}
        ref={ref}
        {...props}
      />
    );
  }
);
Textarea.displayName = 'Textarea';

export { Textarea };
