"use client";

import { useEffect, useRef } from "react";
import { createScreenCube, type ScreenCubeOptions } from "./screen-cube";

export interface ScreenCubeProps {
  options?: ScreenCubeOptions;
  className?: string;
  label?: string;
  paused?: boolean;
  spread?: number;
}

export function ScreenCube({
  options,
  className,
  label = "Rotating cube of CRT screens. Drag to spin.",
  paused = false,
  spread = 0,
}: ScreenCubeProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const cube = useRef<ReturnType<typeof createScreenCube> | null>(null);

  useEffect(() => {
    if (!canvas.current) return;
    const instance = createScreenCube(canvas.current, options);
    cube.current = instance;
    return () => {
      instance.dispose();
      cube.current = null;
    };
  }, [options]);

  useEffect(() => {
    cube.current?.update({ paused, spread });
  }, [options, paused, spread]);

  return (
    <canvas
      ref={canvas}
      className={className}
      aria-label={label}
      style={{ display: "block", width: "100%", height: "100%", aspectRatio: "1" }}
    />
  );
}
