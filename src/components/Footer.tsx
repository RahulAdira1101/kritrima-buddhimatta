export default function Footer() {
  return (
    <footer className="relative mt-auto w-full z-10">
      <div className="h-px w-full flex">
        <div className="flex-1 bg-[#FF9933]" />
        <div className="flex-1 bg-white/60" />
        <div className="flex-1 bg-[#138808]" />
      </div>

      <div className="px-6 py-5 w-full" style={{ background: 'rgba(5,10,20,0.9)', borderTop: '1px solid rgba(255,255,255,0.06)' }}>
        <div className="w-full flex flex-col md:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <img
              src="/KB_ai_health_logo_with_plus-removebg-preview.png"
              alt="Kritrima Buddhimattā"
              className="w-8 h-8 object-contain opacity-80"
            />
            <div>
              <p className="text-gray-200 font-medium text-sm leading-tight">
                Kritrima <span className="font-semibold">Buddhimattā</span>
              </p>
              <p className="text-gray-500 text-xs">AI-Powered Medical Report Analysis</p>
            </div>
          </div>

          <div className="flex flex-col items-center gap-1 text-center">
            <div className="flex items-center gap-2 text-sm font-medium text-gray-300">
              <span className="text-xl" role="img" aria-label="Indian Flag">🇮🇳</span>
              <span>Made in India</span>
              <span className="text-xs font-normal text-gray-500">with</span>
              <span className="text-rose-400 text-base">♥</span>
            </div>
            <p className="text-[11px] text-gray-500">
              Proudly built for every Indian citizen
            </p>
          </div>

          <div className="text-center md:text-right">
            <p className="text-xs text-gray-500">
              © {new Date().getFullYear()} Kritrima Buddhimattā
            </p>
            <p className="text-xs text-gray-600">All Rights Reserved</p>
          </div>
        </div>
      </div>
    </footer>
  );
}
