# Hermes ZENA — 3D VRM Proxy & Multi-Agent Workspace for Hermes Agent

![Next.js](https://img.shields.io/badge/Next.js-13-000000?style=flat-square&logo=nextdotjs)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?style=flat-square&logo=typescript&logoColor=white)
![Three.js](https://img.shields.io/badge/Three.js-VRM-000000?style=flat-square&logo=threedotjs)
![Electron](https://img.shields.io/badge/Electron-Desktop%20Widget-47848F?style=flat-square&logo=electron&logoColor=white)
![License](https://img.shields.io/badge/License-MIT-green?style=flat-square)

> An interactive **3D VRM desktop/web proxy interface and multi-agent studio** built on top of **Hermes Agent Gateway**.

[🇰🇷 한국어 안내](#-한국어-안내) | [🇺🇸 English Guide](#-english-guide)

<p align="center">
  <img src="public/ogp.png" alt="Hermes ZENA Preview" width="760" />
</p>

<!-- TODO: Replace with a short screen-recorded demo GIF (e.g. docs/images/demo.gif) -->

---

## 🏗️ Architecture

```mermaid
flowchart LR
    U["User / Electron Transparent 3D Avatar"] <--> UI["Hermes ZENA (Next.js Proxy & Workspace UI)"]
    UI <--> HG["Hermes Gateway (:8643 / Profiles & Aliases)"]
    HG <--> LLM["Local & Cloud LLMs (LM Studio / Gemini / OpenRouter)"]
    HG <--> MCP["MCP Servers (ComfyUI / Suno / Vault / Custom)"]
    UI --> TTS["Voice Pipeline (Google Chirp 3 HD / Edge TTS / RVC)"]
    UI --> TG["Telegram Bot Notifier (Workflow Completion Alerts)"]
```

---

## 🇰🇷 한국어 안내

**Hermes ZENA**는 **Hermes Agent**의 게이트웨이(`:8643`)와 프로필/별칭 라우팅, MCP 도구 생태계를 시각적인 **3D VRM 캐릭터** 및 **2D 픽셀 멀티에이전트 워크스페이스**로 감싸 주는 프록시 인터페이스입니다.

### ✨ 주요 기능

- **3D VRM 인터랙티브 아바타 & 한국어 비주얼 립싱크**
  - Three.js + `@pixiv/three-vrm` 기반 실시간 표정 제어(감정 태그 자동 파싱), 눈 깜빡임, 시선 추적, VRMA 모션.
  - 한국어 모음 분석 기반 입 모양 가중치(`A / I / U / E / O`) 실시간 립싱크.
- **Electron 투명 데스크톱 위젯**
  - 바탕화면 위에 띄워 두고 드래그·창 위치 기억·대화 종료 후 자동 페이드 아웃.
- **Hermes Gateway 프록시 & 멀티 프로바이더 동적 라우팅**
  - **클라우드 API(Gemini API, OpenRouter, 커스텀 OpenAI 호환 엔드포인트)** 와 **로컬 LLM(LM Studio, Basalt 등)** 을 `config.yaml` 별칭(`aliases`)으로 통합 라우팅.
  - 프로필 전환(Profile Switching) 및 로컬 모델 사전 워밍업·VRAM 언로드 제어 지원.
- **2D 픽셀 멀티에이전트 워크스페이스 & 스마트 빌더**
  - 오피스·한옥·스튜디오 등 테마 룸에서 다중 에이전트 토폴로지 협업 및 실시간 SSE 로그 인스펙터 제공.
  - K-POP MV 메타 파이프라인 등 멀티모달(이미지·영상·음악) MCP 워크플로 실행 지원.
- **음성 합성(TTS / RVC) & 텔레그램 완료 보고**
  - Google Cloud Chirp 3 HD / Edge TTS + 선택형 RVC 음성 변환 지원.
  - 장시간 워크플로 완료/오류 시 환경변수 기반 텔레그램 알림 발송.

### 🚀 빠른 시작 (Quick Start)

1. **사전 준비**
   - Node.js 18+ 및 실행 중인 **Hermes Gateway** (기본 `http://localhost:8643`)
2. **환경 변수 설정**
   ```bash
   git clone https://github.com/parkkkong/Hermes_Zena.git
   cd Hermes_Zena
   cp .env.example .env.local
   # .env.local 에 필요한 API 키와 게이트웨이 주소를 입력 (Git 추적 제외됨)
   ```
3. **웹 인터페이스 실행**
   ```bash
   npm install
   npm run dev
   ```
   브라우저에서 `http://localhost:3000`으로 접속합니다.
4. **Electron 투명 3D 아바타 위젯 실행 (선택)**
   ```bash
   cd desktop-avatar
   npm install
   npm start
   ```

---

## 🇺🇸 English Guide

**Hermes ZENA** is a 3D VRM desktop & web proxy frontend for **Hermes Agent**, combining live character interaction, Hermes Gateway profile/alias routing, MCP orchestration, and a 2D pixel multi-agent workspace studio.

### ✨ Key Features

- **Real-Time 3D VRM Avatar**: Emotion-tag-driven facial expressions, gaze tracking, VRMA idle loops, and vowel-based visual lip-sync.
- **Transparent Desktop Widget**: Electron overlay mode with drag positioning and auto-fade chat bubbles.
- **Hermes Gateway Proxy & Multi-Provider Routing**: Seamlessly routes across **cloud APIs (Gemini API, OpenRouter, custom OpenAI-compatible endpoints)** and **local LLMs (LM Studio, Basalt, etc.)** via `config.yaml` `aliases`, with profile switching, pre-warming, and MCP tool management.
- **Multi-Agent Pixel Workspace**: Visual agent collaboration rooms with live SSE execution logs and multimodal ComfyUI/Suno workflows.
- **Voice & Notifications**: Google Chirp 3 HD / Edge TTS with optional RVC conversion, plus env-based Telegram completion alerts.

### 🚀 Quick Start

```bash
git clone https://github.com/parkkkong/Hermes_Zena.git
cd Hermes_Zena
cp .env.example .env.local
npm install
npm run dev
```

Open `http://localhost:3000` in your browser, or run `npm install && npm start` inside `desktop-avatar/` for the transparent desktop widget.

---

## 📜 Credits & License

- Built upon [pixiv/ChatVRM](https://github.com/pixiv/ChatVRM).
- Distributed under the [MIT License](LICENSE).
