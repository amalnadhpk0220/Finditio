import * as React from 'react';
import { useEffect, useRef } from 'react';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { ArrowUp, Camera, Search, ShieldCheck } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { Screen } from '../TopNav';

if (typeof window !== 'undefined') {
  gsap.registerPlugin(ScrollTrigger);
}

export type MagneticButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> &
  React.AnchorHTMLAttributes<HTMLAnchorElement> & {
    as?: React.ElementType;
  };

export const MagneticButton = React.forwardRef<HTMLElement, MagneticButtonProps>(
  ({ className, children, as: Component = 'button', ...props }, forwardedRef) => {
    const localRef = useRef<HTMLElement>(null);

    useEffect(() => {
      if (typeof window === 'undefined') return;
      if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
      const element = localRef.current;
      if (!element) return;

      const ctx = gsap.context(() => {
        const handleMouseMove = (e: MouseEvent) => {
          const rect = element.getBoundingClientRect();
          const h = rect.width / 2;
          const w = rect.height / 2;
          const x = e.clientX - rect.left - h;
          const y = e.clientY - rect.top - w;

          gsap.to(element, {
            x: x * 0.35,
            y: y * 0.35,
            rotationX: -y * 0.12,
            rotationY: x * 0.12,
            scale: 1.04,
            ease: 'power2.out',
            duration: 0.35,
          });
        };

        const handleMouseLeave = () => {
          gsap.to(element, {
            x: 0,
            y: 0,
            rotationX: 0,
            rotationY: 0,
            scale: 1,
            ease: 'elastic.out(1, 0.35)',
            duration: 1.0,
          });
        };

        element.addEventListener('mousemove', handleMouseMove as EventListener);
        element.addEventListener('mouseleave', handleMouseLeave);

        return () => {
          element.removeEventListener('mousemove', handleMouseMove as EventListener);
          element.removeEventListener('mouseleave', handleMouseLeave);
        };
      }, element);

      return () => ctx.revert();
    }, []);

    return (
      <Component
        ref={(node: HTMLElement) => {
          (localRef as React.MutableRefObject<HTMLElement | null>).current = node;
          if (typeof forwardedRef === 'function') forwardedRef(node);
          else if (forwardedRef) (forwardedRef as React.MutableRefObject<HTMLElement | null>).current = node;
        }}
        className={cn('cursor-pointer', className)}
        {...props}
      >
        {children}
      </Component>
    );
  },
);
MagneticButton.displayName = 'MagneticButton';

const MarqueeItem = () => (
  <div className="flex items-center space-x-10 px-6 whitespace-nowrap">
    <span>Gemini Vision Analysis</span>
    <span className="text-cyan-400/70">✦</span>
    <span>Weighted 35·30·20·15 Scoring</span>
    <span className="text-slate-500">✦</span>
    <span>Non-Leaking Verification</span>
    <span className="text-cyan-400/70">✦</span>
    <span>Admin-Confirmed Recovery</span>
    <span className="text-slate-500">✦</span>
    <span>Supabase Real-Time Persistence</span>
    <span className="text-cyan-400/70">✦</span>
  </div>
);

interface CinematicFooterProps {
  onNavigate: (screen: Screen) => void;
}

