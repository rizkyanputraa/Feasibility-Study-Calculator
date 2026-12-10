import React from 'react';

interface IOSSwitchProps {
  id?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  description?: string;
  labelSuffix?: React.ReactNode;
}

export const IOSSwitch: React.FC<IOSSwitchProps> = ({
  id,
  checked,
  onChange,
  label,
  description,
  labelSuffix,
}) => {
  return (
    <div className="flex items-center justify-between gap-4 min-h-[44px]">
      <div className="min-w-0 flex-1">
        <label
          htmlFor={id}
          className="flex items-center text-sm font-medium text-slate-900 dark:text-slate-100 cursor-pointer"
        >
          <span>{label}</span>
          {labelSuffix}
        </label>
        {description && (
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
            {description}
          </p>
        )}
      </div>

      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative inline-flex h-[30px] w-[50px] shrink-0 cursor-pointer items-center rounded-full p-0.5 transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007AFF] focus-visible:ring-offset-2 dark:focus-visible:ring-offset-[#1C1C1E] ${
          checked ? 'bg-[#34C759]' : 'bg-[#E5E5EA] dark:bg-[#3A3A3C]'
        }`}
      >
        <span className="sr-only">{label}</span>
        <span
          aria-hidden="true"
          className={`pointer-events-none inline-block h-[26px] w-[26px] rounded-full bg-white shadow-[0_2px_4px_rgba(0,0,0,0.22)] transition-transform duration-200 ease-out ${
            checked ? 'translate-x-[20px]' : 'translate-x-0'
          }`}
        />
      </button>
    </div>
  );
};
