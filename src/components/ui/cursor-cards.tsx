import React, { createContext, useCallback, useContext, useEffect, useRef } from 'react';
import { motion, useMotionTemplate, useMotionValue } from 'motion/react';
import { cn } from '@/lib/utils';

interface CursorMouseState {
  mousePositionX: number;
  mousePositionY: number;
  isWithinRange: boolean;
}

const CursorCardsContext = createContext<CursorMouseState | null>(null);

interface CursorCardsContainerProps {
  children: React.ReactNode;
  className?: string;
  proximityRange?: number;
}

export interface CursorCardProps {
  children?: React.ReactNode;
  className?: string;
  surfaceClassName?: string;
  illuminationRadius?: number;
  illuminationColor?: string;
  illuminationOpacity?: number;
  primaryHue?: string;
  secondaryHue?: string;
  borderColor?: string;
}

interface InternalCursorCardProps extends CursorCardProps {
  globalMouseX?: number;
  globalMouseY?: number;
  isWithinRange?: boolean;
}

function useMousePosition(proximityRange: number) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const [mouseState, setMouseState] = React.useState<CursorMouseState>({
    mousePositionX: 0,
    mousePositionY: 0,
    isWithinRange: false,
  });

  const handlePointerMovement = useCallback(
    (event: PointerEvent) => {
      if (!wrapperRef.current) return;

      const bounds = wrapperRef.current.getBoundingClientRect();
      const { clientX, clientY } = event;

      const isInProximity =
        clientX >= bounds.left - proximityRange &&
        clientX <= bounds.right + proximityRange &&
        clientY >= bounds.top - proximityRange &&
        clientY <= bounds.bottom + proximityRange;

      setMouseState({
        mousePositionX: clientX,
        mousePositionY: clientY,
        isWithinRange: isInProximity,
      });
    },
    [proximityRange],
  );

  useEffect(() => {
    document.addEventListener('pointermove', handlePointerMovement);
    return () => document.removeEventListener('pointermove', handlePointerMovement);
  }, [handlePointerMovement]);

  return { wrapperRef, mouseState };
}

function useCardActivation(
  elementRef: React.RefObject<HTMLDivElement | null>,
  globalMouseX: number,
  globalMouseY: number,
  isWithinRange: boolean,
  illuminationRadius: number,
) {
  const localMouseX = useMotionValue(-illuminationRadius);
  const localMouseY = useMotionValue(-illuminationRadius);
  const [isCardActive, setIsCardActive] = React.useState(false);

  useEffect(() => {
    if (!elementRef.current || !isWithinRange) {
      setIsCardActive(false);
      localMouseX.set(-illuminationRadius);
      localMouseY.set(-illuminationRadius);
      return;
    }

    const rect = elementRef.current.getBoundingClientRect();
    const extendedProximity = 100;

    const isNearCard =
      globalMouseX >= rect.left - extendedProximity &&
      globalMouseX <= rect.right + extendedProximity &&
      globalMouseY >= rect.top - extendedProximity &&
      globalMouseY <= rect.bottom + extendedProximity;

    setIsCardActive(isNearCard);

    if (isNearCard) {
      localMouseX.set(globalMouseX - rect.left);
      localMouseY.set(globalMouseY - rect.top);
    } else {
      localMouseX.set(-illuminationRadius);
      localMouseY.set(-illuminationRadius);
    }
  }, [elementRef, globalMouseX, globalMouseY, isWithinRange, illuminationRadius, localMouseX, localMouseY]);

  return { localMouseX, localMouseY, isCardActive };
}

export function CursorCardsContainer({
  children,
  className,
  proximityRange = 400,
}: CursorCardsContainerProps) {
  const { wrapperRef, mouseState } = useMousePosition(proximityRange);

  return (
    <CursorCardsContext.Provider value={mouseState}>
      <div ref={wrapperRef} className={cn('relative', className)}>
        {children}
      </div>
    </CursorCardsContext.Provider>
  );
}

export function CursorCard({
  children,
  className,
  surfaceClassName = 'bg-[#081020]/95 backdrop-blur-xl',
  illuminationRadius = 240,
  illuminationColor = 'rgba(34, 211, 238, 0.12)',
  illuminationOpacity = 0.9,
  primaryHue = '#22D3EE',
  secondaryHue = '#0284C7',
  borderColor = 'rgba(51, 65, 85, 0.7)',
  globalMouseX,
  globalMouseY,
  isWithinRange,
}: InternalCursorCardProps) {
  const elementRef = useRef<HTMLDivElement>(null);
  const contextMouse = useContext(CursorCardsContext);

  const effectiveX = globalMouseX ?? contextMouse?.mousePositionX ?? 0;
  const effectiveY = globalMouseY ?? contextMouse?.mousePositionY ?? 0;
  const effectiveInRange = isWithinRange ?? contextMouse?.isWithinRange ?? false;

  const { localMouseX, localMouseY, isCardActive } = useCardActivation(
    elementRef,
    effectiveX,
    effectiveY,
    effectiveInRange,
    illuminationRadius,
  );

  const gradientBackground = useMotionTemplate`
    radial-gradient(${illuminationRadius}px circle at ${localMouseX}px ${localMouseY}px,
    ${primaryHue},
    ${secondaryHue},
    ${borderColor} 100%
    )
  `;

  const illuminationBackground = useMotionTemplate`
    radial-gradient(${illuminationRadius}px circle at ${localMouseX}px ${localMouseY}px,
    ${illuminationColor}, transparent 100%)
  `;

  return (
    <div ref={elementRef} className={cn('group relative rounded-2xl shadow-2xl', className)}>
      <motion.div
        className="pointer-events-none absolute inset-0 rounded-[inherit]"
        style={{ background: gradientBackground }}
      />
      <div className={cn('absolute inset-px rounded-[inherit]', surfaceClassName)} />
      <motion.div
        className={cn(
          'pointer-events-none absolute inset-px rounded-[inherit] opacity-0 transition-opacity duration-300',
          isCardActive && 'opacity-100',
        )}
        style={{
          background: illuminationBackground,
          opacity: isCardActive ? illuminationOpacity : 0,
        }}
      />
      <div className="relative z-10">{children}</div>
    </div>
  );
}
