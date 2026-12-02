"use client";

import { useSyncExternalStore } from "react";

let activeWorkspaces = 0;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((fn) => fn());
}

/**
 * Registers a mounted board Workspace so mobile chrome (global MobileHeader and bottom
 * Navigation Bar) hands off cleanly to the Workspace's own M3 Top App Bar, and restores
 * immediately on unmount or React Activity hide.
 */
export function registerWorkspace(): () => void {
  activeWorkspaces += 1;
  emit();
  return () => {
    activeWorkspaces = Math.max(0, activeWorkspaces - 1);
    emit();
  };
}

function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export function useHasWorkspace(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => activeWorkspaces > 0,
    () => false,
  );
}
