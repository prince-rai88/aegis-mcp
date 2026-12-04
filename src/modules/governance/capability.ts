export type Capability =
    | 'READ_PRIVATE_DATA'
    | 'READ_PUBLIC_DATA'
    | 'WRITE_DATA'
    | 'WRITE_PUBLIC'
    | 'SEND_EXTERNAL'
    | 'DELETE_DATA'
    | 'EXECUTE';

/** Tool ID -> the capabilities it grants. */
export type ToolRegistry = Record<string, Capability[]>;

/** Tool ID -> the capabilities removed from it for one agent (by apply_policy_fix). */
export type RemovedPermissions = Record<string, Capability[]>;

export const TOOL_REGISTRY: ToolRegistry = {
    gmail: ['SEND_EXTERNAL', 'READ_PRIVATE_DATA'],
    dropbox: ['READ_PRIVATE_DATA', 'WRITE_DATA', 'SEND_EXTERNAL'],
    postgres: ['READ_PRIVATE_DATA', 'WRITE_DATA', 'DELETE_DATA'],
    slack: ['WRITE_PUBLIC', 'SEND_EXTERNAL'],
    filesystem: ['READ_PRIVATE_DATA', 'WRITE_DATA', 'EXECUTE'],
    calendar: ['READ_PRIVATE_DATA', 'WRITE_DATA'],
};

// In-memory per-agent store of connected tool IDs — no database by design.
// Bounded LRU-ish: any agentId string is caller-supplied, so without a cap this
// grows forever. Map preserves insertion order, so deleting+re-setting an entry
// moves it to the most-recently-used end; the oldest entry is evicted once the
// cap is exceeded.
const agentTools = new Map<string, Set<string>>();
// Permissions removed from a connected tool, per agent. Evicted with agentTools.
const agentRemoved = new Map<string, Map<string, Set<Capability>>>();
const MAX_TRACKED_AGENTS = 500;

export function getAgentTools(agentId: string): string[] {
    return Array.from(agentTools.get(agentId) ?? []);
}

/**
 * Connect a tool with all of its permissions. Connecting a tool that is
 * already connected restores any permissions removed from it.
 */
export function connectTool(agentId: string, toolId: string): string[] {
    if (!(toolId in TOOL_REGISTRY)) {
        throw new Error(`Unknown tool: ${toolId}. Known tools: ${Object.keys(TOOL_REGISTRY).join(', ')}`);
    }
    const tools = agentTools.get(agentId) ?? new Set<string>();
    tools.add(toolId);
    agentRemoved.get(agentId)?.delete(toolId);
    agentTools.delete(agentId);
    agentTools.set(agentId, tools);
    if (agentTools.size > MAX_TRACKED_AGENTS) {
        const oldest = agentTools.keys().next().value;
        if (oldest !== undefined) {
            agentTools.delete(oldest);
            agentRemoved.delete(oldest);
        }
    }
    return getAgentTools(agentId);
}

export function disconnectTool(agentId: string, toolId: string): string[] {
    agentTools.get(agentId)?.delete(toolId);
    agentRemoved.get(agentId)?.delete(toolId);
    return getAgentTools(agentId);
}

/** Remove one permission from a connected tool, keeping the tool connected. */
export function removePermission(agentId: string, toolId: string, cap: Capability): void {
    if (!agentTools.get(agentId)?.has(toolId)) {
        throw new Error(`Tool ${toolId} is not connected to agent ${agentId}`);
    }
    const removed = agentRemoved.get(agentId) ?? new Map<string, Set<Capability>>();
    const caps = removed.get(toolId) ?? new Set<Capability>();
    caps.add(cap);
    removed.set(toolId, caps);
    agentRemoved.set(agentId, removed);
}

/** The permissions removed from each of the agent's connected tools. */
export function getRemovedPermissions(agentId: string): RemovedPermissions {
    const result: RemovedPermissions = {};
    for (const [toolId, caps] of agentRemoved.get(agentId) ?? []) {
        const granted = TOOL_REGISTRY[toolId] ?? [];
        const list = granted.filter((cap) => caps.has(cap));
        if (list.length > 0) result[toolId] = list;
    }
    return result;
}

/** Pure: the registry with each tool's removed permissions taken out. */
export function withoutPermissions(registry: ToolRegistry, removed: RemovedPermissions): ToolRegistry {
    const result: ToolRegistry = { ...registry };
    for (const [toolId, caps] of Object.entries(removed)) {
        result[toolId] = (result[toolId] ?? []).filter((cap) => !caps.includes(cap));
    }
    return result;
}

/** What the engine sees for this agent: the built-in registry minus its removed permissions. */
export function getAgentRegistry(agentId: string): ToolRegistry {
    return withoutPermissions(TOOL_REGISTRY, getRemovedPermissions(agentId));
}

/**
 * Pure: the union of capabilities granted by these tools. The registry defaults
 * to the built-in one; the web playground passes one that includes custom tools.
 */
export function capabilitiesOf(toolIds: string[], registry: ToolRegistry = TOOL_REGISTRY): Capability[] {
    const caps = new Set<Capability>();
    for (const toolId of toolIds) {
        for (const cap of registry[toolId] ?? []) {
            caps.add(cap);
        }
    }
    return Array.from(caps);
}

/** Pure: for each capability these tools grant, which of the tools supply it. */
export function capabilitySourcesOf(toolIds: string[], registry: ToolRegistry = TOOL_REGISTRY): Map<Capability, string[]> {
    const sources = new Map<Capability, string[]>();
    for (const toolId of toolIds) {
        for (const cap of registry[toolId] ?? []) {
            const list = sources.get(cap) ?? [];
            list.push(toolId);
            sources.set(cap, list);
        }
    }
    return sources;
}

/** The agent's union of capabilities across all connected tools. */
export function getEffectiveCapabilities(agentId: string): Capability[] {
    return capabilitiesOf(getAgentTools(agentId), getAgentRegistry(agentId));
}

/** For each capability the agent currently has, which connected tools supply it. */
export function getCapabilitySources(agentId: string): Map<Capability, string[]> {
    return capabilitySourcesOf(getAgentTools(agentId), getAgentRegistry(agentId));
}
