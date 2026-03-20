# Conductor AI — Multi-Agent Orchestrator

> Dispatch 5 specialized AI agents simultaneously. Each streams independently. All results arrive in parallel via `Promise.allSettled`.

![Conductor AI](https://img.shields.io/badge/AI-Anthropic%20Claude-amber?style=flat-square) ![React](https://img.shields.io/badge/React-18-61DAFB?style=flat-square&logo=react) ![Pattern](https://img.shields.io/badge/Pattern-Multi--Agent-green?style=flat-square)

## Overview

Conductor demonstrates **LLM multi-agent orchestration** — a pattern increasingly central to production AI systems. Paste any text (meeting notes, reports, emails), hit dispatch, and watch 5 independent AI agents analyze it simultaneously with their own streaming output.

**The 5 Agents**
| Agent | Role |
|---|---|
| ◉ Summarizer | Executive summary + TL;DR |
| ▸ Action Extractor | Explicit + implicit next steps |
| ⚠ Risk Analyzer | Blockers, risks, concerns by severity |
| ◎ Sentiment Probe | Tone, urgency, alignment, subtext |
| ⤷ Follow-up Generator | Decisions needed + smart questions |

## Technical Highlights

| Skill | Implementation |
|---|---|
| **Parallel Orchestration** | `Promise.allSettled(agents.map(runAgent))` — all 5 fire simultaneously |
| **Independent Streams** | Each agent has its own `ReadableStream` reader and dispatch channel |
| **Per-Agent AbortController** | `abortRefs.current[agent.id]` — individual cancellation per agent |
| **useReducer** | Centralized agent state: `idle → queued → running → done/error` |
| **Live Status** | Header dots update per agent; progress bar tracks completion |
| **Resilience** | `allSettled` (not `all`) — one agent failure doesn't cancel others |

## Getting Started

```bash
git clone https://github.com/YOUR_USERNAME/conductor-ai.git
cd conductor-ai
npm install
echo "VITE_ANTHROPIC_API_KEY=sk-ant-..." > .env.local
npm run dev
```

## Architecture

```
User Input
    │
    ▼
┌──────────────────────────────────────────┐
│         Orchestrator                      │
│  Promise.allSettled([                    │
│    runAgent(summarizer, input),          │
│    runAgent(actionExtractor, input),     │
│    runAgent(riskAnalyzer, input),        │
│    runAgent(sentimentProbe, input),      │
│    runAgent(followupGenerator, input),   │
│  ])                                      │
└──┬───┬───┬───┬──────────────────────────┘
   │   │   │   │   │  (all parallel)
   ▼   ▼   ▼   ▼   ▼
  SSE SSE SSE SSE SSE   ← independent streams
   │   │   │   │   │
   ▼   ▼   ▼   ▼   ▼
  dispatch(APPEND)      ← each updates its own card
   │
   ▼
useReducer → agentState[id].result
```

## Key Code Pattern

```js
// Fire all agents in parallel — key resume skill
await Promise.allSettled(
  AGENTS.map(agent => runAgent(agent, input))
);

// Each agent independently streams into the reducer
const runAgent = async (agent, text) => {
  const ctrl = new AbortController();
  abortRefs.current[agent.id] = ctrl;   // individual abort
  dispatch({ type: "RUN", id: agent.id });

  // ... SSE stream → dispatch(APPEND) per token
};
```

## Project Structure

```
conductor-ai/
├── src/
│   ├── App.jsx    # Orchestrator, 5 agents, streaming, useReducer
│   └── main.jsx
├── index.html
├── vite.config.js
└── package.json
```

## License

MIT
