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

        const pendingTimers: ReturnType<typeof setTimeout>[] = [];
        const scheduleUpdate = (delay: number) => {
            const id = setTimeout(() => {
                const idx = pendingTimers.indexOf(id);
                if (idx !== -1) pendingTimers.splice(idx, 1);
                updateViewport();
            }, delay);
            pendingTimers.push(id);
        };

        const updateViewport = () => {
            const isCoarsePointer = typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
            const isTouchDevice = isCoarsePointer || (navigator.maxTouchPoints || 0) > 0;
            const isMobileScreen = window.innerWidth < 768 || (isTouchDevice && (window.innerWidth < 1024 || window.innerHeight <= 600));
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
                        baseHeightRef.current = Math.max(rawVvHeight, window.innerHeight, nativeAvailableHeight);
                    }
                } else if (nativeIme === 0 && rawVvHeight > baseHeightRef.current) {
                    baseHeightRef.current = rawVvHeight;
                } else if (baseHeightRef.current === 0) {
                    baseHeightRef.current = Math.max(rawVvHeight, window.innerHeight, nativeAvailableHeight);
                }

                // Compute visible height cleanly without double-subtracting Android WebView padding:
                // - When native MainActivity provides __NATIVE_AVAILABLE_HEIGHT__, trust it as the upper bound
                //   (since MainActivity already shrinks the WebView via imeInsets padding).
                // - Only subtract nativeIme from baseline when nativeAvailableHeight is unavailable
                //   AND the viewport has NOT already resized.
                let currentHeight = rawVvHeight;
                if (nativeAvailableHeight > 180) {
                    currentHeight = Math.min(currentHeight, nativeAvailableHeight);
                } else if (nativeIme > 40) {
                    const effectiveBase = baseHeightRef.current > 0 ? baseHeightRef.current : Math.max(rawVvHeight, window.innerHeight);
                    const viewportAlreadyShrank = effectiveBase - rawVvHeight > nativeIme * 0.5;
                    if (!viewportAlreadyShrank && effectiveBase > nativeIme + 160) {
                        currentHeight = Math.min(currentHeight, effectiveBase - nativeIme);
                    }
                }
                currentHeight = Math.max(200, currentHeight);

                // 1. iOS Safari: window.innerHeight stays constant while vv.height drops
                const iosDiff = window.innerHeight - currentHeight;
                // 2. Android: window.innerHeight drops with vv.height, so we compare against calibrated baseline
                const androidDiff = baseHeightRef.current > 0 ? baseHeightRef.current - currentHeight : 0;
                // 3. Native insets height delta (handles banner hide/show accurately)
                const nativeDiff = (nativeAvailableHeight > 180 && baseHeightRef.current > nativeAvailableHeight)
                    ? baseHeightRef.current - nativeAvailableHeight
                    : 0;

                const heightDiff = Math.max(iosDiff, androidDiff, nativeIme, nativeDiff);
                // Virtual keyboard is considered open if viewport shrunk by > 100px, native IME > 60px, or input is focused with > 45px reduction
                const keyboardVisible = heightDiff > 100 || nativeIme > 60 || (isInputActive && heightDiff > 45);
                const nextKeyboardHeight = keyboardVisible ? Math.max(0, heightDiff) : 0;

                setState((prev) => {
                    if (
                        prev.isMobile === true &&
                        prev.isKeyboardOpen === keyboardVisible &&
                        prev.viewportHeight === currentHeight &&
                        prev.viewportTop === currentTop &&
                        prev.keyboardHeight === nextKeyboardHeight
                    ) {
                        return prev;
                    }
                    return {
                        isMobile: true,
                        isKeyboardOpen: keyboardVisible,
                        viewportHeight: currentHeight,
                        viewportTop: currentTop,
                        keyboardHeight: nextKeyboardHeight,
                    };
                });
            } else {
                setState((prev) => {
                    if (
                        !prev.isMobile &&
                        !prev.isKeyboardOpen &&
                        prev.viewportHeight === 0 &&
                        prev.viewportTop === 0 &&
                        prev.keyboardHeight === 0
                    ) {
                        return prev;
                    }
                    return {
                        isMobile: false,
                        isKeyboardOpen: false,
                        viewportHeight: 0,
                        viewportTop: 0,
                        keyboardHeight: 0,
                    };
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
            scheduleUpdate(150);
            scheduleUpdate(400);
        };
        window.addEventListener('orientationchange', handleOrientationChange);

        const handleFocusIn = () => {
            scheduleUpdate(50);
            scheduleUpdate(150);
            scheduleUpdate(300);
            scheduleUpdate(480);
        };
        const handleFocusOut = () => {
            scheduleUpdate(100);
            scheduleUpdate(300);
            scheduleUpdate(480);
        };
        window.addEventListener('focusin', handleFocusIn);
        window.addEventListener('focusout', handleFocusOut);

        return () => {
            pendingTimers.forEach(clearTimeout);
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
