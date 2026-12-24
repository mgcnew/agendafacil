"use client";

import { LazyMotion, MotionConfig } from "framer-motion";

// Carrega só as features de animação DOM, e sob demanda (chunk separado) —
// o componente `m` + AnimatePresence usam isso. Evita embutir o bundle cheio
// do `motion` nas telas. `strict` garante que usamos `m` (não `motion`).
const loadFeatures = () => import("./motionFeatures").then((mod) => mod.default);

export function MotionProvider({ children }: { children: React.ReactNode }) {
  return (
    <LazyMotion features={loadFeatures} strict>
      {/* Quem liga "reduzir movimento" no aparelho não vê modais deslizando. */}
      <MotionConfig reducedMotion="user">{children}</MotionConfig>
    </LazyMotion>
  );
}
