import { useState, useRef, useReducer, useCallback } from "react";

// ── Agent definitions ─────────────────────────────────────────────────────────
const AGENTS = [
  {
    id: "summary",
    name: "Summarizer",
    icon: "◉",
    color: "#F59E0B",
    description: "Distills core message into a crisp executive summary",
    prompt: `You are an expert at distillation. Extract the core message from the provided text.
Return ONLY:
**Executive Summary** (2-3 sentences max — what happened, what it means)
**Key Points** (3 bullet points, each max 15 words)
**One-Line TL;DR** (under 12 words, direct and punchy)
Be ruthlessly concise.`,
  },
  {
    id: "actions",
    name: "Action Extractor",
    icon: "▸",
    color: "#34D399",
    description: "Identifies every explicit and implicit next step",
    prompt: `You are a meticulous action-item extractor.
From the provided text, identify ALL action items — both explicit (stated directly) and implicit (implied by context).
Format as:
**Explicit Actions**
- [Owner if mentioned] Action description

**Implicit Actions**
- [Suggested owner] Action description

If nothing found, say "No action items identified."`,
  },
  {
    id: "risks",
    name: "Risk Analyzer",
    icon: "⚠",
    color: "#F87171",
    description: "Surfaces risks, blockers, and unresolved tensions",
    prompt: `You are a risk and issue analyst.
Analyze the text for risks, blockers, concerns, unresolved questions, and potential failure points.
Format as:
**🔴 High Risk** (immediate / blocking)
- Risk description

**🟡 Medium Risk** (watch items)
- Risk description

**🟢 Low Risk / Watch**
- Item description

Rate overall risk: LOW / MEDIUM / HIGH / CRITICAL`,
  },
  {
    id: "sentiment",
    name: "Sentiment Probe",
    icon: "◎",
    color: "#818CF8",
    description: "Reads tone, urgency, alignment signals, and subtext",
    prompt: `You are an expert in organizational communication and sentiment analysis.
Analyze the tone, sentiment, and subtext of the provided text.
Format as:
**Overall Tone**: [one word + 1 sentence]
**Urgency Level**: [Low / Medium / High / Critical] + brief reason
**Stakeholder Alignment**: [Aligned / Mixed / Misaligned] + brief reason
**Subtext / Reading Between Lines**: [2-3 sentences on what's not being said directly]
**Confidence Score**: [0–100 — how confident you are in your read]`,
  },
  {
    id: "followups",
    name: "Follow-up Generator",
    icon: "⤷",
    color: "#38BDF8",
    description: "Generates smart follow-up questions and decisions needed",
    prompt: `You are a strategic advisor helping teams move forward effectively.
Based on the provided text, generate:
**Decisions Needed** (what needs to be decided before progress can continue)
1. [Decision description]

**Follow-up Questions** (smart clarifying questions that would unblock the team)
1. [Question]

**Recommended Next Meeting Agenda** (3 items, prioritized)
1. [Agenda item]

Keep each item under 20 words.`,
  },
];

// ── Sample input ──────────────────────────────────────────────────────────────
const SAMPLE_INPUT = `Engineering Sync — Q2 Planning Update

We discussed the micro-frontend migration timeline and there's growing concern it may slip. The current estimate assumes two platform engineers are available full-time, but both are being pulled into the payments reliability track following last week's incident. Sarah mentioned that if we can't confirm resourcing by end of month, we should consider descoping the Shell app rewrite and shipping incremental federation changes instead.

The design system handoff is blocked on the token audit — Priya's team hasn't had bandwidth since the rebrand launched. Kyle flagged that three product teams are already building against unstable tokens, which could create significant rework debt. We need a decision on whether to freeze the current tokens or push through the audit in the next two weeks.

Performance benchmarks came back and the numbers are worse than expected on mobile. The lighthouse score dropped from 74 to 61 after the last two feature releases. Engineering wants to put a performance budget gate in CI, but product leadership is worried about it blocking the roadmap. There was no resolution and the conversation got tabled.

Budget approval for the new observability tooling is still pending. Finance needs sign-off from VP of Engineering but apparently the submission has been sitting in their queue for three weeks. Without it we can't onboard the new APM platform, which the on-call team badly needs.`;

