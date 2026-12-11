import { useCallback, useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, LogIn } from 'lucide-react';
import { useSystemSettings } from '../lib/settings';
import { BarangaySeal } from './BarangaySeal';

interface LandingPageProps {
  onGoToLogin: () => void;
}

interface CarouselSlide {
  id: number;
  indexLabel: string;
  image: string;
  alt: string;
  fallbackGradient: string;
  title: string;
  subtitle: string;
}

const SLIDES: CarouselSlide[] = [
  {
    id: 0,
    indexLabel: '01',
    image: '/src/assets/images/nature_barangay_sunrise_1796441950767.jpg',
    alt: 'Sunrise over lush green terraced countryside fields and misty hills of the barangay',
    fallbackGradient: 'from-[#163828] via-[#214f38] to-[#0d1f17]',
    title: 'Building a Better, Safer and More Progressive Barangay',
    subtitle:
      'Dedicated to unity, transparent local governance, and responsive public service for every household in Barangay San Isidro.',
  },
  {
    id: 1,
    indexLabel: '02',
    image: '/src/assets/images/nature_community_pathway_1796441951756.jpg',
    alt: 'Peaceful tree-lined pathway and wooden footbridge arching over a calm clear river at golden hour',
    fallbackGradient: 'from-[#1b3a2e] via-[#284b3a] to-[#0f1f1a]',
    title: 'A Safer Community Starts with Us',
    subtitle:
      'Promoting public safety, peace, and security through active community participation and responsive governance.',
  },
  {
    id: 2,
    indexLabel: '03',
    image: '/src/assets/images/nature_forest_preservation_1796441951786.jpg',
    alt: 'Pristine emerald tropical forest canopy and clear mountain stream bathed in morning sunbeams',
    fallbackGradient: 'from-[#0f2e22] via-[#1b4634] to-[#091a14]',
    title: 'Preserving Nature, Protecting Our Future',
    subtitle:
      'Encouraging environmental awareness, cleanliness, and sustainable practices for future generations.',
  },
];

const AUTO_ADVANCE_MS = 6500;

