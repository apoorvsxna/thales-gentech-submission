import { ContextMatcher } from "../rule-analysis/ContextMatcher.js";
import { DataFlowMatcher } from "./DataFlowMatcher.js";
import { CfgBuilder } from "./CfgBuilder.js";
import { AstNodeMapper } from "./AstNodeMapper.js";
import { CfgTaintTracer } from "./CfgTaintTracer.js";

/**
 * Orchestrates data flow analysis by combining pattern matching and CFG-based taint tracing.
 */
export class DataFlowEngine {
    constructor(patternFinder) {
        const contextMatcher = new ContextMatcher(patternFinder);
        this.matcher = new DataFlowMatcher(contextMatcher);
        this.cfgBuilder = new CfgBuilder();
        this.taintTracer = new CfgTaintTracer(contextMatcher);
    }

    /**
     * Analyzes data flow according to a given rule using a Control Flow Graph.
     * @param {string} sourceCode - Source code to analyze.
     * @param {Object} rule - Rule defining sources, sinks, and sanitizers.
     * @returns {Promise<Array<Object>>} Found data flows that match the rule.
     */
    async analyze(sourceCode, rule) {
        if (!this.isValidRule(rule)) {
            throw new Error("Invalid dataflow rule: missing required properties");
        }
        
        console.log(`[DEBUG] Starting dataflow analysis for rule: ${rule.id}`);
        const results = [];
        const processedSinks = new Set();
        
        const flowProgram = this.cfgBuilder.build(sourceCode);
        if (!flowProgram) {
            console.error("[DEBUG] Aborting analysis due to CFG build failure.");
            return [];
        }

        const nodeMapper = new AstNodeMapper(flowProgram);
        
        const sourceMatches = await this.matcher.findPatternMatches(sourceCode, rule.source);
        const sinkMatches = await this.matcher.findPatternMatches(sourceCode, rule.sink);

        const sanitizerMatches = await this.matcher.findPatternMatches(sourceCode, rule.sanitizer || []);

        console.log(`[DEBUG] Found ${sourceMatches.length} source(s), ${sinkMatches.length} sink(s), and ${sanitizerMatches.length} potential sanitizer location(s).`);
        
        for (const sourceMatch of sourceMatches) {
            const sourceEdge = nodeMapper.findCfgEdgeForNode(sourceMatch.node);
            if (!sourceEdge) continue;

            console.log(`\n[DEBUG] Tracing taint from source: "${sourceMatch.node.text}"`);
            
            const finalTaintStates = await this.taintTracer.traceTaint(
                flowProgram, 
                sourceEdge, 
                rule, 
                sanitizerMatches, 
                sourceCode,
                nodeMapper
            );

            for (const sinkMatch of sinkMatches) {
                const sinkEdge = nodeMapper.findCfgEdgeForNode(sinkMatch.node);
                if (!sinkEdge) continue;

                const taintAtSinkEntry = finalTaintStates.get(sinkEdge.source.id) || new Set();
                const usedVars = this.taintTracer.getUsedVariables(sinkEdge.data);
                
                console.log(`[DEBUG]  Checking sink "${sinkMatch.node.text}". It uses variables: { ${[...usedVars].join(', ')} }. Tainted vars at this location: { ${[...taintAtSinkEntry].join(', ')} }`);

                const isVulnerable = [...usedVars].some(v => taintAtSinkEntry.has(v));

                if (isVulnerable) {
                  const sinkKey = `${sourceMatch.node.startIndex}-${sourceMatch.node.endIndex}:${sinkMatch.node.startIndex}-${sinkMatch.node.endIndex}`;
                  if (!processedSinks.has(sinkKey)) {
                      console.log(`[DEBUG]  VULNERABILITY FOUND: Tainted data from "${sourceMatch.node.text}" reaches sink "${sinkMatch.node.text}"`);
                      results.push({
                          source: sourceMatch.node,
                          sink: sinkMatch.node,
                      });
                      processedSinks.add(sinkKey);
                  }
                }
            }
        }
        
        console.log(`[DEBUG] Analysis complete. Found ${results.length} vulnerabilities.`);
        return results;
    }

    isValidRule(rule) {
        return rule?.dataflow && rule?.source && rule?.sink;
    }
}