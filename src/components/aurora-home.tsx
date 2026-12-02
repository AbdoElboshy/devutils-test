import { Activity, ArrowRight, Binary, Boxes, Braces, Code2, Container, Database, FileJson, Globe2, LockKeyhole, Search, ShieldCheck, Sparkles, Terminal, Workflow, Zap } from "lucide-react";
import { TOOLS, TOOL_MAP } from "../lib/registry";
import { useFavorites, usePinned, useRecents } from "./ui";

const highlights = [
  { icon: Zap, title: "Made for momentum", text: "Get from question to answer in fewer clicks." },
  { icon: ShieldCheck, title: "Privacy by design", text: "Most tools run right here in your browser." },
  { icon: Workflow, title: "Your workflow, connected", text: "Find practical tools for the work you do every day." },
];
const picks = [
  { id: "json", icon: FileJson }, { id: "regex", icon: Braces },
  { id: "encode", icon: Binary }, { id: "jwt", icon: LockKeyhole },
  { id: "sql", icon: Database }, { id: "http", icon: Globe2 },
];

export function AuroraHome({ onNav, onSearch }: { onNav: (path: string) => void; onSearch: () => void }) {
  const { favs } = useFavorites();
  const { pinned } = usePinned();
  const { recents } = useRecents();
  const saved = [...new Set([...pinned, ...favs, ...recents])].map(id => TOOL_MAP[id]).filter(Boolean).slice(0, 6);
  return <div className="aurora-home">
    <div className="aurora-home-inner">
      <section className="aurora-hero">
        <div className="aurora-hero-copy">
          <span className="aurora-eyebrow"><Sparkles size={14} /> YOUR DEVELOPER WORKSPACE</span>
          <h1>Big ideas.<br /><span>Small tools.</span><br />Better flow.</h1>
          <p>A thoughtfully crafted toolkit for the little things that move your work forward. Find what you need, get it done, and stay in your flow.</p>
          <div className="aurora-hero-actions">
            <button className="aurora-primary" onClick={() => onNav("/tools")}>Explore tools <ArrowRight size={17} /></button>
            <button className="aurora-secondary" onClick={onSearch}><Search size={17} /> Search tools <kbd>⌘ K</kbd></button>
          </div>
          <div className="aurora-trust"><span><Zap size={15} /> {TOOLS.length} tools</span><span><ShieldCheck size={15} /> Local-first</span><span><Code2 size={15} /> Built for developers</span></div>
        </div>
        <div className="aurora-art" aria-hidden="true">
          <div className="aurora-orbit" />
          <div className="aurora-editor">
            <div className="aurora-editor-bar"><span className="aurora-dots"><i /><i /><i /></span><span>workspace.ts</span><span>✦</span></div>
            <div className="aurora-editor-body"><div className="aurora-editor-side"><Code2 /><Search /><Database /><Terminal /></div><div className="aurora-code"><div><em>01</em><b>const</b> <strong>yourNextIdea</strong> = {'{'}</div><div><em>02</em>　<span>tools</span>: <i>"ready"</i>,</div><div><em>03</em>　<span>focus</span>: <i>"what matters"</i>,</div><div><em>04</em>　<span>possibilities</span>: <b>Infinity</b></div><div><em>05</em>{'}'};</div><br /><div><em>07</em><strong>makeItHappen</strong>(yourNextIdea);</div></div></div>
            <div className="aurora-editor-status"><span>● &nbsp; READY TO CREATE</span><span>DEVUTILS / WORKSPACE</span></div>
          </div>
          <div className="aurora-float aurora-float-code"><Code2 /></div><div className="aurora-float aurora-float-zap"><Zap /></div><div className="aurora-float aurora-float-shield"><ShieldCheck /></div>
        </div>
      </section>
      <section className="aurora-highlights" aria-label="Why DevUtils">{highlights.map(({ icon: Icon, title, text }) => <div className="aurora-highlight" key={title}><span className="aurora-highlight-icon"><Icon size={21} /></span><div><h2>{title}</h2><p>{text}</p></div></div>)}</section>
      {saved.length > 0 && <section className="aurora-section"><div className="aurora-section-heading"><div><span className="aurora-kicker">PICK UP WHERE YOU LEFT OFF</span><h2>Your workspace</h2></div></div><div className="aurora-saved">{saved.map(tool => <button key={tool.id} onClick={() => onNav(tool.route)}><Code2 size={16} /> {tool.name} <ArrowRight size={14} /></button>)}</div></section>}
      <section className="aurora-section"><div className="aurora-section-heading"><div><span className="aurora-kicker">A TOOL FOR EVERY TASK</span><h2>Find your next shortcut.</h2><p>Practical tools, made easy to find and even easier to use.</p></div><button className="aurora-view-all" onClick={() => onNav("/tools")}>View all tools <ArrowRight size={16} /></button></div>
        <div className="aurora-tools">{picks.map(({ id, icon: Icon }, index) => { const tool = TOOL_MAP[id]; return tool ? <button className="aurora-tool" key={id} onClick={() => onNav(tool.route)}><span className={`aurora-tool-icon aurora-icon-${index % 3}`}><Icon size={22} /></span><span><strong>{tool.name}</strong><small>{tool.description}</small></span><ArrowRight className="aurora-tool-arrow" size={17} /></button> : null; })}</div>
      </section>
      <section className="aurora-ops" aria-labelledby="aurora-ops-heading">
        <div className="aurora-ops-heading"><div><span className="aurora-kicker">BUILT FOR REAL-WORLD OPERATIONS</span><h2 id="aurora-ops-heading">From code to production.</h2><p>Practical shortcuts for the infrastructure and systems you manage every day.</p></div><button className="aurora-view-all" onClick={() => onNav("/categories/devops")}>Explore DevOps <ArrowRight size={16} /></button></div>
        <div className="aurora-ops-grid">{[{ id: "docker", icon: Container }, { id: "kubernetes", icon: Boxes }, { id: "terraform", icon: Workflow }, { id: "prometheus", icon: Activity }, { id: "logs", icon: Terminal }, { id: "subnet", icon: Globe2 }].map(({ id, icon: Icon }) => { const tool = TOOL_MAP[id]; return tool ? <button key={id} className="aurora-ops-card" onClick={() => onNav(tool.route)}><span className="aurora-ops-icon"><Icon size={19} /></span><span><strong>{tool.name}</strong><small>{tool.description}</small></span><ArrowRight size={16} className="aurora-ops-arrow" /></button> : null; })}</div>
      </section>
      <section className="aurora-banner"><div><span className="aurora-kicker">READY WHEN YOU ARE</span><h2>Less friction. More creating.</h2><p>Your next solution is only a few keystrokes away.</p></div><button className="aurora-primary" onClick={onSearch}>Find a tool <Search size={16} /></button></section>
    </div>
  </div>;
}