export function LandingPage({ onGoToLogin }: LandingPageProps) {
  const { settings } = useSystemSettings();
  const [activeIndex, setActiveIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [failedImages, setFailedImages] = useState<Record<number, boolean>>({});

  const goNext = useCallback(() => {
    setActiveIndex((prev) => (prev + 1) % SLIDES.length);
  }, []);

  const goPrev = useCallback(() => {
    setActiveIndex((prev) => (prev - 1 + SLIDES.length) % SLIDES.length);
  }, []);

  // Lock body scroll strictly while the full-viewport landing carousel is active
  useEffect(() => {
    const prevHtmlOverflow = document.documentElement.style.overflow;
    const prevBodyOverflow = document.body.style.overflow;
    document.documentElement.style.overflow = 'hidden';
    document.body.style.overflow = 'hidden';
    return () => {
      document.documentElement.style.overflow = prevHtmlOverflow;
      document.body.style.overflow = prevBodyOverflow;
    };
  }, []);

  // Keyboard arrow navigation
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') goNext();
      if (e.key === 'ArrowLeft') goPrev();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [goNext, goPrev]);

  // Respect prefers-reduced-motion before auto-advancing
  useEffect(() => {
    if (paused) return;
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return;

    const timer = window.setInterval(goNext, AUTO_ADVANCE_MS);
    return () => window.clearInterval(timer);
  }, [paused, goNext]);

  const current = SLIDES[activeIndex];

  return (
    <div
      className="relative h-dvh w-screen overflow-hidden bg-[#0B1913] text-white select-none"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      role="region"
      aria-roledescription="carousel"
      aria-label={`${settings.barangayName} Community Highlights`}
    >
      {/* Full-bleed Nature Photography Layers */}
      {SLIDES.map((slide, idx) => {
        const isActive = idx === activeIndex;
        const imgFailed = failedImages[slide.id];
        return (
          <div
            key={slide.id}
            aria-hidden={!isActive}
            className={`absolute inset-0 transition-opacity duration-1000 ease-out ${
              isActive ? 'opacity-100 z-0' : 'opacity-0 z-0 pointer-events-none'
            }`}
          >
            {!imgFailed ? (
              <img
                src={slide.image}
                alt={slide.alt}
                referrerPolicy="no-referrer"
                onError={() => setFailedImages((prev) => ({ ...prev, [slide.id]: true }))}
                className={`w-full h-full object-cover object-center transition-transform duration-[6500ms] ease-out ${
                  isActive ? 'scale-[1.04]' : 'scale-100'
                }`}
              />
            ) : (
              <div className={`w-full h-full bg-gradient-to-br ${slide.fallbackGradient}`} />
            )}
          </div>
        );
      })}

      {/* Measured contrast scrim for guaranteed WCAG AA legibility across all frames */}
      <div
        className="absolute inset-0 z-10 pointer-events-none bg-gradient-to-t from-black/82 via-black/32 to-black/48"
        aria-hidden="true"
      />
      <div
        className="absolute inset-0 z-10 pointer-events-none bg-gradient-to-r from-black/55 via-black/15 to-transparent"
        aria-hidden="true"
      />

      {/* Minimal Floating Top Bar (Brand + Login Button) */}
      <header className="relative z-20 w-full max-w-[1360px] mx-auto px-6 sm:px-10 lg:px-14 h-20 flex items-center justify-between gap-8">
        <div className="flex items-center gap-3.5 shrink-0">
          <BarangaySeal className="w-10 h-10 shrink-0 drop-shadow" />
          <span className="font-display text-lg sm:text-xl font-bold tracking-tight text-white whitespace-nowrap">
            {settings.barangayName}
          </span>
        </div>

        <button
          type="button"
          onClick={onGoToLogin}
          className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-[#0B1F16] bg-white hover:bg-emerald-50 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
        >
          <LogIn className="w-4 h-4 shrink-0" />
          Login
        </button>
      </header>

      {/* Main Centered/Lower-Left Editorial Slide Content */}
      <main className="relative z-20 h-[calc(100dvh-5rem)] w-full max-w-[1360px] mx-auto px-6 sm:px-10 lg:px-14 pb-10 sm:pb-14 flex flex-col justify-end">
        <div className="max-w-3xl">
          <p className="text-xs sm:text-sm font-medium text-emerald-200/95 tracking-wide mb-4 tabular-nums">
            <span>{current.indexLabel} / 03</span>
            <span aria-hidden="true" className="mx-2.5 text-white/45">·</span>
            <span>
              Municipality of {settings.municipality}, Province of {settings.province}
            </span>
          </p>

          <h1
            key={`title-${current.id}`}
            className="font-display text-[clamp(2.1rem,4.6vw,4rem)] font-bold tracking-tight leading-[1.07] text-white [text-wrap:balance] drop-shadow-sm transition-opacity duration-500"
          >
            {current.title}
          </h1>

          <p
            key={`sub-${current.id}`}
            className="mt-5 text-base sm:text-lg leading-relaxed text-white/90 max-w-2xl font-normal tracking-[0.005em]"
          >
            {current.id === 0
              ? settings.tagline ||
                `Dedicated to unity, transparent local governance, and responsive public service for every household in ${settings.barangayName}.`
              : current.subtitle}
          </p>
        </div>

        {/* Bottom Carousel Controls & Slide Indicators */}
        <div className="mt-10 pt-6 border-t border-white/20 flex items-center justify-between gap-6">
          <div className="flex items-center gap-3 sm:gap-5 flex-1 max-w-md" role="tablist" aria-label="Choose a slide">
            {SLIDES.map((slide, idx) => {
              const active = idx === activeIndex;
              return (
                <button
                  key={slide.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  aria-label={`Show slide ${idx + 1}: ${slide.title}`}
                  onClick={() => setActiveIndex(idx)}
                  className="group flex-1 py-2 text-left cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                >
                  <span
                    className={`block text-[11px] font-mono tabular-nums mb-1.5 transition-colors ${
                      active ? 'text-white font-semibold' : 'text-white/55 group-hover:text-white/85'
                    }`}
                  >
                    {slide.indexLabel}
                  </span>
                  <span className="block h-[2px] w-full bg-white/25 overflow-hidden">
                    <span
                      className={`block h-full bg-white transition-transform duration-300 origin-left ${
                        active ? 'scale-x-100' : 'scale-x-0 group-hover:scale-x-50'
                      }`}
                    />
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={goPrev}
              aria-label="Previous slide"
              className="w-11 h-11 inline-flex items-center justify-center rounded-md border border-white/30 bg-black/25 hover:bg-white/20 text-white transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={goNext}
              aria-label="Next slide"
              className="w-11 h-11 inline-flex items-center justify-center rounded-md border border-white/30 bg-black/25 hover:bg-white/20 text-white transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          </div>
        </div>
      </main>
    </div>
  );
}
