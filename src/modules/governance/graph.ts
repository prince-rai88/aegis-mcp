import {
    capabilitiesOf,
    capabilitySourcesOf,
    getAgentRegistry,
    getAgentTools,
    getRemovedPermissions,
    TOOL_REGISTRY,
    type Capability,
    type ToolRegistry,
} from './capability.js';
import { detectPaths, computeRiskScore } from './detector.js';

// Pure module (no NitroStack, Node or network imports): shared by the MCP tools
// and the web playground in web/.

export const CAP_LABELS: Record<Capability, string> = {
    READ_PRIVATE_DATA: 'Read Private Data',
    READ_PUBLIC_DATA: 'Read Public Data',
    WRITE_DATA: 'Write Data',
    WRITE_PUBLIC: 'Write Public',
    SEND_EXTERNAL: 'Send External',
    DELETE_DATA: 'Delete Data',
    EXECUTE: 'Execute',
};

export function toolLabel(toolId: string): string {
    return toolId.charAt(0).toUpperCase() + toolId.slice(1);
}

/**
 * The graph for an agent in the per-agent store. Permissions removed by
 * apply_policy_fix are left out of the graph and listed in removedPermissions,
 * which is present only when there are some.
 */
export function buildCapabilityGraph(agentId: string) {
    const graph = buildGraph(agentId, getAgentTools(agentId), getAgentRegistry(agentId));
    const removed = getRemovedPermissions(agentId);
    const removedPermissions = Object.entries(removed).flatMap(([toolId, caps]) =>
        caps.map((capability) => ({ toolId, capability })),
    );
    return removedPermissions.length > 0 ? { ...graph, removedPermissions } : graph;
}

/**
 * Pure: the capability graph for any set of tools, without the per-agent store.
 * `agentId` only labels the agent node.
 */
export function buildGraph(agentId: string, tools: string[], registry: ToolRegistry = TOOL_REGISTRY) {
    const effectiveCaps = capabilitiesOf(tools, registry);
    const attackPaths = detectPaths(capabilitySourcesOf(tools, registry));
    const riskScore = computeRiskScore(attackPaths);

    const nodes = [
        { id: 'agent', type: 'agent' as const, label: agentId },
        ...tools.map((toolId) => ({ id: `tool:${toolId}`, type: 'tool' as const, label: toolLabel(toolId) })),
        ...effectiveCaps.map((cap) => ({ id: `cap:${cap}`, type: 'capability' as const, label: CAP_LABELS[cap] })),
    ];

    const edges: { id: string; source: string; target: string; danger: boolean }[] = [];
    let edgeIndex = 0;
    for (const toolId of tools) {
        for (const cap of registry[toolId] ?? []) {
            const danger = attackPaths.some(
                (path) => (path.source === cap || path.sink === cap) && path.viaTools.includes(toolId)
            );
            edges.push({ id: `e${++edgeIndex}`, source: `tool:${toolId}`, target: `cap:${cap}`, danger });
        }
    }

    return { agentId, nodes, edges, attackPaths, riskScore };
}
