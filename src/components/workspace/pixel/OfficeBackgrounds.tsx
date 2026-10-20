import React from "react";

export type OfficeThemeKey = "hanok" | "trading" | "music" | "video" | "law" | "server";

export interface OfficeThemeMeta {
  key: OfficeThemeKey;
  title: string;
  subtitle: string;
  accentFallback: string;
  bgFill: string;
}

export const OFFICE_THEMES: Record<OfficeThemeKey, OfficeThemeMeta> = {
  hanok: {
    key: "hanok",
    title: "한옥 · 대청마루",
    subtitle: "한의원, 고전 연구, 차분한 작업",
    accentFallback: "#a7774f",
    bgFill: "#2a1f19",
  },
  trading: {
    key: "trading",
    title: "트레이딩 플로어",
    subtitle: "퀀트, 전광판, 시장 모니터링",
    accentFallback: "#ff5c8a",
    bgFill: "#0f1020",
  },
  music: {
    key: "music",
    title: "음악 스튜디오",
    subtitle: "프로듀싱, 작곡, 믹싱 룸",
    accentFallback: "#ff5c8a",
    bgFill: "#1a1230",
  },
  video: {
    key: "video",
    title: "영상 스튜디오",
    subtitle: "컷편집, 타임라인, 컬러 보정",
    accentFallback: "#ff5c8a",
    bgFill: "#10151c",
  },
  law: {
    key: "law",
    title: "로펌 · 서재",
    subtitle: "지식재산권, 계약 검토, 리서치",
    accentFallback: "#c9a86a",
    bgFill: "#1c1812",
  },
  server: {
    key: "server",
    title: "연산 랩 · 서버룸",
    subtitle: "5090 워커, 딥러닝 작업",
    accentFallback: "#6ff0b6",
    bgFill: "#0c1416",
  },
};

interface OfficeBgSvgProps {
  theme: OfficeThemeKey;
  width?: number | string;
  height?: number | string;
  className?: string;
  opacity?: number;
}

