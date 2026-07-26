import { useEffect, useState } from 'react';
import { useDeviceInfo } from './useDeviceInfo';
import type { ThemeMode } from './useTheme';

type LandingPageProps = {
  onGetStarted: () => void;
  theme: ThemeMode;
  onToggleTheme: () => void;
};

type PhoneMockupProps = {
  isMobile: boolean;
};

function PhoneMockup({ isMobile }: PhoneMockupProps) {
  const [activeCard, setActiveCard] = useState(0);

  useEffect(() => {
    const interval = window.setInterval(() => {
      setActiveCard((prev) => (prev + 1) % 3);
    }, 2200);

    return () => window.clearInterval(interval);
  }, []);

  const cards = [
    {
      title: 'Senior Product Designer',
      company: 'Studio Bloom',
      location: 'Remote',
      salary: '$150k - $190k',
      skills: ['Figma', 'UI/UX', 'Design Systems'],
      image: 'https://placehold.co/600x800/1e293b/ffffff?text=Studio+Bloom',
    },
    {
      title: 'Lead Frontend Developer',
      company: 'Vertex AI',
      location: 'Remote',
      salary: '$180k - $220k',
      skills: ['React', 'TypeScript', 'Tailwind'],
      image: 'https://placehold.co/600x800/0f172a/ffffff?text=Vertex+AI',
    },
    {
      title: 'Principal Product Manager',
      company: 'Orbit Tech',
      location: 'Remote',
      salary: '$170k - $210k',
      skills: ['Product Strategy', 'Roadmaps', 'Agile'],
      image: 'https://placehold.co/600x800/334155/ffffff?text=Orbit+Tech',
    },
  ];

  const card = cards[activeCard];

  return (
    <div className="relative mx-auto" style={{ width: isMobile ? 270 : 320, height: isMobile ? 540 : 650 }}>
      <div className="absolute inset-0 bg-slate-900 rounded-[3rem] shadow-2xl shadow-slate-900/50 border-8 border-slate-800 flex flex-col overflow-hidden">
        <div className="absolute top-0 inset-x-0 h-7 flex justify-center z-50">
          <div className="w-32 h-6 bg-slate-800 rounded-b-3xl" />
        </div>

        <div className="flex-1 bg-slate-100 flex flex-col relative float-soft-screen" style={{ transform: 'translateZ(0)' }}>
          <div className="pt-10 pb-4 px-6 flex justify-between items-center bg-white border-b border-slate-100">
            <div className="w-8 h-8 rounded-full bg-slate-200 border-2 border-white shadow-sm" />
            <span className="font-black text-lg text-slate-800 tracking-tight">CareerMatch</span>
            <div className="w-6 h-6 rounded-full bg-slate-200" />
          </div>

          <div className="flex-1 relative p-4 pb-0 flex items-center justify-center">
            <div className="absolute inset-x-4 top-4 bottom-24 bg-slate-200 rounded-3xl scale-95 translate-y-4 border border-slate-300" />

            <div className="absolute inset-x-4 top-4 bottom-24 bg-slate-900 rounded-3xl shadow-xl overflow-hidden border border-slate-700 swipe-fade">
              <div className="absolute inset-0 bg-cover bg-center opacity-70" style={{ backgroundImage: `url('${card.image}')` }} />
              <div className="absolute inset-0 bg-linear-to-t from-black via-black/50 to-transparent" />

              <div className="absolute inset-x-0 bottom-0 p-5 text-white flex flex-col justify-end h-full">
                <div className="flex items-center gap-2 mb-2">
                  <span className="bg-emerald-500 text-white px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider">Hiring</span>
                  <span className="bg-white/20 backdrop-blur px-2 py-0.5 rounded text-[10px] font-bold">{card.salary}</span>
                </div>
                <h2 className="text-2xl font-black leading-tight mb-1">{card.title}</h2>
                <p className="text-sm font-medium opacity-90 mb-2">{card.company} • {card.location}</p>
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {card.skills.map((skill) => (
                    <span key={skill} className="px-2 py-1 bg-white/20 backdrop-blur rounded text-[10px] font-medium">{skill}</span>
                  ))}
                </div>
              </div>
            </div>
          </div>

          <div className="h-24 flex items-center justify-center gap-6 pb-4">
            <div className="w-12 h-12 rounded-full bg-white shadow-md flex items-center justify-center text-rose-500 border border-slate-100 font-bold">✕</div>
            <div className="w-14 h-14 rounded-full bg-emerald-500 shadow-lg shadow-emerald-500/40 flex items-center justify-center text-white text-xl">✓</div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function LandingPage({ onGetStarted, theme, onToggleTheme }: LandingPageProps) {
  const { isMobile } = useDeviceInfo();
  const [scrolled, setScrolled] = useState(false);
  const [mobilePreview, setMobilePreview] = useState(false);
  const isPreviewingMobile = !isMobile && mobilePreview;
  const effectiveMobile = isMobile || isPreviewingMobile;
  const contentMaxWidthClass = isPreviewingMobile ? 'max-w-md' : 'max-w-7xl';

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 10);
    window.addEventListener('scroll', onScroll);
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <div
      className={`cm-bg antialiased relative ${isPreviewingMobile ? 'pb-8' : ''}`}
      style={theme === 'dark' ? { boxShadow: 'inset 0 0 0 100vmax rgba(0,0,0,0.18)' } : undefined}
    >
      <style>{`
        .float-soft-screen {
          animation: floatSoftScreen 6s ease-in-out infinite;
          will-change: transform;
        }
        @keyframes floatSoftScreen {
          0%, 100% { transform: translateY(0); }
          50% { transform: translateY(-8px); }
        }
        .swipe-fade {
          animation: swipeFade 2.2s ease-in-out infinite;
        }
        @keyframes swipeFade {
          0%, 45%, 100% { transform: translateX(0) rotate(0deg); opacity: 1; }
          52% { transform: translateX(60px) rotate(10deg); opacity: 0; }
          53% { transform: translateX(-60px) rotate(-10deg); opacity: 0; }
          65% { transform: translateX(0) rotate(0deg); opacity: 1; }
        }
      `}</style>

      <nav className={`fixed w-full z-50 backdrop-blur-md border-b cm-border transition-all duration-300 ${scrolled ? 'shadow-sm' : ''}`} style={{ backgroundColor: theme === 'dark' ? 'rgba(17,24,39,0.84)' : 'rgba(255,255,255,0.84)' }}>
        <div className={`${contentMaxWidthClass} mx-auto px-4 sm:px-6 lg:px-8`}>
          <div className="flex justify-between items-center h-20">
            <div className="shrink-0 flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg flex items-center justify-center shadow-lg" style={{ background: 'linear-gradient(135deg, #06B6D4, #A855F7)' }}>
                <span className="text-white font-black">C</span>
              </div>
              <span className="font-black text-xl tracking-tight">CareerMatch</span>
            </div>
            {effectiveMobile ? (
              <div className="flex items-center gap-2">
                {!isMobile && (
                  <button onClick={() => setMobilePreview(false)} className="px-3 py-2 rounded-full text-xs font-semibold border cm-border cm-card">
                    Desktop
                  </button>
                )}
                <button onClick={onToggleTheme} className="px-3 py-2 rounded-full text-xs font-semibold border cm-border cm-card">
                  {theme === 'dark' ? 'Light' : 'Dark'}
                </button>
                <button onClick={onGetStarted} className="cm-primary-bg px-4 py-2 rounded-full text-xs font-semibold">
                  Get Started
                </button>
              </div>
            ) : (
              <div className="flex items-center space-x-4">
                <a href="#features" className="text-sm font-medium cm-muted hover:opacity-85 transition-colors">How it Works</a>
                <a href="#employers" className="text-sm font-medium cm-muted hover:opacity-85 transition-colors">For Employers</a>
                <button onClick={() => setMobilePreview(true)} className="px-3 py-2 rounded-full text-xs font-semibold border cm-border cm-card">
                  Mobile Preview
                </button>
                <button onClick={onToggleTheme} className="px-3 py-2 rounded-full text-xs font-semibold border cm-border cm-card">
                  {theme === 'dark' ? 'Light' : 'Dark'}
                </button>
                <button onClick={onGetStarted} className="cm-primary-bg px-5 py-2.5 rounded-full text-sm font-semibold transition-all shadow-lg hover:opacity-90">
                  Get Started
                </button>
              </div>
            )}
          </div>
        </div>
      </nav>

      <main className={`pb-16 sm:pb-24 lg:pb-32 overflow-hidden ${effectiveMobile ? 'pt-28' : 'pt-32 sm:pt-40'}`}>
        <div className={`${contentMaxWidthClass} mx-auto px-4 sm:px-6 lg:px-8 relative`}>
          <div className={effectiveMobile ? 'block' : 'lg:grid lg:grid-cols-12 lg:gap-16 items-center'}>
            <div className={effectiveMobile ? 'text-center mb-16 z-10 relative' : 'lg:col-span-6 text-center lg:text-left mb-16 lg:mb-0 z-10 relative'}>
              <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs font-bold mb-6 border cm-border" style={{ backgroundColor: theme === 'dark' ? 'rgba(6,182,212,0.12)' : 'rgba(6,182,212,0.12)', color: '#06B6D4' }}>
                <span className="relative flex h-2 w-2">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-500 opacity-75" />
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-600" />
                </span>
                Curated for Remote Developers, Designers & Product Managers
              </div>

              <h1 className="text-5xl sm:text-6xl lg:text-7xl font-black tracking-tight mb-6 leading-[1.1]">
                The fastest way for remote
                <span className="text-transparent bg-clip-text" style={{ backgroundImage: 'linear-gradient(90deg,#06B6D4,#A855F7)' }}> Developers, Designers, & Product Managers </span>
                to find their next role.
              </h1>

              <p className="text-lg sm:text-xl cm-muted mb-8 max-w-2xl mx-auto lg:mx-0 leading-relaxed">
                Swipe right on curated remote tech, UI/UX, and product positions from Remotive, Jobicy, and Jooble. Match scoring ranks your card deck by hyper-relevance.
              </p>

              <div className={`flex gap-4 max-w-md mx-auto ${effectiveMobile ? 'flex-col justify-center' : 'flex-col sm:flex-row justify-center lg:justify-start lg:mx-0'}`}>
                <input type="email" placeholder="Enter your email" className="w-full pl-5 pr-4 py-4 rounded-full shadow-sm focus:outline-none focus:ring-2 cm-input" />
                <button onClick={onGetStarted} className="cm-primary-bg px-8 py-4 rounded-full font-bold transition-all shadow-lg whitespace-nowrap hover:opacity-90">
                  Join Waitlist
                </button>
              </div>

              <p className="text-sm cm-muted mt-4">Free for job seekers.</p>
            </div>

            <div className={effectiveMobile ? 'relative' : 'lg:col-span-6 relative lg:ml-10'}>
              <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[120%] h-[120%] bg-linear-to-tr from-emerald-100 to-cyan-50 rounded-full blur-3xl -z-10 opacity-70" />
              <PhoneMockup isMobile={effectiveMobile} />
            </div>
          </div>
        </div>
      </main>

      <section id="features" className="py-24 cm-card border-t cm-border">
        <div className={`${contentMaxWidthClass} mx-auto px-4 sm:px-6 lg:px-8`}>
          <div className="text-center max-w-3xl mx-auto mb-16">
            <h2 className="text-3xl font-black mb-4">How CareerMatch Works for Tech Talent</h2>
            <p className="text-lg cm-muted">A swipe-first funnel designed for Developers, Designers, and Product Managers.</p>
          </div>
          <div className={effectiveMobile ? 'grid grid-cols-1 gap-12' : 'grid md:grid-cols-3 gap-12'}>
            <div className="text-center">
              <div className="w-16 h-16 mx-auto rounded-2xl flex items-center justify-center mb-6 border font-black text-xl" style={{ backgroundColor: 'rgba(6,182,212,0.12)', borderColor: 'rgba(6,182,212,0.32)', color: '#06B6D4' }}>1</div>
              <h3 className="text-xl font-bold mb-3">Curated Preferences</h3>
              <p className="cm-muted">Target Developer, Designer, or Product Manager roles with custom tech stack & location filters.</p>
            </div>
            <div className="text-center">
              <div className="w-16 h-16 mx-auto rounded-2xl flex items-center justify-center mb-6 border font-black text-xl" style={{ backgroundColor: 'rgba(168,85,247,0.12)', borderColor: 'rgba(168,85,247,0.3)', color: '#A855F7' }}>2</div>
              <h3 className="text-xl font-bold mb-3">Dynamic Match Scoring</h3>
              <p className="cm-muted">Swipe left to pass, right to save. Recommendations re-rank your deck in real time by TF-IDF relevance.</p>
            </div>
            <div className="text-center">
              <div className="w-16 h-16 mx-auto rounded-2xl flex items-center justify-center mb-6 border font-black text-xl" style={{ backgroundColor: 'rgba(6,182,212,0.12)', borderColor: 'rgba(6,182,212,0.32)', color: '#06B6D4' }}>3</div>
              <h3 className="text-xl font-bold mb-3">Direct ATS Apply</h3>
              <p className="cm-muted">Review saved roles in dashboard and jump straight to official Greenhouse & Lever apply pages.</p>
            </div>
          </div>
        </div>
      </section>

      <section id="employers" className="py-16 border-t cm-border cm-bg">
        <div className={`${isPreviewingMobile ? 'max-w-md' : 'max-w-5xl'} mx-auto px-4 sm:px-6 lg:px-8 text-center`}>
          <h3 className="text-2xl font-black">For Employers</h3>
          <p className="cm-muted mt-3">Post roles to candidates already filtered by skills, expectations, and intent.</p>
          <button onClick={onGetStarted} className="mt-6 cm-accent-bg px-6 py-3 rounded-full font-semibold hover:opacity-90">
            Get Early Access
          </button>
        </div>
      </section>

      <footer className="bg-slate-900 text-slate-400 py-12 border-t border-slate-800">
        <div className={`${contentMaxWidthClass} mx-auto px-4 sm:px-6 lg:px-8 flex flex-col ${effectiveMobile ? 'justify-center' : 'md:flex-row justify-between'} items-center gap-6`}>
          <div className="flex items-center gap-2">
            <div className="w-6 h-6 rounded bg-emerald-500 flex items-center justify-center text-white font-bold text-xs">C</div>
            <span className="font-bold text-white tracking-tight">CareerMatch</span>
          </div>
          <div className="flex gap-6 text-sm">
            <a href="#" className="hover:text-white transition-colors">Privacy</a>
            <a href="#" className="hover:text-white transition-colors">Terms</a>
            <a href="#employers" className="hover:text-white transition-colors">Employers</a>
          </div>
          <p className="text-sm">© 2026 CareerMatch Inc. All rights reserved.</p>
        </div>
      </footer>
    </div>
  );
}