// ── State management ──────────────────────────────────────────────────────────
function agentReducer(state, action) {
  switch (action.type) {
    case "RESET":
      return Object.fromEntries(AGENTS.map(a => [a.id, { status: "idle", result: "", error: null }]));
    case "QUEUE":
      return { ...state, [action.id]: { status: "queued", result: "", error: null } };
    case "RUN":
      return { ...state, [action.id]: { ...state[action.id], status: "running" } };
    case "APPEND":
      return { ...state, [action.id]: { ...state[action.id], result: state[action.id].result + action.text } };
    case "DONE":
      return { ...state, [action.id]: { ...state[action.id], status: "done" } };
    case "ERROR":
      return { ...state, [action.id]: { status: "error", result: "", error: action.error } };
    default:
      return state;
  }
}

const initialAgentState = Object.fromEntries(AGENTS.map(a => [a.id, { status: "idle", result: "", error: null }]));

// ── Status indicator ─────────────────────────────────────────────────────────
function StatusDot({ status, color }) {
  const colors = { idle: "#2A3548", queued: "#F59E0B", running: color, done: "#34D399", error: "#F87171" };
  return (
    <div style={{ width: 8, height: 8, borderRadius: "50%", background: colors[status], flexShrink: 0, transition: "background .3s", animation: status === "running" ? "pulse 1s ease-in-out infinite" : "none" }} />
  );
}

// ── Markdown renderer for results ─────────────────────────────────────────────
function AgentResult({ text, isStreaming, color }) {
  if (!text) return null;
  const lines = text.split("\n");
  return (
    <div style={{ fontSize: 12, lineHeight: 1.7, fontFamily: "IBM Plex Sans, sans-serif" }}>
      {lines.map((line, i) => {
        if (!line.trim()) return <div key={i} style={{ height: 6 }} />;
        if (line.startsWith("**") && line.endsWith("**")) {
          return <div key={i} style={{ color, fontSize: 10, fontWeight: 700, letterSpacing: "0.1em", textTransform: "uppercase", fontFamily: "IBM Plex Mono, monospace", margin: "12px 0 5px", paddingTop: 8, borderTop: "1px solid #1A2438" }}>{line.replace(/\*\*/g, "")}</div>;
        }
        if (line.match(/^\*\*[^*]+\*\*/)) {
          const parts = line.split(/\*\*([^*]+)\*\*/g);
          return <p key={i} style={{ color: "#94A3B8", margin: "3px 0" }}>{parts.map((p, j) => j % 2 === 1 ? <strong key={j} style={{ color: "#CBD5E1" }}>{p}</strong> : p)}</p>;
        }
        if (line.match(/^(\d+\.|[-•])\s/)) {
          return <div key={i} style={{ color: "#7A8FA6", margin: "3px 0", paddingLeft: 12, borderLeft: `2px solid ${color}30` }}>{line}</div>;
        }
        return <p key={i} style={{ color: "#7A8FA6", margin: "2px 0" }}>{line}</p>;
      })}
      {isStreaming && <span style={{ display: "inline-block", width: 7, height: 13, background: color, marginLeft: 2, verticalAlign: "text-bottom", animation: "blink .7s step-end infinite" }} />}
    </div>
  );
}

