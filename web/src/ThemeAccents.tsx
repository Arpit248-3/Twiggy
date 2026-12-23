import type { Theme } from "./themes";

export function AnimatedScooter({
  compact = false,
  className = "",
}: {
  compact?: boolean;
  className?: string;
}) {
  return (
    <span
      className={"liveScooter" + (compact ? " compact" : "") + (className ? " " + className : "")}
      aria-hidden="true"
    >
      <svg viewBox="0 0 128 74" fill="none">
        {/* Moving road dashes */}
        <g className="scooterRoad">
          <line x1="6" y1="67" x2="26" y2="67" stroke="currentColor" strokeOpacity=".42" strokeWidth="2.4" strokeLinecap="round" />
          <line x1="36" y1="67" x2="64" y2="67" stroke="currentColor" strokeOpacity=".55" strokeWidth="2.4" strokeLinecap="round" />
          <line x1="74" y1="67" x2="104" y2="67" stroke="currentColor" strokeOpacity=".38" strokeWidth="2.4" strokeLinecap="round" />
          <line x1="112" y1="67" x2="124" y2="67" stroke="currentColor" strokeOpacity=".26" strokeWidth="2.4" strokeLinecap="round" />
        </g>

        {/* Exhaust steam puffs */}
        <g className="scooterExhaust">
          <circle cx="19" cy="51" r="3.4" fill="currentColor" fillOpacity=".35" />
          <circle cx="10" cy="48" r="2.5" fill="currentColor" fillOpacity=".24" />
          <circle cx="3" cy="44" r="1.8" fill="currentColor" fillOpacity=".15" />
        </g>

        {/* Pulsing warm headlight beam */}
        <path
          className="scooterBeam"
          d="M96 31 L126 22 L126 44 Z"
          fill="url(#headlightGrad)"
        />
        <defs>
          <linearGradient id="headlightGrad" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="var(--gold)" stopOpacity=".58" />
            <stop offset="100%" stopColor="var(--gold)" stopOpacity="0" />
          </linearGradient>
        </defs>

        {/* Scooter chassis idle bob */}
        <g className="scooterBody">
          {/* Delivery thermal box */}
          <rect x="24" y="21" width="23" height="19" rx="4.5" fill="var(--brand)" />
          <rect x="27" y="24" width="17" height="5" rx="2" fill="var(--accentInk)" fillOpacity=".25" />
          <path d="M22 42 H79 L87 52 H27 Z" fill="var(--brand)" fillOpacity=".9" />
          {/* Seat & deck */}
          <path d="M47 36 Q57 34 62 40 H39 Z" fill="var(--ink)" fillOpacity=".82" />
          <path d="M77 20 L86 48 L92 48 L84 24 Z" fill="var(--gold)" />
          {/* Front fairing & handlebar */}
          <circle cx="84" cy="18" r="4" fill="var(--ink)" />
          <rect x="90" y="26" width="6" height="8" rx="3" fill="var(--gold)" />
          {/* Rider silhouette */}
          <circle cx="59" cy="17" r="6.5" fill="var(--ink)" />
          <path d="M51 25 C52 22 63 22 66 28 L77 25" stroke="var(--ink)" strokeWidth="4.4" strokeLinecap="round" />
        </g>

        {/* Spinning front & rear wheels */}
        <g className="scooterWheel" style={{ transformOrigin: "34px 55px" }}>
          <circle cx="34" cy="55" r="9.5" stroke="var(--ink)" strokeWidth="3.2" fill="var(--panel)" />
          <line x1="34" y1="47.5" x2="34" y2="62.5" stroke="var(--gold)" strokeWidth="1.6" />
          <line x1="26.5" y1="55" x2="41.5" y2="55" stroke="var(--gold)" strokeWidth="1.6" />
          <circle cx="34" cy="55" r="2.6" fill="var(--brand)" />
        </g>
        <g className="scooterWheel" style={{ transformOrigin: "89px 55px" }}>
          <circle cx="89" cy="55" r="9.5" stroke="var(--ink)" strokeWidth="3.2" fill="var(--panel)" />
          <line x1="89" y1="47.5" x2="89" y2="62.5" stroke="var(--gold)" strokeWidth="1.6" />
          <line x1="81.5" y1="55" x2="96.5" y2="55" stroke="var(--gold)" strokeWidth="1.6" />
          <circle cx="89" cy="55" r="2.6" fill="var(--brand)" />
        </g>
      </svg>
    </span>
  );
}

export function VoiceEqualizer({ active }: { active: boolean }) {
  return (
    <span className={"voiceEq" + (active ? " active" : "")} aria-hidden="true">
      <i />
      <i />
      <i />
      <i />
    </span>
  );
}

export function ChefSteam() {
  return (
    <svg className="chefSteamSvg" viewBox="0 0 64 56" fill="none" aria-hidden="true">
      <g className="steamLines">
        <path d="M21 20 C19 14 25 11 22 5" stroke="var(--gold)" strokeWidth="2.2" strokeLinecap="round" />
        <path d="M32 18 C30 12 36 9 33 3" stroke="var(--brand)" strokeWidth="2.2" strokeLinecap="round" />
        <path d="M43 20 C41 14 47 11 44 5" stroke="var(--gold)" strokeWidth="2.2" strokeLinecap="round" />
      </g>
      {/* Cloche dome */}
      <path d="M12 41 C12 28 21 22 32 22 C43 22 52 28 52 41 Z" fill="var(--quiet)" stroke="var(--brand)" strokeWidth="2" />
      <circle cx="32" cy="20" r="3" fill="var(--gold)" />
      <rect x="8" y="42" width="48" height="4.5" rx="2.25" fill="var(--brand)" />
    </svg>
  );
}