export function CinematicFooter({ onNavigate }: CinematicFooterProps) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const giantTextRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const linksRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (typeof window === 'undefined' || !wrapperRef.current) return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;

    const ctx = gsap.context(() => {
      gsap.fromTo(
        giantTextRef.current,
        { y: '10vh', scale: 0.85, opacity: 0 },
        {
          y: '0vh',
          scale: 1,
          opacity: 1,
          ease: 'power1.out',
          scrollTrigger: {
            trigger: wrapperRef.current,
            start: 'top 85%',
            end: 'bottom bottom',
            scrub: 1,
          },
        },
      );

      gsap.fromTo(
        [headingRef.current, linksRef.current],
        { y: 40, opacity: 0 },
        {
          y: 0,
          opacity: 1,
          stagger: 0.15,
          ease: 'power3.out',
          scrollTrigger: {
            trigger: wrapperRef.current,
            start: 'top 55%',
            end: 'bottom bottom',
            scrub: 1,
          },
        },
      );
    }, wrapperRef);

    return () => ctx.revert();
  }, []);

  const scrollToTop = () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div
      ref={wrapperRef}
      className="relative h-[86vh] min-h-[560px] w-full"
      style={{ clipPath: 'polygon(0% 0, 100% 0%, 100% 100%, 0 100%)' }}
    >
      <footer aria-label="Campus recovery footer" className="fixed bottom-0 left-0 flex h-[86vh] min-h-[560px] w-full flex-col justify-between overflow-hidden cinematic-surface">
        {/* Ambient Light & Grid Background */}
        <div aria-hidden="true" className="footer-aurora absolute left-1/2 top-1/2 h-[60vh] w-[80vw] -translate-x-1/2 -translate-y-1/2 animate-footer-breathe rounded-[50%] blur-[80px] pointer-events-none z-0" />
        <div aria-hidden="true" className="footer-bg-grid absolute inset-0 z-0 pointer-events-none" />

        {/* Giant background text */}
        <div
          ref={giantTextRef}
          aria-hidden="true"
          className="footer-giant-bg-text absolute -bottom-[4vh] left-1/2 -translate-x-1/2 whitespace-nowrap z-0 pointer-events-none select-none"
        >
          DETECTIVE
        </div>

        {/* Diagonal Marquee */}
        <div aria-hidden="true" className="absolute top-10 left-0 w-full overflow-hidden border-y border-slate-800/80 bg-slate-950/70 backdrop-blur-md py-3.5 z-10 -rotate-2 scale-110 shadow-2xl">
          <div className="flex w-max animate-footer-scroll-marquee text-xs font-bold tracking-[0.28em] text-slate-300 uppercase">
            <MarqueeItem />
            <MarqueeItem />
          </div>
        </div>

        {/* Main Center Content */}
        <div className="relative z-10 flex flex-1 flex-col items-center justify-center px-6 mt-20 w-full max-w-5xl mx-auto">
          <h2
            ref={headingRef}
            className="text-4xl sm:text-6xl md:text-7xl font-extrabold footer-text-glow tracking-tight mb-10 text-center"
            style={{ textWrap: 'balance' }}
          >
            Recover what belongs on campus.
          </h2>

          <div ref={linksRef} className="flex flex-col items-center gap-5 w-full">
            <div className="flex flex-wrap justify-center gap-4 w-full">
              <MagneticButton
                type="button"
                onClick={() => onNavigate('report-lost')}
                className="footer-glass-pill px-8 py-4 rounded-full text-slate-100 font-semibold text-sm md:text-base flex items-center gap-2.5 group"
              >
                <Search className="w-4 h-4 text-cyan-400 transition-transform group-hover:scale-110" />
                Report Lost Item
              </MagneticButton>

              <MagneticButton
                type="button"
                onClick={() => onNavigate('report-found')}
                className="footer-glass-pill px-8 py-4 rounded-full text-slate-100 font-semibold text-sm md:text-base flex items-center gap-2.5 group"
              >
                <Camera className="w-4 h-4 text-cyan-400 transition-transform group-hover:scale-110" />
                Report Found Item
              </MagneticButton>
            </div>

            <div className="flex flex-wrap justify-center gap-3 md:gap-5 w-full mt-1">
              <MagneticButton
                type="button"
                onClick={() => onNavigate('matches')}
                className="footer-glass-pill px-6 py-2.5 rounded-full text-slate-300 font-medium text-xs md:text-sm hover:text-white"
              >
                Potential Matches
              </MagneticButton>
              <MagneticButton
                type="button"
                onClick={() => onNavigate('auth')}
                className="footer-glass-pill px-6 py-2.5 rounded-full text-slate-300 font-medium text-xs md:text-sm hover:text-white"
              >
                Campus Sign In
              </MagneticButton>
              <MagneticButton
                type="button"
                onClick={() => onNavigate('admin-auth')}
                className="footer-glass-pill px-6 py-2.5 rounded-full text-slate-300 font-medium text-xs md:text-sm hover:text-white"
              >
                Admin Portal Login
              </MagneticButton>
            </div>
          </div>
        </div>

        {/* Bottom Bar */}
        <div className="relative z-20 w-full pb-7 px-6 md:px-12 flex flex-col md:flex-row items-center justify-between gap-4">
          <div className="text-slate-300 text-xs font-medium tracking-wider uppercase order-2 md:order-1">
            © 2026 The Lost &amp; Found Detective
          </div>

          <div className="footer-glass-pill px-5 py-2.5 rounded-full flex items-center gap-2 order-1 md:order-2 cursor-default">
            <ShieldCheck className="animate-footer-heartbeat w-4 h-4 text-cyan-400" />
            <span className="text-slate-300 text-xs font-semibold tracking-wide">
              Powered by Gemini Vision &amp; Supabase
            </span>
          </div>

          <MagneticButton
            type="button"
            onClick={scrollToTop}
            aria-label="Scroll back to top"
            className="w-11 h-11 rounded-full footer-glass-pill flex items-center justify-center text-slate-300 hover:text-white group order-3"
          >
            <ArrowUp className="w-4 h-4 transform group-hover:-translate-y-1 transition-transform duration-300" />
          </MagneticButton>
        </div>
      </footer>
    </div>
  );
}
