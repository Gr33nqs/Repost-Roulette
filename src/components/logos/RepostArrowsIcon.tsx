"use client";

import React from "react";
import { motion } from "framer-motion";

interface RepostArrowsIconProps {
  size?: number;
  spinning?: boolean;
  variant?: "brand" | "light" | "red";
  className?: string;
}

/**
 * Emblème signature de republication : deux flèches coudées à 90° formant un carré parfait.
 * Utilisé pour l'animation de roulette crantée, les loaders et les badges de révélation.
 */
export function RepostArrowsIcon({
  size = 32,
  spinning = false,
  variant = "brand",
  className = "",
}: RepostArrowsIconProps) {
  const topArrowColor =
    variant === "light" ? "#FFFFFF" : variant === "red" ? "#E61938" : "#E61938";
  const bottomArrowColor =
    variant === "light" ? "#FFE0EA" : variant === "red" ? "#E61938" : "#FF4D88";

  const svg = (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label="Icône republication deux flèches en carré"
      className={className}
    >
      {/* Flèche supérieure gauche -> droite -> bas (forme la moitié supérieure droite du carré) */}
      <path
        d="M14 28V18C14 14.6863 16.6863 12 20 12H44C47.3137 12 50 14.6863 50 18V34"
        stroke={topArrowColor}
        strokeWidth="6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M41 26L50 36L59 26"
        stroke={topArrowColor}
        strokeWidth="6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Flèche inférieure droite -> gauche -> haut (forme la moitié inférieure gauche du carré) */}
      <path
        d="M50 36V46C50 49.3137 47.3137 52 44 52H20C16.6863 52 14 49.3137 14 46V30"
        stroke={bottomArrowColor}
        strokeWidth="6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M23 38L14 28L5 38"
        stroke={bottomArrowColor}
        strokeWidth="6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );

  if (!spinning) {
    return svg;
  }

  return (
    <motion.div
      className="inline-flex items-center justify-center"
      animate={{ rotate: [0, 90, 180, 270, 360] }}
      transition={{
        duration: 1.4,
        repeat: Infinity,
        ease: [0.22, 1, 0.36, 1],
        times: [0, 0.25, 0.5, 0.75, 1],
      }}
    >
      {svg}
    </motion.div>
  );
}
