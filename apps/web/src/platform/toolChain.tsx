import { createContext, useContext, type ReactNode } from 'react';

export interface ToolChainRouteState {
  ogunToolChain?: boolean;
  fromPath?: string;
  fromToolId?: string;
  fromToolName?: string;
}

export interface ChainStackEntry {
  key: string;
  toolId: string;
  pathname: string;
  toolName: string;
  scrollY: number;
}

export interface ToolChainBackTarget {
  toolId: string;
  toolName: string;
  pathname: string;
}

export const MAX_CHAIN_DEPTH = 6;

export function normalizeToolPathname(pathname: string): string {
  if (!pathname || pathname === '/') return '/';
  const trimmed = pathname.replace(/\/+$/, '');
  return trimmed || '/';
}

export function isToolChainRouteState(state: unknown): state is ToolChainRouteState {
  return typeof state === 'object' && state !== null && 'ogunToolChain' in state;
}

/**
 * Pure stack transition for chained tool navigation:
 * - Leaving tool routes clears the stack.
 * - Navigating back to a key already in the stack pops child tools, keeping ancestor state alive.
 * - Navigating forward with `state.ogunToolChain === true` pushes onto the stack (capped at MAX_CHAIN_DEPTH).
 * - Any other navigation replaces the stack with the newly visited tool.
 */
export function computeNextChainStack(
  prevStack: ChainStackEntry[],
  location: { key: string; pathname: string; state: unknown },
  matchedTool: { id: string; name: string } | null,
  currentScrollY = 0,
): ChainStackEntry[] {
  if (!matchedTool) {
    return [];
  }

  const existingIdx = prevStack.findIndex((entry) => entry.key === location.key);
  if (existingIdx !== -1) {
    return prevStack.slice(0, existingIdx + 1);
  }

  if (isToolChainRouteState(location.state) && location.state.ogunToolChain && prevStack.length > 0) {
    const updatedPrev = prevStack.map((entry, idx) =>
      idx === prevStack.length - 1 ? { ...entry, scrollY: currentScrollY } : entry,
    );
    const next: ChainStackEntry[] = [
      ...updatedPrev,
      {
        key: location.key,
        toolId: matchedTool.id,
        pathname: location.pathname,
        toolName: matchedTool.name,
        scrollY: 0,
      },
    ];
    return next.length > MAX_CHAIN_DEPTH ? next.slice(next.length - MAX_CHAIN_DEPTH) : next;
  }

  return [
    {
      key: location.key,
      toolId: matchedTool.id,
      pathname: location.pathname,
      toolName: matchedTool.name,
      scrollY: 0,
    },
  ];
}

const ToolChainBackContext = createContext<ToolChainBackTarget | null>(null);
const ToolActiveContext = createContext<boolean>(true);

export function ToolChainProvider({
  backTarget,
  children,
}: {
  backTarget: ToolChainBackTarget | null;
  children: ReactNode;
}) {
  return (
    <ToolChainBackContext.Provider value={backTarget}>
      {children}
    </ToolChainBackContext.Provider>
  );
}

export function useToolChainBackTarget(): ToolChainBackTarget | null {
  return useContext(ToolChainBackContext);
}

export function ToolActiveProvider({
  active,
  children,
}: {
  active: boolean;
  children: ReactNode;
}) {
  return <ToolActiveContext.Provider value={active}>{children}</ToolActiveContext.Provider>;
}

export function useIsToolActive(): boolean {
  return useContext(ToolActiveContext);
}
