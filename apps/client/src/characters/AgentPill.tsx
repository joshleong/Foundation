/**
 * An agent, on a card (2026-11-15): a pill with its name and its small picture (AgentIcon: the character it wears,
 * or its initial on the agents' violet, never a broken image). A picture, never a live avatar: a card says who made
 * it or who is inside it; the council is where agents are alive.
 */

import { AgentIcon, useWorn } from "./AgentIcon";

export function AgentPill({ name, tip, className = "" }: { name: string; tip?: string; className?: string }) {
  const worn = useWorn(name);
  return (
    <span className={`card-maker has-face ${className}`} data-tip={tip ?? `${name}, an agent${worn ? `, as ${worn.name}` : ""}`} data-agent-pill={name}>
      <AgentIcon name={name} size={18} className="card-maker-face" />
      <span className="card-maker-name">{name}</span>
    </span>
  );
}
