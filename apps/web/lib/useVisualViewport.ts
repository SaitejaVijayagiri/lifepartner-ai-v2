'use client';

import { useState, useEffect, useRef } from 'react';

export interface VisualViewportState {
    /** True if current window width is less than 768px (standard mobile breakpoint) */
    isMobile: boolean;
    /** True if virtual keyboard is detected as active on the screen */
    isKeyboardOpen: boolean;
    /** Exact visible height in pixels from window.visualViewport, or 0 on desktop/SSR */
    viewportHeight: number;
    /** Offset from top of layout viewport to visual viewport (iOS scroll shift) */
    viewportTop: number;
    /** Approximate height occupied by the virtual keyboard in pixels */
    keyboardHeight: number;
}

/**
 * Custom hook to track window.visualViewport on mobile devices.
 * Accurately detects virtual keyboard open/close transitions across ALL mobile devices:
 * - iOS Safari (where layout viewport stays fixed but visualViewport shrinks & shifts)
 * - Android Chrome / WebView / Firefox (where window.innerHeight shrinks with the keyboard)
 * - PWA & Fullscreen WebViews
 * Ensures mobile chat inputs and typed text are NEVER hidden under the virtual keyboard.
 */
export function useVisualViewport(): VisualViewportState {
    const [state, setState] = useState<VisualViewportState>({
        isMobile: false,
        isKeyboardOpen: false,
        viewportHeight: 0,
        viewportTop: 0,
        keyboardHeight: 0,
    });

    const baseHeightRef = useRef<number>(0);

    useEffect(() => {
        if (typeof window === 'undefined') return;

        const checkInputActive = () => {
            const activeEl = document.activeElement;
            if (!activeEl) return false;
            const tag = activeEl.tagName.toUpperCase();
            return tag === 'INPUT' || tag === 'TEXTAREA' || (activeEl as HTMLElement).isContentEditable;
        };

        const updateViewport = () => {
            const isCoarsePointer = typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
            const isTouchDevice = isCoarsePointer || (navigator.maxTouchPoints || 0) > 0;
            const isMobileScreen = window.innerWidth < 768 || (isTouchDevice && (window.innerWidth <= 1024 || window.innerHeight <= 600));
            const vv = window.visualViewport;
            const isInputActive = checkInputActive();

            if (isMobileScreen) {
                const rawVvHeight = vv ? Math.round(vv.height) : window.innerHeight;
                const currentTop = vv ? Math.max(0, Math.round(vv.offsetTop || 0)) : 0;
                // When keyboard is closed (no input focused and no native/VirtualKeyboard IME), track closed viewport height
                const vkHeight = typeof (navigator as any)?.virtualKeyboard?.boundingRect?.height === 'number'
                    ? Math.round((navigator as any).virtualKeyboard.boundingRect.height)
                    : 0;
                const nativeIme = Math.max(Number((window as any).__NATIVE_IME_HEIGHT__ || 0), vkHeight);
                const nativeAvailableHeight = Number((window as any).__NATIVE_AVAILABLE_HEIGHT__ || 0);

                if (!isInputActive && nativeIme === 0) {
                    if (rawVvHeight > 320) {
                        baseHeightRef.current = Math.max(rawVvHeight, window.innerHeight);
                    }
                } else if (baseHeightRef.current === 0) {
                    baseHeightRef.current = Math.max(window.screen.height, window.innerHeight);
                }

                // Enforce upper bound using closed baseline minus reported native IME, and native WebView height if provided
                let currentHeight = rawVvHeight;
                if (nativeIme > 40) {
                    const effectiveBase = baseHeightRef.current > 0 ? baseHeightRef.current : Math.max(rawVvHeight, window.innerHeight);
                    if (effectiveBase > nativeIme + 160) {
                        currentHeight = Math.min(currentHeight, effectiveBase - nativeIme);
                    }
                }
                if (nativeAvailableHeight > 180) {
                    currentHeight = Math.min(currentHeight, nativeAvailableHeight);
                }
                currentHeight = Math.max(200, currentHeight);

                // 1. iOS Safari: window.innerHeight stays constant while vv.height drops
                const iosDiff = window.innerHeight - currentHeight;
                // 2. Android: window.innerHeight drops with vv.height, so we compare against calibrated baseline
                const androidDiff = baseHeightRef.current > 0 ? baseHeightRef.current - currentHeight : 0;

                const heightDiff = Math.max(iosDiff, androidDiff, nativeIme);
                // Virtual keyboard is considered open if viewport shrunk by > 100px, native IME > 60px, or input is focused with > 45px reduction
                const keyboardVisible = heightDiff > 100 || nativeIme > 60 || (isInputActive && heightDiff > 45);

                setState({
                    isMobile: true,
                    isKeyboardOpen: keyboardVisible,
                    viewportHeight: currentHeight,
                    viewportTop: currentTop,
                    keyboardHeight: keyboardVisible ? Math.max(0, heightDiff) : 0,
                });
            } else {
                setState({
                    isMobile: false,
                    isKeyboardOpen: false,
                    viewportHeight: 0,
                    viewportTop: 0,
                    keyboardHeight: 0,
                });
            }
        };

        updateViewport();

        const vv = window.visualViewport;
        if (vv) {
            vv.addEventListener('resize', updateViewport);
            vv.addEventListener('scroll', updateViewport);
        }
        window.addEventListener('resize', updateViewport);
        window.addEventListener('nativeKeyboardChange', updateViewport);
        const vk = (navigator as any)?.virtualKeyboard;
        if (vk && typeof vk.addEventListener === 'function') {
            vk.addEventListener('geometrychange', updateViewport);
        }

        const handleOrientationChange = () => {
            baseHeightRef.current = 0;
            setTimeout(updateViewport, 150);
            setTimeout(updateViewport, 400);
        };
        window.addEventListener('orientationchange', handleOrientationChange);

        const handleFocusIn = () => {
            setTimeout(updateViewport, 50);
            setTimeout(updateViewport, 150);
            setTimeout(updateViewport, 300);
            setTimeout(updateViewport, 480);
        };
        const handleFocusOut = () => {
            setTimeout(updateViewport, 100);
            setTimeout(updateViewport, 300);
            setTimeout(updateViewport, 480);
        };
        window.addEventListener('focusin', handleFocusIn);
        window.addEventListener('focusout', handleFocusOut);

        return () => {
            if (vv) {
                vv.removeEventListener('resize', updateViewport);
                vv.removeEventListener('scroll', updateViewport);
            }
            window.removeEventListener('resize', updateViewport);
            window.removeEventListener('nativeKeyboardChange', updateViewport);
            if (vk && typeof vk.removeEventListener === 'function') {
                vk.removeEventListener('geometrychange', updateViewport);
            }
            window.removeEventListener('orientationchange', handleOrientationChange);
            window.removeEventListener('focusin', handleFocusIn);
            window.removeEventListener('focusout', handleFocusOut);
        };
    }, []);

    return state;
}
