import * as React from 'react';
import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '../../lib/utils';

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg text-sm font-semibold transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#176B45] focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 cursor-pointer shrink-0',
  {
    variants: {
      variant: {
        default: 'bg-[#176B45] text-white hover:bg-[#125637] shadow-xs',
        secondary:
          'bg-[#E8F5ED] text-[#176B45] border border-[#BFE2CC] hover:bg-[#D7EEDF] dark:bg-[#132C20] dark:text-[#7CD9AC] dark:border-[#24523B] dark:hover:bg-[#1A3B2B]',
        accent:
          'bg-[#D9A441] text-[#202A25] hover:bg-[#C69232] shadow-xs font-semibold',
        outline:
          'border border-[#DCE5DF] bg-white text-[#202A25] hover:bg-[#EFF4F1] dark:border-[#25382F] dark:bg-[#131E19] dark:text-[#F2F6F3] dark:hover:bg-[#1B2923]',
        ghost:
          'text-[#202A25] hover:bg-[#EFF4F1] dark:text-[#F2F6F3] dark:hover:bg-[#1B2923]',
        destructive: 'bg-[#991B1B] text-white hover:bg-[#7F1D1D]',
      },
      size: {
        default: 'h-11 px-5 py-2.5',
        sm: 'h-9 px-3.5 text-xs',
        lg: 'h-12 px-7 text-base',
        icon: 'h-10 w-10',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : 'button';
    return (
      <Comp
        className={cn(buttonVariants({ variant, size, className }))}
        ref={ref}
        {...props}
      />
    );
  }
);
Button.displayName = 'Button';

export { Button, buttonVariants };
