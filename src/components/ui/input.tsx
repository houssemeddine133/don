import * as React from 'react';
import { cn } from '../../lib/utils';

export type InputProps = React.InputHTMLAttributes<HTMLInputElement>;

const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, type, ...props }, ref) => {
    return (
      <input
        type={type}
        className={cn(
          'flex h-11 w-full rounded-lg border border-[#DCE5DF] bg-white px-3.5 py-2 text-sm text-[#202A25] placeholder:text-[#6B7A72] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#176B45] focus-visible:border-[#176B45] disabled:cursor-not-allowed disabled:opacity-50 transition-colors dark:border-[#25382F] dark:bg-[#0D1411] dark:text-[#F2F6F3] dark:placeholder:text-[#8CA095]',
          className
        )}
        ref={ref}
        {...props}
      />
    );
  }
);
Input.displayName = 'Input';

export { Input };
