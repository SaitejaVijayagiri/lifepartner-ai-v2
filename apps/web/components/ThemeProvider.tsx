'use client';

import * as React from 'react';
import { ThemeProvider as NextThemesProvider, type ThemeProviderProps } from 'next-themes';

type AppThemeProviderProps = ThemeProviderProps & {
    children: React.ReactNode;
};

const SafeNextThemesProvider = NextThemesProvider as React.ComponentType<AppThemeProviderProps>;

export function ThemeProvider({ children, ...props }: AppThemeProviderProps) {
    return <SafeNextThemesProvider {...props}>{children}</SafeNextThemesProvider>;
}
