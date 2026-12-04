import { TOOL_REGISTRY, type Capability, type ToolRegistry } from './capability.js';

// Pure module (no NitroStack, Node or network imports): shared by the MCP tools
// and the web playground in web/.

/**
 * The tools apply_policy_fix disconnects for a detected path: every connected
 * tool that supplies the path's riskier (sink) capability. A single-tool removal
 * isn't guaranteed to clear the rule when more than one connected tool
 * independently supplies the sink (e.g. both gmail and dropbox grant
 * SEND_EXTERNAL); removing all of them is what guarantees the rule stops firing.
 */
export function toolsSupplyingSink(
    connectedTools: string[],
    sink: Capability,
    registry: ToolRegistry = TOOL_REGISTRY,
): string[] {
    return connectedTools.filter((toolId) => registry[toolId]?.includes(sink));
}
