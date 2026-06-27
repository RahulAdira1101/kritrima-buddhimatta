export default function AnimatedBackground() {
  return (
    <div className="fixed inset-0 overflow-hidden pointer-events-none">
      <div className="absolute inset-0" style={{ background: 'linear-gradient(135deg, #020817 0%, #0a1628 40%, #060d1a 70%, #050810 100%)' }} />
      <div className="absolute inset-0" style={{ background: 'radial-gradient(ellipse 80% 60% at 20% 10%, rgba(56,189,248,0.06) 0%, transparent 60%)' }} />
      <div className="absolute inset-0" style={{ background: 'radial-gradient(ellipse 60% 50% at 80% 80%, rgba(139,92,246,0.07) 0%, transparent 60%)' }} />

      <svg
        className="absolute inset-0 w-full h-full"
        style={{ opacity: 0.12 }}
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          <pattern id="health-pattern" x="0" y="0" width="120" height="120" patternUnits="userSpaceOnUse">
            <g fill="none" stroke="#38bdf8" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M20 60 h6 l4-10 6 20 4-14 4 8 4-4 h6" />
            </g>
            <g fill="#38bdf8">
              <rect x="54" y="50" width="4" height="12" rx="1" />
              <rect x="50" y="54" width="12" height="4" rx="1" />
            </g>
            <g fill="none" stroke="#818cf8" strokeWidth="1.5">
              <circle cx="100" cy="30" r="8" />
              <path d="M100 24 v12 M94 30 h12" />
            </g>
            <g fill="none" stroke="#67e8f9" strokeWidth="1.4" strokeLinecap="round">
              <path d="M22 100 c0-5 8-5 8 0 s8 5 8 0" />
              <line x1="26" y1="108" x2="34" y2="108" />
              <line x1="30" y1="100" x2="30" y2="108" />
            </g>
            <g fill="none" stroke="#a78bfa" strokeWidth="1.4">
              <ellipse cx="95" cy="90" rx="7" ry="5" />
              <circle cx="95" cy="90" r="2.5" />
              <line x1="95" y1="83" x2="95" y2="79" />
              <line x1="92" y1="80" x2="98" y2="80" />
            </g>
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#health-pattern)" />
      </svg>

      <div className="absolute rounded-full" style={{ width: 700, height: 700, top: '-200px', left: '-200px', background: 'radial-gradient(circle, rgba(56,189,248,0.08) 0%, transparent 65%)' }} />
      <div className="absolute rounded-full" style={{ width: 800, height: 800, bottom: '-300px', right: '-300px', background: 'radial-gradient(circle, rgba(139,92,246,0.08) 0%, transparent 65%)' }} />
      <div className="absolute rounded-full" style={{ width: 500, height: 500, top: '40%', left: '50%', transform: 'translate(-50%,-50%)', background: 'radial-gradient(circle, rgba(34,211,238,0.05) 0%, transparent 65%)' }} />
    </div>
  );
}
