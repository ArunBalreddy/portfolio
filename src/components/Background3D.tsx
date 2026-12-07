"use client";

import dynamic from "next/dynamic";
import { Component, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { usePrefersReducedMotion } from "@/lib/hooks";
import { fireRequest } from "@/lib/requestBus";
import { GRAPH_NODES, type NodeScreenPosition } from "@/components/scene/ApiGraph";

const Scene3D = dynamic(() => import("@/components/scene/Scene3D").then((m) => m.Scene3D), {
  ssr: false,
});

type IdleWindow = Window & {
  requestIdleCallback?: (callback: () => void, opts?: { timeout: number }) => number;
  cancelIdleCallback?: (handle: number) => void;
};

function isWebGLAvailable(): boolean {
  try {
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("webgl2") || canvas.getContext("webgl");
    // Free the probe context right away so it doesn't count against the
    // browser's limit on live WebGL contexts.
    (context as WebGLRenderingContext | null)?.getExtension("WEBGL_lose_context")?.loseContext();
    return context !== null;
  } catch {
    return false;
  }
}

// The 3D scene is decoration. If it throws for any reason (context lost,
// driver bug, a WebGL check that passed but renderer creation that didn't),
// drop it silently instead of taking down the whole page with it.
class SceneErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    console.warn("Background 3D scene disabled:", error);
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}

export function Background3D() {
  const reducedMotion = usePrefersReducedMotion();
  const [ready, setReady] = useState(false);
  const labelRefs = useRef<Array<HTMLDivElement | null>>([]);
  const handleNodePositions = useCallback((positions: NodeScreenPosition[]) => {
    positions.forEach((p, i) => {
      const el = labelRefs.current[i];
      if (!el) return;
      if (!p.visible) {
        el.style.opacity = "0";
        return;
      }
      el.style.transform = `translate(-50%, -140%) translate(${p.x}px, ${p.y}px)`;
      el.style.opacity = "0.85";
    });
  }, []);

  useEffect(() => {
    if (reducedMotion) return;
    function handleClick(e: MouseEvent) {
      const target = (e.target as HTMLElement)?.closest("[data-cursor]");
      if (target) fireRequest();
    }
    document.addEventListener("click", handleClick);
    return () => document.removeEventListener("click", handleClick);
  }, [reducedMotion]);

  // Let the real page (text, nav, buttons) hydrate and become interactive
  // first; the WebGL scene is a visual enhancement, not critical content,
  // so it shouldn't compete with that for the main thread on first load.
  useEffect(() => {
    if (reducedMotion) return;
    // Without WebGL (disabled, blocklisted GPU, some privacy browsers) the
    // scene can't render at all, so skip it and keep the rest of the page.
    function mountSceneIfSupported() {
      if (isWebGLAvailable()) setReady(true);
    }
    const idleWindow = window as IdleWindow;
    if (idleWindow.requestIdleCallback) {
      const id = idleWindow.requestIdleCallback(mountSceneIfSupported, { timeout: 1500 });
      return () => idleWindow.cancelIdleCallback?.(id);
    }
    const id = window.setTimeout(mountSceneIfSupported, 200);
    return () => window.clearTimeout(id);
  }, [reducedMotion]);

  if (reducedMotion) return null;

  return (
    <div className="pointer-events-none fixed inset-0 z-0" aria-hidden="true">
      {ready && (
        <SceneErrorBoundary>
          <Scene3D onNodePositions={handleNodePositions} />
        </SceneErrorBoundary>
      )}
      <div className="absolute inset-0 hidden overflow-hidden lg:block">
        {GRAPH_NODES.map((node, i) => (
          <div
            key={node.key}
            ref={(el) => void (labelRefs.current[i] = el)}
            className="absolute left-0 top-0 whitespace-nowrap rounded-full border border-white/10 bg-black/50 px-2 py-0.5 font-mono text-[9px] uppercase tracking-wider text-white/80 opacity-0 backdrop-blur-sm transition-opacity duration-200"
          >
            {node.label}
          </div>
        ))}
      </div>
    </div>
  );
}
