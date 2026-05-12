import { useState } from 'react';
import { useFaceDistance } from './hooks/useFaceDistance.js';

const ZONE_LABEL = {
  DISTANT: '아주 멀리',
  FAR: '뒤로 기댐',
  NEUTRAL: '편한 거리',
  CLOSE: '앞으로 기울임',
  INTIMATE: '아주 가까이',
};

export default function App() {
  const fd = useFaceDistance();
  const [calibrating, setCalibrating] = useState(false);
  const [countdown, setCountdown] = useState(0);

  async function handleCalibrate() {
    setCalibrating(true);
    setCountdown(3);
    const interval = setInterval(() => {
      setCountdown((c) => Math.max(0, c - 1));
    }, 1000);
    await fd.calibrate();
    clearInterval(interval);
    setCountdown(0);
    setCalibrating(false);
  }

  return (
    <div className="min-h-screen text-zinc-100 p-8 max-w-6xl mx-auto">
      <header className="mb-6">
        <h1 className="text-2xl font-light tracking-wide">
          실험 1 · 거리가 만드는 인터페이스
        </h1>
        <p className="text-zinc-500 text-sm mt-1 font-mono">
          Phase 1 — 거리 감지 코어 디버그 뷰
        </p>
      </header>

      {fd.error && (
        <div className="bg-red-950/60 border border-red-800 text-red-200 p-4 rounded mb-4 text-sm">
          오류: {fd.error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        <div>
          <div className="relative aspect-video rounded-lg overflow-hidden bg-black border border-zinc-800">
            <video
              ref={fd.videoRef}
              autoPlay
              playsInline
              muted
              className="w-full h-full object-cover scale-x-[-1]"
            />
            {!fd.ready && (
              <div className="absolute inset-0 flex items-center justify-center text-zinc-500 text-sm">
                {fd.error ? '연결 실패' : '웹캠 초기화 중…'}
              </div>
            )}
            {calibrating && (
              <div className="absolute inset-0 flex items-center justify-center bg-black/70 text-zinc-100">
                <div className="text-center">
                  <div className="text-6xl font-mono tabular-nums">
                    {countdown || '·'}
                  </div>
                  <div className="text-sm text-zinc-400 mt-2">
                    편하게 앉은 자세로 화면을 바라봐 주세요
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="mt-4 flex items-center gap-3 flex-wrap">
            <button
              onClick={handleCalibrate}
              disabled={!fd.ready || calibrating}
              className="px-4 py-2 bg-zinc-100 text-zinc-900 rounded text-sm font-medium disabled:opacity-30"
            >
              {calibrating ? '측정 중…' : fd.baseline ? '재캘리브레이션' : '캘리브레이션'}
            </button>
            {fd.baseline && (
              <button
                onClick={fd.resetBaseline}
                className="px-3 py-2 bg-zinc-800 text-zinc-300 rounded text-sm hover:bg-zinc-700"
              >
                초기화
              </button>
            )}
            <span className="text-xs text-zinc-500 font-mono ml-auto">
              {fd.ready ? '● ready' : '○ idle'} · {fd.fps.toFixed(0)} fps
            </span>
          </div>

          {!fd.baseline && fd.ready && (
            <p className="text-amber-400/90 text-sm mt-3">
              먼저 편하게 앉은 자세로 캘리브레이션 버튼을 눌러주세요.
            </p>
          )}

          <p className="text-zinc-500 text-xs mt-4 leading-relaxed">
            얼굴이 가까워지면 IPD가 커지고 거리값이 1.0에 가까워집니다.<br />
            멀어지면 0.0에 가까워지며, 캘리브레이션 위치가 정확히 0.5입니다.
          </p>
        </div>

        <div className="space-y-6">
          <Section label="정규화 거리 (smoothed)">
            <div className="flex items-baseline gap-3">
              <span className="text-6xl font-mono tabular-nums">
                {fd.smoothedDistance.toFixed(2)}
              </span>
              <span className="text-zinc-400 text-sm">/ 1.00</span>
            </div>
          </Section>

          <DistanceBar value={fd.smoothedDistance} zone={fd.zone} />

          <Section label="현재 구간">
            <div className="flex items-baseline gap-3">
              <span className="text-2xl font-mono">{fd.zone}</span>
              <span className="text-zinc-500 text-sm">{ZONE_LABEL[fd.zone]}</span>
            </div>
          </Section>

          <div className="grid grid-cols-2 gap-4 pt-2">
            <MiniStat
              label="raw distance"
              value={fd.rawDistance.toFixed(3)}
            />
            <MiniStat
              label="IPD (px)"
              value={fd.ipdPx.toFixed(1)}
            />
            <MiniStat
              label="baseline IPD"
              value={fd.baseline ? fd.baseline.toFixed(1) : '—'}
            />
            <MiniStat
              label="face"
              value={fd.faceDetected ? 'detected' : 'lost'}
              tone={fd.faceDetected ? 'ok' : 'warn'}
            />
          </div>
        </div>
      </div>
    </div>
  );
}

function Section({ label, children }) {
  return (
    <div>
      <div className="text-xs uppercase tracking-widest text-zinc-500 mb-2">
        {label}
      </div>
      {children}
    </div>
  );
}

function MiniStat({ label, value, tone }) {
  const toneColor =
    tone === 'ok'
      ? 'text-emerald-400'
      : tone === 'warn'
      ? 'text-amber-400'
      : 'text-zinc-200';
  return (
    <div className="border border-zinc-800 rounded px-3 py-2">
      <div className="text-[10px] uppercase tracking-widest text-zinc-500">
        {label}
      </div>
      <div className={`text-base font-mono mt-1 ${toneColor}`}>{value}</div>
    </div>
  );
}

function DistanceBar({ value, zone }) {
  const zones = ['DISTANT', 'FAR', 'NEUTRAL', 'CLOSE', 'INTIMATE'];
  return (
    <div>
      <div className="relative h-3 bg-zinc-900 rounded-full overflow-hidden border border-zinc-800">
        <div
          className="absolute inset-y-0 left-0 bg-gradient-to-r from-zinc-600 via-zinc-300 to-white transition-[width] duration-100"
          style={{ width: `${value * 100}%` }}
        />
        {[0.2, 0.4, 0.6, 0.8].map((t) => (
          <div
            key={t}
            className="absolute top-0 bottom-0 w-px bg-zinc-700"
            style={{ left: `${t * 100}%` }}
          />
        ))}
      </div>
      <div className="grid grid-cols-5 mt-2 text-[10px] uppercase tracking-widest text-zinc-600">
        {zones.map((z) => (
          <div
            key={z}
            className={`text-center ${
              z === zone ? 'text-zinc-200' : ''
            }`}
          >
            {z}
          </div>
        ))}
      </div>
    </div>
  );
}
