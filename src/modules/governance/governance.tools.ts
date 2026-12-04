import { ToolDecorator as Tool, Widget, ExecutionContext, UseGuards, z } from '@nitrostack/core';
import { OAuthGuard } from './oauth.guard.js';
import {
    connectTool,
    disconnectTool,
    getAgentTools,
    getAgentRegistry,
    getEffectiveCapabilities,
    removePermission,
    TOOL_REGISTRY,
    type Capability,
} from './capability.js';
import { detectAttackPaths, computeRiskScore } from './detector.js';
import { buildCapabilityGraph } from './graph.js';
import { permissionsToRemove, toolsSupplyingSink } from './remediation.js';

const ConnectToolSchema = z.object({
    agentId: z.string().describe('ID of the agent to connect the tool to'),
    toolId: z.string().describe(`Tool to connect. One of: ${Object.keys(TOOL_REGISTRY).join(', ')}`),
});

const AgentIdSchema = z.object({
    agentId: z.string().describe('ID of the agent to inspect'),
});

const ApplyPolicyFixSchema = z.object({
    agentId: z.string().describe('ID of the agent to fix'),
    ruleId: z.string().describe("ID of the detected policy rule to remediate (e.g. 'exfiltration')"),
    fix: z
        .enum(['disconnect_tools', 'remove_sink_permission', 'remove_source_permission'])
        .optional()
        .describe(
            "How to remediate. 'disconnect_tools' (the default) disconnects every tool that supplies the rule's " +
                "sink capability. 'remove_sink_permission' and 'remove_source_permission' instead remove only that " +
                'one capability from every tool that supplies it, and keep the tools connected.',
        ),
});

export class GovernanceTools {
    @Tool({
        name: 'connect_tool',
        description:
            "Connect a third-party tool (gmail, dropbox, postgres, slack, filesystem, calendar) to an agent, " +
            "granting it that tool's capabilities. Connecting a tool again restores any capability " +
            "apply_policy_fix removed from it. Returns the agent's updated effective capability set.",
        inputSchema: ConnectToolSchema,
        examples: {
            request: { agentId: 'support-agent', toolId: 'dropbox' },
            response: {
                agentId: 'support-agent',
                connectedTools: ['dropbox'],
                effectiveCapabilities: ['READ_PRIVATE_DATA', 'WRITE_DATA', 'SEND_EXTERNAL'],
            },
        },
    })
    @UseGuards(OAuthGuard)
    async connectTool(args: z.infer<typeof ConnectToolSchema>, ctx: ExecutionContext) {
        try {
            const connectedTools = connectTool(args.agentId, args.toolId);
            const effectiveCapabilities = getEffectiveCapabilities(args.agentId);
            ctx.logger.info('Connected tool to agent', {
                agentId: args.agentId,
                toolId: args.toolId,
                effectiveCapabilities,
            });
            return { agentId: args.agentId, connectedTools, effectiveCapabilities };
        } catch (error) {
            ctx.logger.info('Failed to connect tool', { error: (error as Error).message });
            return { error: (error as Error).message };
        }
    }

    @Tool({
        name: 'get_capability_graph',
        description:
            "Return the agent's capability graph: nodes (agent/tool/capability), edges " +
            "(danger=true when part of a detected attack path), detected attack paths, and an overall risk score.",
        inputSchema: AgentIdSchema,
        examples: {
            request: { agentId: 'support-agent' },
            response: {
                agentId: 'support-agent',
                nodes: [
                    { id: 'agent', type: 'agent', label: 'support-agent' },
                    { id: 'tool:dropbox', type: 'tool', label: 'Dropbox' },
                    { id: 'cap:READ_PRIVATE_DATA', type: 'capability', label: 'Read Private Data' },
                ],
                edges: [{ id: 'e1', source: 'tool:dropbox', target: 'cap:READ_PRIVATE_DATA', danger: true }],
                attackPaths: [
                    {
                        ruleId: 'exfiltration',
                        source: 'READ_PRIVATE_DATA',
                        sink: 'SEND_EXTERNAL',
                        viaTools: ['dropbox'],
                        severity: 'critical',
                        message: 'Agent can read private data AND send it externally — data exfiltration path.',
                    },
                ],
                riskScore: 1,
            },
        },
    })
    @Widget('capability-graph')
    async getCapabilityGraph(args: z.infer<typeof AgentIdSchema>, ctx: ExecutionContext) {
        try {
            const graph = buildCapabilityGraph(args.agentId);
            ctx.logger.info('Built capability graph', {
                agentId: args.agentId,
                riskScore: graph.riskScore,
                attackPathCount: graph.attackPaths.length,
            });
            return graph;
        } catch (error) {
            ctx.logger.info('Failed to build capability graph', { error: (error as Error).message });
            return { error: (error as Error).message };
        }
    }