export function GenieAvatar({
  theme,
  status,
}: {
  theme: Theme;
  status: "ready" | "searching" | "listening" | "local";
}) {
  return (
    <span className={"genieBadge " + theme + " " + status} aria-hidden="true">
      <svg viewBox="0 0 40 40" fill="none">
        {theme === "candy" ? (
          <>
            <circle cx="20" cy="20" r="17" fill="var(--quiet)" stroke="var(--brand)" strokeWidth="1.8" />
            <path d="M20 7 L23 15 L31 18 L23 21 L20 29 L17 21 L9 18 L17 15 Z" fill="var(--brand)" />
            <circle cx="29" cy="11" r="2.2" fill="var(--gold)" />
          </>
        ) : theme === "garden" ? (
          <>
            <path d="M8 28 C8 15 16 8 31 8 C31 23 24 31 8 28 Z" fill="var(--quiet)" stroke="var(--brand)" strokeWidth="1.8" />
            <path d="M11 26 Q20 18 28 11" stroke="var(--gold)" strokeWidth="1.8" strokeLinecap="round" />
          </>
        ) : theme === "wok" ? (
          <>
            <rect x="5" y="6" width="30" height="28" rx="6" fill="var(--quiet)" stroke="var(--gold)" strokeWidth="1.8" />
            <path d="M12 23 H28 Q26 30 20 30 Q14 30 12 23 Z" fill="var(--brand)" />
            <path d="M16 17 L19 11 M24 17 L21 11" stroke="var(--gold)" strokeWidth="2" strokeLinecap="round" />
          </>
        ) : theme === "dosa" ? (
          <>
            <polygon points="20,4 35,20 20,36 5,20" fill="var(--quiet)" stroke="var(--gold)" strokeWidth="1.8" />
            <circle cx="20" cy="20" r="7" fill="var(--brand)" />
            <circle cx="20" cy="20" r="2.5" fill="var(--panel)" />
          </>
        ) : (
          <>
            <circle cx="20" cy="21" r="15" fill="var(--quiet)" stroke="var(--brand)" strokeWidth="1.8" />
            <path d="M12 24 C12 17 16 13 20 13 C24 13 28 17 28 24 Z" fill="var(--brand)" />
            <path d="M17 10 Q20 6 23 10" stroke="var(--gold)" strokeWidth="2" strokeLinecap="round" />
          </>
        )}
      </svg>
    </span>
  );
}

export function ThemeAmbience({ theme }: { theme: Theme }) {
  return (
    <div className={"themeFx " + theme} aria-hidden="true">
      {theme === "ember" && (
        <>
          <span className="fxOrb orb1" />
          <span className="fxOrb orb2" />
          <svg className="fxCompass" viewBox="0 0 120 120" fill="none">
            <circle cx="60" cy="60" r="46" stroke="currentColor" strokeWidth="1" strokeDasharray="3 6" />
            <path d="M60 10 V20 M60 100 V110 M10 60 H20 M100 60 H110" stroke="currentColor" strokeWidth="1.4" />
          </svg>
        </>
      )}
      {theme === "candy" && (
        <svg className="fxPattern candyPattern" viewBox="0 0 240 240" fill="none">
          <path d="M35 28 L39 38 L49 42 L39 46 L35 56 L31 46 L21 42 L31 38 Z" fill="var(--brand)" fillOpacity=".18" />
          <circle cx="192" cy="48" r="16" stroke="var(--brand)" strokeOpacity=".18" strokeWidth="2.5" strokeDasharray="5 5" />
          <path d="M168 184 Q195 164 218 188" stroke="var(--gold)" strokeOpacity=".28" strokeWidth="3" strokeLinecap="round" />
        </svg>
      )}
      {theme === "garden" && (
        <svg className="fxPattern gardenPattern" viewBox="0 0 240 240" fill="none">
          <path d="M24 190 C24 135 66 95 112 95 C112 145 78 190 24 190 Z" stroke="var(--brand)" strokeOpacity=".16" strokeWidth="1.5" />
          <path d="M32 182 Q68 145 104 102" stroke="var(--gold)" strokeOpacity=".22" strokeWidth="1.2" />
          <circle className="firefly f1" cx="176" cy="70" r="3" fill="var(--brand)" />
          <circle className="firefly f2" cx="204" cy="142" r="2.2" fill="var(--gold)" />
        </svg>
      )}
      {theme === "wok" && (
        <svg className="fxPattern wokPattern" viewBox="0 0 240 240" fill="none">
          <g className="lanternFloat">
            <line x1="186" y1="0" x2="186" y2="26" stroke="var(--gold)" strokeOpacity=".45" strokeWidth="1.6" />
            <rect x="171" y="26" width="30" height="36" rx="12" fill="var(--brand)" fillOpacity=".16" stroke="var(--gold)" strokeOpacity=".5" strokeWidth="1.5" />
            <line x1="186" y1="62" x2="186" y2="78" stroke="var(--brand)" strokeOpacity=".5" strokeWidth="2" />
          </g>
          <path d="M26 210 H110 M26 220 H84" stroke="var(--gold)" strokeOpacity=".24" strokeWidth="2" />
        </svg>
      )}
      {theme === "dosa" && (
        <svg className="fxPattern dosaPattern" viewBox="0 0 240 240" fill="none">
          <g stroke="var(--brand)" strokeOpacity=".18" strokeWidth="1.2">
            <polygon points="190,18 222,50 190,82 158,50" />
            <polygon points="190,28 212,50 190,72 168,50" />
            <circle cx="190" cy="50" r="5" fill="var(--gold)" fillOpacity=".25" />
          </g>
          <path d="M36 216 Q60 198 84 216 Q108 232 132 216" stroke="var(--brand)" strokeOpacity=".2" strokeWidth="1.5" />
        </svg>
      )}
    </div>
  );
}