export const OfficeBgSvg: React.FC<OfficeBgSvgProps> = ({
  theme,
  width = "100%",
  height = "100%",
  className = "",
  opacity = 1,
}) => {
  const dynamicPink = "var(--zena-pink, #ff5c8a)";

  switch (theme) {
    case "hanok":
      return (
        <svg
          width={width}
          height={height}
          viewBox="0 0 432 170"
          preserveAspectRatio="none"
          className={className}
          style={{ opacity }}
        >
          <rect width="432" height="170" fill="#2a1f19" />
          <rect y="110" width="432" height="60" fill="#6b4a32" />
          <g stroke="#8a6445" strokeWidth="2">
            <path d="M0 125H432M0 142H432M0 159H432" />
          </g>
          {/* 좌측 창호 */}
          <rect x="40" y="24" width="110" height="80" fill="#1b1411" stroke="#8a6445" strokeWidth="4" />
          <g stroke="#8a6445" strokeWidth="2">
            <path d="M77 24V104M113 24V104M40 51H150M40 77H150" />
          </g>
          {/* 우측 창호 */}
          <rect x="282" y="24" width="110" height="80" fill="#1b1411" stroke="#8a6445" strokeWidth="4" />
          <g stroke="#8a6445" strokeWidth="2">
            <path d="M319 24V104M355 24V104M282 51H392M282 77H392" />
          </g>
          <rect x="170" y="112" width="92" height="22" rx="4" fill="#a7774f" />
          <rect x="0" y="0" width="432" height="10" fill="#4a3426" />
        </svg>
      );

    case "trading":
      return (
        <svg
          width={width}
          height={height}
          viewBox="0 0 432 170"
          preserveAspectRatio="none"
          className={className}
          style={{ opacity }}
        >
          <rect width="432" height="170" fill="#0f1020" />
          {/* 모니터 전광판 3대 */}
          <g fill="#1c2a4a" stroke="#3a5a9a">
            <rect x="30" y="20" width="110" height="56" rx="4" />
            <rect x="161" y="20" width="110" height="56" rx="4" />
            <rect x="292" y="20" width="110" height="56" rx="4" />
          </g>
          {/* 전광판 차트 캔들 라인 */}
          <g strokeWidth="3" fill="none">
            <path d="M38 66L60 50L80 58L110 34L132 40" stroke={dynamicPink} />
            <path d="M169 62L200 44L224 54L262 28" stroke="#7cc4ff" />
            <path d="M300 36L330 58L360 44L394 66" stroke="#9be39b" />
          </g>
          {/* 하단 트레이딩 데스크 3좌석 */}
          <g fill="#232338" stroke="#33334a">
            <rect x="30" y="112" width="110" height="40" rx="6" />
            <rect x="161" y="112" width="110" height="40" rx="6" />
            <rect x="292" y="112" width="110" height="40" rx="6" />
          </g>
        </svg>
      );

    case "music":
      return (
        <svg
          width={width}
          height={height}
          viewBox="0 0 432 170"
          preserveAspectRatio="none"
          className={className}
          style={{ opacity }}
        >
          <rect width="432" height="170" fill="#1a1230" />
          {/* 좌우 모니터 스피커 */}
          <rect x="24" y="24" width="52" height="100" rx="6" fill="#2a1f4a" stroke="#5a48a0" />
          <circle cx="50" cy="60" r="14" fill="#5a48a0" />
          <circle cx="50" cy="98" r="8" fill="#5a48a0" />
          <rect x="356" y="24" width="52" height="100" rx="6" fill="#2a1f4a" stroke="#5a48a0" />
          <circle cx="382" cy="60" r="14" fill="#5a48a0" />
          <circle cx="382" cy="98" r="8" fill="#5a48a0" />
          {/* 중앙 랙 마운트 & 이퀄라이저 */}
          <rect x="110" y="30" width="212" height="40" rx="6" fill="#241a3d" stroke="#5a48a0" />
          <g fill={dynamicPink}>
            <rect x="124" y="44" width="10" height="16" rx="2" />
            <rect x="144" y="40" width="10" height="20" rx="2" />
            <rect x="164" y="48" width="10" height="12" rx="2" />
            <rect x="184" y="38" width="10" height="24" rx="2" fill="#7cc4ff" />
            <rect x="204" y="46" width="10" height="14" rx="2" fill="#ffd479" />
          </g>
          {/* 건반 / 신디사이저 */}
          <rect x="110" y="110" width="212" height="34" rx="4" fill="#ececf4" />
          <g fill="#1a1230">
            <rect x="130" y="110" width="10" height="20" rx="1" />
            <rect x="156" y="110" width="10" height="20" rx="1" />
            <rect x="196" y="110" width="10" height="20" rx="1" />
            <rect x="222" y="110" width="10" height="20" rx="1" />
            <rect x="248" y="110" width="10" height="20" rx="1" />
            <rect x="288" y="110" width="10" height="20" rx="1" />
          </g>
        </svg>
      );

    case "video":
      return (
        <svg
          width={width}
          height={height}
          viewBox="0 0 432 170"
          preserveAspectRatio="none"
          className={className}
          style={{ opacity }}
        >
          <rect width="432" height="170" fill="#10151c" />
          {/* 상단 비디오 프리뷰 창 */}
          <rect x="24" y="22" width="384" height="70" rx="8" fill="#161d27" stroke="#2f3b4b" />
          <rect x="36" y="34" width="150" height="46" rx="4" fill="#0b0f14" />
          <path d="M96 50L96 66L112 58Z" fill={dynamicPink} />
          <g stroke="#2f3b4b">
            <path d="M204 38H396M204 58H396M204 78H396" />
          </g>
          {/* 하단 타임라인 클립 트랙 */}
          <rect x="24" y="108" width="384" height="44" rx="6" fill="#161d27" stroke="#2f3b4b" />
          <rect x="34" y="116" width="110" height="10" rx="3" fill="#7cc4ff" />
          <rect x="150" y="116" width="76" height="10" rx="3" fill={dynamicPink} />
          <rect x="232" y="116" width="140" height="10" rx="3" fill="#ffd479" />
          <rect x="34" y="132" width="180" height="10" rx="3" fill="#c59cff" />
          <rect x="220" y="132" width="90" height="10" rx="3" fill="#9be39b" />
        </svg>
      );

    case "law":
      return (
        <svg
          width={width}
          height={height}
          viewBox="0 0 432 170"
          preserveAspectRatio="none"
          className={className}
          style={{ opacity }}
        >
          <rect width="432" height="170" fill="#1c1812" />
          {/* 고전 서가 3섹션 */}
          <g fill="#3a2e20" stroke="#6b5538">
            <rect x="20" y="16" width="120" height="96" rx="2" />
            <rect x="156" y="16" width="120" height="96" rx="2" />
            <rect x="292" y="16" width="120" height="96" rx="2" />
          </g>
          <g stroke="#6b5538">
            <path d="M20 48H140M20 80H140M156 48H276M156 80H276M292 48H412M292 80H412" />
          </g>
          {/* 양장본 책들 */}
          <g fill="#c9a86a">
            <rect x="30" y="24" width="8" height="20" rx="1" />
            <rect x="44" y="26" width="8" height="18" rx="1" />
            <rect x="170" y="56" width="8" height="20" rx="1" />
            <rect x="184" y="58" width="8" height="18" rx="1" />
            <rect x="306" y="88" width="8" height="20" rx="1" />
          </g>
          {/* 원목 컨퍼런스 데스크 */}
          <rect x="70" y="126" width="292" height="26" rx="6" fill="#5a4630" stroke="#8a6d45" />
        </svg>
      );

    case "server":
    default:
      return (
        <svg
          width={width}
          height={height}
          viewBox="0 0 432 170"
          preserveAspectRatio="none"
          className={className}
          style={{ opacity }}
        >
          <rect width="432" height="170" fill="#0c1416" />
          {/* 서버 랙 캐비닛 4대 */}
          <g fill="#14242a" stroke="#2a5a66">
            <rect x="24" y="16" width="84" height="138" rx="4" />
            <rect x="124" y="16" width="84" height="138" rx="4" />
            <rect x="224" y="16" width="84" height="138" rx="4" />
            <rect x="324" y="16" width="84" height="138" rx="4" />
          </g>
          <g stroke="#2a5a66">
            <path d="M24 62H108M24 108H108M124 62H208M124 108H208M224 62H308M224 108H308M324 62H408M324 108H408" />
          </g>
          {/* 서버 LED 인디케이터 */}
          <g fill="#6ff0b6">
            <circle cx="40" cy="34" r="3" />
            <circle cx="140" cy="80" r="3" />
            <circle cx="240" cy="126" r="3" />
            <circle cx="340" cy="34" r="3" />
          </g>
          <g fill={dynamicPink}>
            <circle cx="56" cy="34" r="3" />
            <circle cx="156" cy="126" r="3" />
            <circle cx="256" cy="80" r="3" />
          </g>
        </svg>
      );
  }
};