// ── Agent card ────────────────────────────────────────────────────────────────
function AgentCard({ agent, state }) {
  const [expanded, setExpanded] = useState(true);
  const s = state[agent.id];
  const statusLabel = { idle: "IDLE", queued: "QUEUED", running: "PROCESSING", done: "COMPLETE", error: "ERROR" };

  return (
    <div style={{ background: "#0D141F", border: `1px solid ${s.status === "running" ? agent.color + "55" : s.status === "done" ? agent.color + "30" : "#1A2438"}`, borderRadius: 8, overflow: "hidden", transition: "border-color .3s", animation: s.status !== "idle" ? "slideIn .25s ease" : "none" }}>
      <div onClick={() => s.result && setExpanded(e => !e)}
        style={{ padding: "12px 16px", display: "flex", alignItems: "center", gap: 10, cursor: s.result ? "pointer" : "default", background: s.status === "running" ? `${agent.color}08` : "transparent", transition: "background .3s" }}>
        <StatusDot status={s.status} color={agent.color} />
        <span style={{ fontSize: 16, color: s.status === "idle" ? "#2A3548" : agent.color, transition: "color .3s" }}>{agent.icon}</span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span style={{ fontSize: 13, fontWeight: 600, color: s.status === "idle" ? "#2E3F58" : "#C8D8E8" }}>{agent.name}</span>
            <span style={{ fontSize: 9, fontFamily: "IBM Plex Mono, monospace", fontWeight: 700, letterSpacing: "0.08em", color: s.status === "done" ? "#34D399" : s.status === "error" ? "#F87171" : s.status === "running" ? agent.color : "#2A3548", padding: "1px 7px", background: s.status === "done" ? "#0D2A1E" : s.status === "running" ? `${agent.color}15` : s.status === "error" ? "#2D0E0E" : "#131C2A", borderRadius: 10, border: `1px solid ${s.status === "done" ? "#34D39930" : s.status === "running" ? agent.color + "30" : "#1A2438"}` }}>{statusLabel[s.status]}</span>
          </div>
          <div style={{ fontSize: 11, color: "#2A3548", marginTop: 1 }}>{agent.description}</div>
        </div>
        {s.result && (
          <span style={{ fontSize: 10, color: "#2A3548", fontFamily: "IBM Plex Mono, monospace" }}>{expanded ? "▾" : "▸"}</span>
        )}
      </div>

      {s.status === "running" && !s.result && (
        <div style={{ padding: "0 16px 14px", display: "flex", gap: 5, alignItems: "center" }}>
          {[0, 1, 2, 3, 4].map(i => (
            <div key={i} style={{ width: 4, height: 4, borderRadius: "50%", background: agent.color, opacity: 0.4, animation: `pulse 1.2s ease-in-out ${i * 0.15}s infinite` }} />
          ))}
          <span style={{ fontSize: 10, color: "#2A3548", fontFamily: "IBM Plex Mono, monospace", marginLeft: 6 }}>Analyzing…</span>
        </div>
      )}

      {s.error && (
        <div style={{ padding: "0 16px 14px", fontSize: 11, color: "#F87171", fontFamily: "IBM Plex Mono, monospace" }}>⚠ {s.error}</div>
      )}

      {s.result && expanded && (
        <div style={{ padding: "0 16px 16px", borderTop: "1px solid #1A2438", marginTop: 4, paddingTop: 14, animation: "slideIn .2s ease" }}>
          <AgentResult text={s.result} isStreaming={s.status === "running"} color={agent.color} />
        </div>
      )}
    </div>
  );
}

// ── Progress bar ──────────────────────────────────────────────────────────────
function OrchestratorBar({ agentState, total, isRunning }) {
  const done    = AGENTS.filter(a => agentState[a.id].status === "done").length;
  const running = AGENTS.filter(a => agentState[a.id].status === "running").length;
  const pct = (done / total) * 100;

  return (
    <div style={{ marginBottom: 20 }}>
      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 8 }}>
        <span style={{ fontSize: 10, color: "#3D5870", fontFamily: "IBM Plex Mono, monospace", letterSpacing: "0.08em" }}>
          {isRunning ? `RUNNING ${running} AGENT${running > 1 ? "S" : ""} IN PARALLEL` : done === total && total > 0 ? "ALL AGENTS COMPLETE" : "READY"}
        </span>
        <span style={{ fontSize: 10, color: "#3D5870", fontFamily: "IBM Plex Mono, monospace" }}>{done}/{total}</span>
      </div>
      <div style={{ height: 3, background: "#0D141F", borderRadius: 2, overflow: "hidden" }}>
        <div style={{ height: "100%", width: `${pct}%`, background: "linear-gradient(90deg, #34D399, #38BDF8)", borderRadius: 2, transition: "width .5s ease" }} />
      </div>
    </div>
  );
}

