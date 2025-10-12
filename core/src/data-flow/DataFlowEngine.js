import { ContextMatcher } from "../rule-analysis/ContextMatcher.js";
import { DataFlowMatcher } from "./DataFlowMatcher.js";
import { VariableTracer } from "./VariableTracer.js";

/**
 * Orchestrates data flow analysis by combining pattern matching and variable tracing.
 * Main entry point for performing data flow analysis on source code.
 */
export class DataFlowEngine {
    constructor(patternFinder) {
        this.matcher = new DataFlowMatcher(new ContextMatcher(patternFinder));
        this.tracer = new VariableTracer(patternFinder);
    }

    /**
     * Analyzes data flow according to given rule
     * @param {string} sourceCode - Source code to analyze
     * @param {Object} rule - Rule defining sources, sinks, sanitizers
     * @param {Object|Array} rule.source - Source patterns
     * @param {Object|Array} rule.sink - Sink patterns
     * @param {Object|Array} [rule.sanitizer] - Sanitizer patterns
     * @param {Object|Array} [rule.propagator] - Propagation patterns
     * @returns {Promise<Array<Object>>} Found data flows that match rule
     */
    async analyze(sourceCode, rule) {
        if (!this.isValidRule(rule)) {
            throw new Error("Invalid dataflow rule: missing required properties");
        }

        const results = [];
        const processedMatches = new Set();

        // Convert to arrays if not already
        const sources = Array.isArray(rule.source) ? rule.source : [rule.source];
        const sinks = Array.isArray(rule.sink) ? rule.sink : [rule.sink];
        const sanitizers = rule.sanitizer ?
            Array.isArray(rule.sanitizer) ?
            rule.sanitizer :
            [rule.sanitizer] :
            [];
        const propagators = rule.propagator ?
            Array.isArray(rule.propagator) ?
            rule.propagator :
            [rule.propagator] :
            [];

        const sourceMatches = await this.matcher.findPatternMatches(
            sourceCode,
            sources,
        );

        for (const sourceMatch of sourceMatches) {
            const trackedPatterns = await this.buildTrackedPatterns(
                sourceCode,
                sourceMatch,
                propagators,
            );

            const sanitizerNodes = await this.matcher.findSanitizerLocations(
                sourceCode,
                sanitizers,
                trackedPatterns,
            );

            const sinkMatches = await this.matcher.findPatternMatches(
                sourceCode,
                sinks,
            );

            for (const sinkMatch of sinkMatches) {
                const containsTrackedVar = await this.matcher.containsAnyPattern(
                    sourceCode,
                    sinkMatch.node,
                    trackedPatterns,
                );

                if (containsTrackedVar) {
                    const isSanitized = sanitizerNodes.some((sanitizer) =>
                        this.matcher.nodeComesFirst(sanitizer, sinkMatch.node),
                    );

                    if (!isSanitized) {
                        const matchKey = sinkMatch.node.text;
                        if (!processedMatches.has(matchKey)) {
                            processedMatches.add(matchKey);
                            results.push({
                                source: sourceMatch.node,
                                sink: sinkMatch.node,
                            });
                        }
                    }
                }
            }
        }

        return results;
    }

    /**
     * Builds list of patterns to track through code
     * @param {string} sourceCode - Source code to analyze
     * @param {Object} sourceMatch - Source pattern match
     * @param {Object|Array} propagator - Propagation patterns
     * @returns {Promise<Array<string>>} Patterns to track
     * @private
     */
    async buildTrackedPatterns(sourceCode, sourceMatch, propagators) {
        const patterns = [sourceMatch.node.text];

        // Add traced variables
        const tracedVars = await this.tracer.traceVariableFlow(
            sourceCode,
            sourceMatch.node.text,
        );

        for (const {
                identifier
            }
            of tracedVars) {
            if (identifier?.text) {
                patterns.push(identifier.text);
            }
        }

        // Add propagated variables if propagators exist
        if (propagators.length > 0) {
            const propagatedVars = await this.matcher.findPropagatedVariables(
                sourceCode,
                propagators,
                patterns,
            );

            patterns.push(...propagatedVars);
        }

        return patterns;
    }

    isValidRule(rule) {
        return rule?.dataflow && rule?.source && rule?.sink;
    }
}