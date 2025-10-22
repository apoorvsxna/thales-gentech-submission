import { ControlFlowGraph } from './ControlFlowGraph.js';
import { NodeMapper } from './NodeMapper.js';
import { TaintTracer } from './TaintTracer.js';

/**
 * High-level interface for data flow analysis.
 * Orchestrates CFG building, pattern matching, and taint tracing.
 */
export class TaintAnalyzer {
    /**
     * Creates a new TaintAnalyzer.
     * @param {Object} contextAnalyzer - ContextAnalyzer for pattern matching
     */
    constructor(contextAnalyzer) {
        this.contextAnalyzer = contextAnalyzer;
        this.cfg = new ControlFlowGraph();
        this.taintTracer = new TaintTracer(contextAnalyzer, this.cfg);
    }

    /**
     * Analyzes data flow according to a dataflow rule.
     * @param {string} sourceCode - Source code to analyze
     * @param {Object} rule - Dataflow rule (source, sink, sanitizer, propagator)
     * @returns {Promise<Array<Object>>} Found vulnerabilities
     * @throws {Error} If rule is invalid
     */
    async analyze(sourceCode, rule) {
        if (!this.isValidRule(rule)) {
            throw new Error("Invalid dataflow rule: missing source or sink");
        }

        console.log(`[TaintAnalyzer] Starting analysis for rule: ${rule.id}`);
        const results = [];
        const processedSinks = new Set();

        // Build CFG
        const flowProgram = this.cfg.build(sourceCode);
        if (!flowProgram) {
            console.error("[TaintAnalyzer] Failed to build CFG, aborting analysis");
            return [];
        }

        const nodeMapper = new NodeMapper(flowProgram);

        // Find source, sink, and sanitizer matches
        const sourceMatches = await this.findPatternMatches(sourceCode, rule.source);
        const sinkMatches = await this.findPatternMatches(sourceCode, rule.sink);
        const sanitizerMatches = await this.findPatternMatches(sourceCode, rule.sanitizer || []);

        console.log(
            `[TaintAnalyzer] Found ${sourceMatches.length} source(s), ` +
            `${sinkMatches.length} sink(s), ${sanitizerMatches.length} sanitizer(s)`
        );

        // Trace taint from each source
        for (const sourceMatch of sourceMatches) {
            const sourceEdge = nodeMapper.findCfgEdgeForNode(sourceMatch.node);
            if (!sourceEdge) continue;

            console.log(`\n[TaintAnalyzer] Tracing from source: "${sourceMatch.node.text}"`);

            const taintStates = await this.taintTracer.trace(
                flowProgram,
                sourceEdge,
                rule,
                sanitizerMatches,
                sourceCode,
                nodeMapper
            );

            // Check if taint reaches any sink
            for (const sinkMatch of sinkMatches) {
                const sinkEdge = nodeMapper.findCfgEdgeForNode(sinkMatch.node);
                if (!sinkEdge) continue;

                const taintAtSink = taintStates.get(sinkEdge.source.id) || new Set();
                const usedVars = this.taintTracer.getUsedVariables(sinkEdge.data);

                console.log(
                    `[TaintAnalyzer] Checking sink "${sinkMatch.node.text}". ` +
                    `Uses: { ${[...usedVars].join(', ')} }, ` +
                    `Tainted: { ${[...taintAtSink].join(', ')} }`
                );

                const isVulnerable = [...usedVars].some(v => taintAtSink.has(v));

                if (isVulnerable) {
                    const sinkKey = `${sourceMatch.node.startIndex}-${sourceMatch.node.endIndex}:${sinkMatch.node.startIndex}-${sinkMatch.node.endIndex}`;
                    
                    if (!processedSinks.has(sinkKey)) {
                        console.log(
                            `[TaintAnalyzer] VULNERABILITY: Tainted data from "${sourceMatch.node.text}" ` +
                            `reaches sink "${sinkMatch.node.text}"`
                        );
                        results.push({
                            source: sourceMatch.node,
                            sink: sinkMatch.node,
                        });
                        processedSinks.add(sinkKey);
                    }
                }
            }
        }

        console.log(`[TaintAnalyzer] Analysis complete. Found ${results.length} vulnerabilities`);
        return results;
    }

    /**
     * Finds pattern matches in source code.
     * @private
     * @param {string} sourceCode - Source code
     * @param {Object|Array} patterns - Pattern(s) to find
     * @returns {Promise<Array>} Matches
     */
    async findPatternMatches(sourceCode, patterns) {
        const matches = [];
        const patternsArray = Array.isArray(patterns) ? patterns : [patterns];

        for (const pattern of patternsArray) {
            try {
                const currentMatches = await this.contextAnalyzer.findValidMatches(
                    sourceCode,
                    {
                        pattern: typeof pattern === "string" ? pattern : pattern.pattern,
                    }
                );
                matches.push(...currentMatches);
            } catch (error) {
                console.warn(`[TaintAnalyzer] Error matching pattern: ${error.message}`);
            }
        }

        return matches;
    }

    /**
     * Validates a dataflow rule.
     * @private
     * @param {Object} rule - Rule to validate
     * @returns {boolean} True if valid
     */
    isValidRule(rule) {
        return rule?.dataflow && rule?.source && rule?.sink;
    }
}