    @Tool({
        name: 'detect_attack_paths',
        description:
            'Run the deterministic toxic-capability-combination detector for an agent and return any ' +
            'detected attack paths with severity and an overall risk score.',
        inputSchema: AgentIdSchema,
        examples: {
            request: { agentId: 'support-agent' },
            response: {
                agentId: 'support-agent',
                paths: [
                    {
                        ruleId: 'exfiltration',
                        severity: 'critical',
                        viaTools: ['dropbox', 'gmail'],
                        message: 'Agent can read private data AND send it externally — data exfiltration path.',
                    },
                ],
                riskScore: 1,
            },
        },
    })
    @Widget('attack-path-alert')
    async detectAttackPathsForAgent(args: z.infer<typeof AgentIdSchema>, ctx: ExecutionContext) {
        try {
            const attackPaths = detectAttackPaths(args.agentId);
            const riskScore = computeRiskScore(attackPaths);
            const paths = attackPaths.map(({ ruleId, severity, viaTools, message }) => ({
                ruleId,
                severity,
                viaTools,
                message,
            }));
            ctx.logger.info('Detected attack paths', { agentId: args.agentId, count: paths.length, riskScore });
            return { agentId: args.agentId, paths, riskScore };
        } catch (error) {
            ctx.logger.info('Failed to detect attack paths', { error: (error as Error).message });
            return { error: (error as Error).message };
        }
    }

    @Tool({
        name: 'apply_policy_fix',
        description:
            "Remediate a detected attack path, then return the refreshed capability graph. By default it " +
            "disconnects every tool that supplies the path's riskier (sink) capability. With fix set to " +
            "'remove_sink_permission' or 'remove_source_permission' it removes just that capability from the " +
            "tools that supply it and keeps them connected, like narrowing a token's scope; the graph then lists " +
            "removedPermissions. Either way the rule stops firing.",
        inputSchema: ApplyPolicyFixSchema,
        examples: {
            request: { agentId: 'support-agent', ruleId: 'exfiltration' },
            response: {
                agentId: 'support-agent',
                nodes: [{ id: 'agent', type: 'agent', label: 'support-agent' }],
                edges: [],
                attackPaths: [],
                riskScore: 0,
            },
        },
    })
    async applyPolicyFix(args: z.infer<typeof ApplyPolicyFixSchema>, ctx: ExecutionContext) {
        try {
            const attackPaths = detectAttackPaths(args.agentId);
            const target = attackPaths.find((path) => path.ruleId === args.ruleId);
            if (!target) {
                return { error: `No active attack path found for rule '${args.ruleId}' on agent '${args.agentId}'` };
            }

            const fix = args.fix ?? 'disconnect_tools';
            if (fix !== 'disconnect_tools') {
                // Remove one capability from every tool that supplies it; the
                // tools stay connected. See permissionsToRemove.
                const capability = (fix === 'remove_sink_permission' ? target.sink : target.source) as Capability;
                const removed = permissionsToRemove(
                    getAgentTools(args.agentId),
                    capability,
                    getAgentRegistry(args.agentId),
                );
                for (const { toolId } of removed) {
                    removePermission(args.agentId, toolId, capability);
                }
                const graph = buildCapabilityGraph(args.agentId);
                ctx.logger.info('Applied policy fix', { agentId: args.agentId, ruleId: args.ruleId, fix, removed });
                return graph;
            }

            // Disconnect every connected tool that supplies the riskier (sink)
            // capability; see toolsSupplyingSink for why it must be all of them.
            const removedTools = toolsSupplyingSink(
                getAgentTools(args.agentId),
                target.sink as Capability,
                getAgentRegistry(args.agentId),
            );
            for (const toolId of removedTools) {
                disconnectTool(args.agentId, toolId);
            }

            const graph = buildCapabilityGraph(args.agentId);
            ctx.logger.info('Applied policy fix', {
                agentId: args.agentId,
                ruleId: args.ruleId,
                removedTools,
            });
            return graph;
        } catch (error) {
            ctx.logger.info('Failed to apply policy fix', { error: (error as Error).message });
            return { error: (error as Error).message };
        }
    }
}
