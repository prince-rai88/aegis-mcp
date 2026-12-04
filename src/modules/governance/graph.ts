import { getAgentTools, getEffectiveCapabilities, TOOL_REGISTRY, type Capability } from './capability.js';
import { detectAttackPaths, computeRiskScore } from './detector.js';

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

export function buildCapabilityGraph(agentId: string) {
    const tools = getAgentTools(agentId);
    const effectiveCaps = getEffectiveCapabilities(agentId);
    const attackPaths = detectAttackPaths(agentId);
    const riskScore = computeRiskScore(attackPaths);

    const nodes = [
        { id: 'agent', type: 'agent' as const, label: agentId },
        ...tools.map((toolId) => ({ id: `tool:${toolId}`, type: 'tool' as const, label: toolLabel(toolId) })),
        ...effectiveCaps.map((cap) => ({ id: `cap:${cap}`, type: 'capability' as const, label: CAP_LABELS[cap] })),
    ];

    const edges: { id: string; source: string; target: string; danger: boolean }[] = [];
    let edgeIndex = 0;
    for (const toolId of tools) {
        for (const cap of TOOL_REGISTRY[toolId] ?? []) {
            const danger = attackPaths.some(
                (path) => (path.source === cap || path.sink === cap) && path.viaTools.includes(toolId)
            );
            edges.push({ id: `e${++edgeIndex}`, source: `tool:${toolId}`, target: `cap:${cap}`, danger });
        }
    }

    return { agentId, nodes, edges, attackPaths, riskScore };
}