const SKILLS = ["Promise.allSettled", "Parallel LLM Calls", "Agent Orchestration", "SSE Streaming", "useReducer", "AbortController", "Task Queue UI"];

// ── Main Component ────────────────────────────────────────────────────────────
export default function App() {
  const [input, setInput] = useState(SAMPLE_INPUT);
  const [agentState, dispatch] = useReducer(agentReducer, initialAgentState);
  const [isRunning, setIsRunning] = useState(false);
  const [runCount, setRunCount] = useState(0);
  const abortRefs = useRef({});

  const doneCount = AGENTS.filter(a => agentState[a.id].status === "done").length;

  const runAgent = useCallback(async (agent, text) => {
    const ctrl = new AbortController();
    abortRefs.current[agent.id] = ctrl;

    dispatch({ type: "RUN", id: agent.id });

    try {
      const res = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json", "anthropic-dangerous-direct-browser-access": "true",
          "x-api-key": import.meta.env.VITE_ANTHROPIC_API_KEY, 
          "anthropic-version": "2023-06-01", },
        signal: ctrl.signal,
        body: JSON.stringify({
          model: "claude-sonnet-4-20250514",
          max_tokens: 1000,
          stream: true,
          system: agent.prompt,
          messages: [{ role: "user", content: `Analyze this:\n\n${text}` }],
        }),
      });

      if (!res.ok) throw new Error(`API ${res.status}`);

      const reader = res.body.getReader();
      const dec    = new TextDecoder();

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        const chunk = dec.decode(value, { stream: true });
        for (const line of chunk.split("\n")) {
          if (!line.startsWith("data: ")) continue;
          const raw = line.slice(6).trim();
          if (raw === "[DONE]") continue;
          try {
            const parsed = JSON.parse(raw);
            if (parsed.type === "content_block_delta" && parsed.delta?.type === "text_delta") {
              dispatch({ type: "APPEND", id: agent.id, text: parsed.delta.text });
            }
          } catch { /* skip */ }
        }
      }
      dispatch({ type: "DONE", id: agent.id });
    } catch (err) {
      if (err.name !== "AbortError") {
        dispatch({ type: "ERROR", id: agent.id, error: err.message });
      }
    }
  }, []);

  const runAll = useCallback(async () => {
    if (isRunning || !input.trim()) return;

    // Abort any existing
    Object.values(abortRefs.current).forEach(c => c?.abort());
    abortRefs.current = {};

    dispatch({ type: "RESET" });
    setIsRunning(true);
    setRunCount(n => n + 1);

    // Queue all first for visual effect
    AGENTS.forEach(a => dispatch({ type: "QUEUE", id: a.id }));

    // Fire all in parallel — key resume skill: Promise.allSettled
    await Promise.allSettled(AGENTS.map(agent => runAgent(agent, input)));

    setIsRunning(false);
  }, [isRunning, input, runAgent]);

  const stopAll = () => {
    Object.values(abortRefs.current).forEach(c => c?.abort());
    setIsRunning(false);
  };

  return (
    <>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500;600;700&family=IBM+Plex+Sans:wght@400;500;600;700&display=swap');
        *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
        ::-webkit-scrollbar { width: 4px; }
        ::-webkit-scrollbar-track { background: transparent; }
        ::-webkit-scrollbar-thumb { background: #1A2438; border-radius: 2px; }
        @keyframes pulse   { 0%,100%{opacity:1} 50%{opacity:.25} }
        @keyframes blink   { 0%,100%{opacity:1} 50%{opacity:0}   }
        @keyframes slideIn { from{opacity:0;transform:translateY(5px)} to{opacity:1;transform:translateY(0)} }
        .run-btn { transition: all .15s ease; }
        .run-btn:hover:not(:disabled) { opacity: .88 !important; transform: translateY(-1px); }
        .run-btn:disabled { opacity: .4 !important; cursor: not-allowed; }
        .stop-btn { transition: all .15s ease; }
        .stop-btn:hover { background: #2D0E0E !important; color: #F87171 !important; }
        .textarea-in { outline: none !important; }
        .textarea-in:focus { border-color: #F59E0B !important; box-shadow: 0 0 0 3px #F59E0B15 !important; }
      `}</style>

      <div style={{ fontFamily: "IBM Plex Sans, sans-serif", background: "#080E18", minHeight: "100vh", color: "#C8D8E8", display: "flex", flexDirection: "column" }}>

        {/* ── Header ── */}
        <header style={{ height: 54, borderBottom: "1px solid #0F1E30", padding: "0 24px", display: "flex", alignItems: "center", justifyContent: "space-between", background: "#09111D", flexShrink: 0 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <div style={{ width: 32, height: 32, background: "linear-gradient(135deg, #F59E0B 0%, #D97706 100%)", borderRadius: 7, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 16 }}>⬡</div>
            <div>
              <div style={{ fontSize: 15, fontWeight: 700, letterSpacing: "-0.02em", lineHeight: 1.1 }}>Conductor <span style={{ color: "#F59E0B" }}>AI</span></div>
              <div style={{ fontSize: 9, color: "#1E3452", fontFamily: "IBM Plex Mono, monospace", letterSpacing: "0.1em", textTransform: "uppercase" }}>Multi-Agent Orchestrator</div>
            </div>
          </div>
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            {runCount > 0 && <span style={{ fontSize: 9, color: "#2A3548", fontFamily: "IBM Plex Mono, monospace" }}>RUN #{runCount}</span>}
            <div style={{ display: "flex", gap: 6 }}>
              {AGENTS.map(a => (
                <div key={a.id} title={a.name} style={{ width: 8, height: 8, borderRadius: "50%", background: agentState[a.id].status === "done" ? a.color : agentState[a.id].status === "running" ? a.color : "#1A2438", transition: "background .3s", opacity: agentState[a.id].status === "running" ? 1 : agentState[a.id].status === "done" ? 1 : 0.5 }} />
              ))}
            </div>
          </div>
        </header>

        <div style={{ flex: 1, display: "flex", overflow: "hidden", minHeight: 0 }}>

          {/* ── Left: Input panel ── */}
          <div style={{ width: "38%", borderRight: "1px solid #0F1E30", display: "flex", flexDirection: "column", background: "#09111D" }}>
            <div style={{ padding: "18px 20px 12px", borderBottom: "1px solid #0F1E30" }}>
              <div style={{ fontSize: 10, color: "#2A3548", fontFamily: "IBM Plex Mono, monospace", letterSpacing: "0.1em", textTransform: "uppercase", marginBottom: 4 }}>Input Document</div>
              <div style={{ fontSize: 11, color: "#1A2E48" }}>Meeting notes, reports, emails, tickets…</div>
            </div>
            <textarea className="textarea-in"
              value={input}
              onChange={e => setInput(e.target.value)}
              style={{ flex: 1, padding: "18px 20px", background: "transparent", border: "none", color: "#7A93B0", fontFamily: "IBM Plex Mono, monospace", fontSize: 12, lineHeight: "1.7", resize: "none", transition: "border-color .15s, box-shadow .15s" }}
            />
            <div style={{ padding: "16px 20px", borderTop: "1px solid #0F1E30", display: "flex", gap: 10 }}>
              <button className="run-btn"
                onClick={runAll}
                disabled={isRunning || !input.trim()}
                style={{ flex: 1, padding: "11px 0", background: "#F59E0B", border: "none", borderRadius: 6, color: "#07111E", fontSize: 12, fontWeight: 700, fontFamily: "IBM Plex Mono, monospace", letterSpacing: "0.08em", cursor: "pointer" }}>
                {isRunning ? "RUNNING…" : `▶ DISPATCH ${AGENTS.length} AGENTS`}
              </button>
              {isRunning && (
                <button className="stop-btn"
                  onClick={stopAll}
                  style={{ padding: "11px 14px", background: "#13202F", border: "1px solid #1A2E48", borderRadius: 6, color: "#3D5870", fontSize: 11, fontFamily: "IBM Plex Mono, monospace", cursor: "pointer" }}>
                  ✕
                </button>
              )}
            </div>

            {/* Architecture note */}
            <div style={{ margin: "0 20px 20px", padding: "12px 14px", background: "#0D141F", border: "1px solid #1A2438", borderRadius: 6 }}>
              <div style={{ fontSize: 9, color: "#F59E0B", fontFamily: "IBM Plex Mono, monospace", fontWeight: 700, letterSpacing: "0.1em", marginBottom: 6 }}>ORCHESTRATION PATTERN</div>
              <div style={{ fontSize: 11, color: "#2A3548", lineHeight: 1.65, fontFamily: "IBM Plex Mono, monospace" }}>
                <span style={{ color: "#3D5870" }}>Promise.allSettled(</span><br />
                <span style={{ color: "#F59E0B", paddingLeft: 10 }}>agents.map(runAgent)</span><br />
                <span style={{ color: "#3D5870" }}>)</span>
                <div style={{ marginTop: 8, color: "#1E3452" }}>All {AGENTS.length} agents fire simultaneously with independent abort controllers and streaming.</div>
              </div>
            </div>
          </div>

          {/* ── Right: Agent cards ── */}
          <div style={{ flex: 1, overflow: "auto", padding: "20px 22px" }}>
            <OrchestratorBar agentState={agentState} total={AGENTS.length} isRunning={isRunning} />
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {AGENTS.map(agent => (
                <AgentCard key={agent.id} agent={agent} state={agentState} />
              ))}
            </div>

            {/* Synthesis panel — appears when all done */}
            {doneCount === AGENTS.length && doneCount > 0 && (
              <div style={{ marginTop: 16, padding: "16px 18px", background: "#0D141F", border: "1px solid #F59E0B30", borderRadius: 8, animation: "slideIn .3s ease" }}>
                <div style={{ fontSize: 10, color: "#F59E0B", fontFamily: "IBM Plex Mono, monospace", fontWeight: 700, letterSpacing: "0.1em", marginBottom: 8 }}>⬡ ALL AGENTS COMPLETE</div>
                <div style={{ display: "flex", gap: 20, flexWrap: "wrap" }}>
                  {AGENTS.map(a => (
                    <div key={a.id} style={{ display: "flex", alignItems: "center", gap: 6 }}>
                      <div style={{ width: 6, height: 6, borderRadius: "50%", background: a.color }} />
                      <span style={{ fontSize: 11, color: "#3D5870", fontFamily: "IBM Plex Mono, monospace" }}>{a.name}</span>
                      <span style={{ fontSize: 11, color: "#34D399", fontFamily: "IBM Plex Mono, monospace" }}>✓</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Skills strip */}
        <div style={{ borderTop: "1px solid #0F1E30", padding: "8px 24px", background: "#07101A", display: "flex", alignItems: "center", gap: 8, flexShrink: 0, overflowX: "auto" }}>
          <span style={{ fontSize: 9, color: "#1E3452", fontFamily: "IBM Plex Mono, monospace", letterSpacing: "0.1em", textTransform: "uppercase", whiteSpace: "nowrap", marginRight: 4 }}>Skills demonstrated</span>
          {SKILLS.map(s => (
            <span key={s} style={{ fontSize: 10, color: "#2A5060", border: "1px solid #1A3040", borderRadius: 3, padding: "2px 8px", whiteSpace: "nowrap", fontFamily: "IBM Plex Mono, monospace" }}>{s}</span>
          ))}
        </div>
      </div>
    </>
  );
}
