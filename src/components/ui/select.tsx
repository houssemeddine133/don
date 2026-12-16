import * as React from 'react';
import { cn } from '../../lib/utils';

export type SelectProps = React.SelectHTMLAttributes<HTMLSelectElement>;

const Select = React.forwardRef<HTMLSelectElement, SelectProps>(
  ({ className, children, ...props }, ref) => {
    return (
      <select
        ref={ref}
        className={cn(
          'flex h-11 w-full rounded-lg border border-[#DCE5DF] bg-white px-3.5 py-2 text-sm text-[#202A25] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#176B45] focus-visible:border-[#176B45] disabled:cursor-not-allowed disabled:opacity-50 transition-colors dark:border-[#25382F] dark:bg-[#0D1411] dark:text-[#F2F6F3]',
          className
        )}
        {...props}
      >
        {children}
      </select>
    );
  }
);
Select.displayName = 'Select';

export { Select };
